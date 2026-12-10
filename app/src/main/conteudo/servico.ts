import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import type { Carrossel, Hook, ResultadoExport } from '../../shared/conteudo'
import { slugMarca, type Filtro } from '../filtro'
import { ConteudoRepo, validarHook, validarSlides } from './repo'
import { anuncioComEstrutura, gerarHooks, lerPedidoAnuncio, lerPedidoHooks } from './hooks'
import { estrategiaParaMd, gerarEstrategia, lerPedidoEstrategia, lerPedidoMantra, sugerirMantras } from './estrategias'
import { htmlSlide } from '../../shared/carrossel-html'
import { caminhoImagem, escreverCarrossel, lerCreditos, lerPedidoCarrossel, listarImagens, procurarImagem, slugPasta } from './carrosseis'

export interface DepsConteudo {
  ipcMain: IpcMain
  db: Database.Database
  chaveGemini: () => Promise<string | null>
  filtro: () => Filtro
  /** Pasta das imagens descarregadas para os carrosséis (dentro dos dados da app). */
  pastaImagens: string
  /** Pasta onde ficam os PNG exportados e os .md das estratégias. */
  pastaExport: string
  renderPng: (html: string) => Promise<Buffer>
  abrirPasta: (p: string) => Promise<string>
  dataUri: (ficheiro: string) => string
}

const id = (v: unknown): number => {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new Error('invalid id')
  return v
}

export function registarConteudo(d: DepsConteudo): ConteudoRepo {
  const repo = new ConteudoRepo(d.db)
  repo.semear()
  const ia = { chave: d.chaveGemini, filtro: d.filtro }
  const marca = (cliente: string): string | undefined => {
    const s = slugMarca(cliente)
    return s && d.filtro().temMarca(s) ? s : undefined
  }
  const comMarca = (cliente: string): { marca?: string } => {
    const m = marca(cliente)
    return m ? { marca: m } : {}
  }

  // ── hooks ──
  d.ipcMain.handle('hooks:listar', () => repo.listarHooks())
  d.ipcMain.handle('hooks:guardar', (_e, h: unknown) => repo.guardarHook(validarHook(h)))
  d.ipcMain.handle('hooks:apagar', (_e, x: unknown) => repo.apagarHook(id(x)))
  d.ipcMain.handle('hooks:marcar', (_e, x: unknown, funcionou: unknown, nota: unknown) => repo.marcarHook(id(x), funcionou === true, typeof nota === 'string' ? nota.trim() : ''))
  d.ipcMain.handle('hooks:gerar', async (_e, pedido: unknown): Promise<{ hooks: Hook[]; modelo: string }> => {
    const p = lerPedidoHooks(pedido)
    const r = await gerarHooks(p, { ...ia, ...comMarca(p.perfil), exemplos: repo.exemplosHooks(p.perfil), existentes: repo.listarHooks().map((h) => h.texto) })
    return { modelo: r.modelo, hooks: r.hooks.map((h) => repo.guardarHook(h)) }
  })
  d.ipcMain.handle('hooks:estruturas', () => repo.listarEstruturas())
  d.ipcMain.handle('hooks:anuncio', async (_e, pedido: unknown) => {
    const p = lerPedidoAnuncio(pedido)
    const e = repo.listarEstruturas().find((x) => x.id === p.estruturaId)
    if (!e) throw new Error('Estrutura não encontrada.')
    return anuncioComEstrutura(p, e, { ...ia, ...comMarca(p.cliente), exemplos: repo.exemplosHooks(p.cliente, 5) })
  })

  // ── estratégias ──
  d.ipcMain.handle('estrategias:listar', () => repo.listarEstrategias())
  d.ipcMain.handle('estrategias:mantra', (_e, pedido: unknown) => sugerirMantras(lerPedidoMantra(pedido), ia))
  d.ipcMain.handle('estrategias:gerar', async (_e, pedido: unknown) => {
    const p = lerPedidoEstrategia(pedido)
    return repo.guardarEstrategia(await gerarEstrategia(p, { ...ia, exemplos: repo.exemplosHooks(p.cliente, 5) }))
  })
  d.ipcMain.handle('estrategias:apagar', (_e, x: unknown) => repo.apagarEstrategia(id(x)))
  d.ipcMain.handle('estrategias:exportar', (_e, x: unknown) => {
    const e = repo.obterEstrategia(id(x))
    if (!e) throw new Error('Estratégia não encontrada.')
    const dir = join(d.pastaExport, 'Estrategias')
    mkdirSync(dir, { recursive: true })
    const f = join(dir, `${slugPasta(e.cliente)}-${e.criadoEm.slice(0, 10)}-${e.id}.md`)
    writeFileSync(f, estrategiaParaMd(e), 'utf8')
    void d.abrirPasta(dir)
    return f
  })

  // ── carrosséis ──
  const imgDe = (nome: string): string => {
    const p = caminhoImagem(d.pastaImagens, nome)
    return p ? d.dataUri(p) : ''
  }
  const obter = (x: unknown): Carrossel => {
    const c = repo.obterCarrossel(id(x))
    if (!c) throw new Error('Carrossel não encontrado.')
    return c
  }
  /** Consultas de imagem por carrossel, guardadas à parte (não fazem parte do slide). */
  const consultas = new Map<number, string[]>()
  const preencher = async (c: Carrossel): Promise<Carrossel> => {
    const qs = consultas.get(c.id) ?? []
    const slides = [...c.slides]
    // A capa e metade dos slides do meio levam foto; o último (CTA) fica limpo. Em paralelo: cada pesquisa nova no Openverse demora 10-20 s.
    const alvos = slides.map((s, i) => i).filter((i) => i < slides.length - 1 && !slides[i]!.imagem && !(i > 0 && i % 2 === 1))
    const usadas = new Set(slides.map((s) => s.imagem).filter(Boolean))
    const achados = await Promise.all(alvos.map((i) => procurarImagem(slides[i]!.consulta || qs[i] || slides[i]!.titulo, d.pastaImagens).catch(() => null)))
    alvos.forEach((i, k) => {
      const cr = achados[k]
      if (cr && !usadas.has(cr.ficheiro)) {
        usadas.add(cr.ficheiro)
        slides[i] = { ...slides[i]!, imagem: cr.ficheiro }
      }
    })
    return repo.guardarSlides(c.id, slides, c.handle)
  }

  d.ipcMain.handle('carrosseis:listar', () => repo.listarCarrosseis())
  d.ipcMain.handle('carrosseis:escrever', async (_e, pedido: unknown) => {
    const p = lerPedidoCarrossel(pedido)
    const gerados = await escreverCarrossel(p, { ...ia, ...comMarca(p.cliente), exemplos: repo.exemplosHooks(p.cliente, 5) })
    const c = repo.criarCarrossel({ template: p.template, cliente: p.cliente, tema: p.tema, handle: p.handle, slides: gerados.map(({ titulo, texto, imagem, consulta }) => ({ titulo, texto, imagem, ...(consulta ? { consulta } : {}) })) })
    consultas.set(c.id, gerados.map((g) => g.consulta))
    return c
  })
  d.ipcMain.handle('carrosseis:guardar', (_e, x: unknown, slides: unknown, handle: unknown) =>
    repo.guardarSlides(id(x), validarSlides(slides), typeof handle === 'string' ? handle.trim().slice(0, 40) : ''),
  )
  d.ipcMain.handle('carrosseis:preencherImagens', (_e, x: unknown) => preencher(obter(x)))
  d.ipcMain.handle('carrosseis:imagens', () => Object.fromEntries(listarImagens(d.pastaImagens).map((n) => [n, imgDe(n)])))
  d.ipcMain.handle('carrosseis:exportar', async (_e, x: unknown): Promise<ResultadoExport> => {
    const c = obter(x)
    const pasta = join(d.pastaExport, 'Carrosseis', `${c.id}-${slugPasta(c.tema)}`)
    mkdirSync(pasta, { recursive: true })
    const ficheiros: string[] = []
    for (let i = 0; i < c.slides.length; i++) {
      const png = await d.renderPng(htmlSlide(c, i, imgDe(c.slides[i]!.imagem)))
      const f = join(pasta, `slide-${String(i + 1).padStart(2, '0')}.png`)
      writeFileSync(f, png)
      ficheiros.push(f)
    }
    // Créditos das fotos (licenças abertas pedem atribuição).
    const usados = new Set(c.slides.map((s) => s.imagem).filter(Boolean))
    const cr = lerCreditos(d.pastaImagens).filter((x) => usados.has(x.ficheiro))
    if (cr.length) writeFileSync(join(pasta, 'creditos-fotos.txt'), cr.map((x) => `${x.titulo || x.ficheiro} · ${x.autor || 'autor desconhecido'} · ${x.licenca} · ${x.origem}`).join('\n'), 'utf8')
    writeFileSync(join(pasta, 'legenda.txt'), c.slides.map((s, i) => `${i + 1}. ${s.titulo}${s.texto ? `\n${s.texto}` : ''}`).join('\n\n'), 'utf8')
    repo.marcarExportado(c.id, pasta)
    void d.abrirPasta(pasta)
    return { pasta, ficheiros }
  })
  d.ipcMain.handle('carrosseis:abrirPasta', async (_e, x: unknown) => {
    const c = obter(x)
    if (!c.pasta) return false
    return (await d.abrirPasta(c.pasta)) === ''
  })
  d.ipcMain.handle('carrosseis:apagar', (_e, x: unknown) => repo.apagarCarrossel(id(x)))

  return repo
}

/** data URI de uma imagem local (já validada como estando na pasta). */
export const dataUriDe = (ficheiro: string): string => {
  const ext = ficheiro.toLowerCase().endsWith('.png') ? 'png' : ficheiro.toLowerCase().endsWith('.webp') ? 'webp' : 'jpeg'
  return `data:image/${ext};base64,${readFileSync(ficheiro).toString('base64')}`
}
