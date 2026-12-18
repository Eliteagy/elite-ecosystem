import type Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import { FECHOS, type AnaliseChamada, type Chamada, type ContactoCrm, type EstadoChamadas, type EventoChamadas, type FechoChamada } from '../../shared/chamadas'
import type { EstadoGravacao, MarcaGravacao, SegmentoFala } from '../../shared/gravador'
import { esperarCodigo, PORTA_PUBLICAR } from '../publicar/loopback'
import { gerarPkce, renovar, trocarCodigo, type AppCred, type Fetcher } from '../publicar/oauth'
import { analisar, type Gerador } from './analise'
import type { CrmChamadas } from './crm'
import { codigoMeet, convidadoDoMeet, duracaoDe, emailDaConta, exportarTexto, inicioDe, listarNotas, nomeDoTitulo, tituloDe, urlLoginChamadas } from './google'

/**
 * Agência → Chamadas. Importa as Notas do Gemini do Drive, encontra o convidado no Calendar e o contacto no CRM,
 * e analisa cada chamada uma vez (fica guardada). A escrita no CRM só acontece quando o Gui carrega no botão.
 */

export interface DepsChamadas {
  ipcMain: IpcMain
  db: Database.Database
  lerConfig(chave: string): string | null
  gravarConfig(chave: string, valor: string): void
  cofre: { disponivel(): Promise<boolean>; cifrar(t: string): Promise<Buffer>; decifrar(b: Buffer): Promise<string> }
  fetcher: Fetcher
  abrirBrowser(url: string): void | Promise<void>
  chaveGemini(): Promise<string | null>
  crm: CrmChamadas
  emitir(e: EventoChamadas): void
  gerar?: Gerador
  agora?: () => number
  esperarLogin?: typeof esperarCodigo
}

type Token = { token: string; refresh: string | null; expira: number | null; conta: string | null }
type Linha = {
  id: number; doc_id: string; meet: string | null; inicio: string; titulo: string; duracao_min: number | null; notas: string
  analise: string | null; erro_analise: string | null; contacto: string | null; convidado: string | null; no_crm: number
  // migração 27 (gravador); opcionais para as linhas dos testes antigos
  origem?: string; pasta?: string | null; grav_estado?: string | null; grav_progresso?: number | null; grav_erro?: string | null
  marcas?: string | null; falas?: string | null
  fecho?: string // migração 28
}

const CHAVE_TOKEN = 'cham_google'
const CHAVE_ULTIMA = 'cham_ultima'
const json = <T>(t: string | null): T | null => {
  if (!t) return null
  try {
    return JSON.parse(t) as T
  } catch {
    return null
  }
}

export const deLinha = (l: Linha): Chamada => ({
  id: l.id,
  docId: l.doc_id,
  meet: l.meet,
  inicio: l.inicio,
  titulo: l.titulo,
  duracaoMin: l.duracao_min,
  notas: l.notas,
  analise: json<AnaliseChamada>(l.analise),
  erroAnalise: l.erro_analise,
  contacto: json<ContactoCrm>(l.contacto),
  convidado: json<{ nome: string | null; email: string | null }>(l.convidado),
  noCrm: !!l.no_crm,
  fecho: FECHOS.includes(l.fecho as FechoChamada) ? (l.fecho as FechoChamada) : 'por_fechar',
  origem: l.origem === 'gravador' ? 'gravador' : 'gemini',
  gravacao:
    l.origem === 'gravador'
      ? {
          estado: (l.grav_estado as EstadoGravacao | null) ?? 'erro',
          progresso: l.grav_progresso ?? null,
          erro: l.grav_erro ?? null,
          marcas: json<MarcaGravacao[]>(l.marcas ?? null) ?? [],
          falas: json<SegmentoFala[]>(l.falas ?? null) ?? [],
          temVideo: !!l.pasta,
        }
      : null,
})

export function validarContacto(v: unknown): ContactoCrm | null {
  if (v === null) return null
  const o = (v ?? {}) as Record<string, unknown>
  if ((o['tipo'] !== 'cliente' && o['tipo'] !== 'lead') || typeof o['id'] !== 'string' || !/^[0-9a-f-]{36}$/i.test(o['id']) || typeof o['nome'] !== 'string') throw new Error('Contacto inválido.')
  const t = (x: unknown): string | null => (typeof x === 'string' && x ? x.slice(0, 200) : null)
  return { tipo: o['tipo'], id: o['id'], nome: o['nome'].slice(0, 200), empresa: t(o['empresa']), email: t(o['email']) }
}

export interface ServicoChamadas {
  atualizar(): Promise<{ novas: number }>
  /** Análise do Gemini de uma chamada já na tabela (o gravador chama-a no fim da transcrição). */
  analisar(id: number): Promise<Chamada>
  procurarContactos(texto: string): Promise<ContactoCrm[]>
  /** Token Google (só leitura) para Agência → Reuniões, que usa o mesmo login. */
  token(): Promise<string>
  google(): Promise<{ ligada: boolean; conta: string | null }>
  parar(): void
}

export function registarChamadas(d: DepsChamadas): ServicoChamadas {
  const agora = d.agora ?? Date.now
  const esperarLogin = d.esperarLogin ?? esperarCodigo
  let aImportar: Promise<{ novas: number }> | null = null
  let loginAberto: AbortController | null = null

  const ler = async (chave: string): Promise<string | null> => {
    const b64 = d.lerConfig(chave)
    if (!b64 || !(await d.cofre.disponivel())) return null
    try {
      return await d.cofre.decifrar(Buffer.from(b64, 'base64'))
    } catch {
      return null
    }
  }
  const gravar = async (chave: string, v: string | null): Promise<void> => {
    if (v === null) return d.gravarConfig(chave, '')
    if (!(await d.cofre.disponivel())) throw new Error('A cifra do sistema não está disponível: nada foi guardado.')
    d.gravarConfig(chave, (await d.cofre.cifrar(v)).toString('base64'))
  }
  /** A mesma app Google do Publicar (Conta → Ligações → YouTube). */
  const lerApp = async (): Promise<AppCred | null> => {
    const a = json<AppCred>(await ler('pub_app_youtube'))
    return a?.clientId && a.clientSecret ? a : null
  }
  const lerToken = async (): Promise<Token | null> => json<Token>(await ler(CHAVE_TOKEN))

  const tokenValido = async (): Promise<string> => {
    const t = await lerToken()
    if (!t) throw new Error('Liga primeiro a conta Google das Chamadas.')
    if (!t.expira || t.expira - 60_000 > agora()) return t.token
    const app = await lerApp()
    if (!t.refresh || !app) throw new Error('A ligação Google das Chamadas expirou: carrega em "Ligar Google" outra vez.')
    const n = await renovar(d.fetcher, 'youtube', app, t.refresh, agora())
    await gravar(CHAVE_TOKEN, JSON.stringify({ ...t, token: n.token, refresh: n.refresh, expira: n.expira }))
    return n.token
  }

  const total = (): number => (d.db.prepare('SELECT COUNT(*) n FROM chamada').get() as { n: number }).n
  const estado = async (): Promise<EstadoChamadas> => {
    const t = await lerToken()
    return { configurada: !!d.lerConfig('pub_app_youtube'), ligada: !!t, conta: t?.conta ?? null, ultimaVez: d.lerConfig(CHAVE_ULTIMA) || null, aImportar: !!aImportar, total: total() }
  }
  const uma = (id: number): Chamada => {
    const l = d.db.prepare('SELECT * FROM chamada WHERE id = ?').get(id) as Linha | undefined
    if (!l) throw new Error('Essa chamada já não existe.')
    return deLinha(l)
  }

  const ligar = async (): Promise<EstadoChamadas> => {
    const app = await lerApp()
    if (!app) throw new Error('Primeiro guarda o Client ID e o Client Secret da app Google em Conta → Ligações → YouTube.')
    loginAberto?.abort()
    const ctl = new AbortController()
    loginAberto = ctl
    try {
      const p = gerarPkce()
      const redirect = `http://localhost:${PORTA_PUBLICAR}/cb`
      const ret = await esperarLogin(urlLoginChamadas(app, p, redirect), p.state, { abrir: d.abrirBrowser, sinal: ctl.signal })
      if (!ret.ok) throw new Error(ret.erro)
      const t = await trocarCodigo(d.fetcher, 'youtube', app, ret.code, p.verifier, agora(), redirect)
      const conta = await emailDaConta(d.fetcher, t.token)
      await gravar(CHAVE_TOKEN, JSON.stringify({ token: t.token, refresh: t.refresh, expira: t.expira, conta }))
    } finally {
      if (loginAberto === ctl) loginAberto = null
    }
    void atualizar().catch(() => {})
    return estado()
  }

  /** Contacto do CRM: pelo email do convidado, depois pelo nome (convidado ou título do Calendly). */
  const encontrar = async (conv: { nome: string | null; email: string | null; titulo: string | null } | null): Promise<ContactoCrm | null> => {
    if (!conv) return null
    try {
      if (conv.email) {
        const c = await d.crm.porEmail(conv.email)
        if (c) return c
      }
      for (const n of [conv.nome, nomeDoTitulo(conv.titulo)]) {
        if (!n) continue
        const c = await d.crm.porNome(n)
        if (c) return c
      }
    } catch {
      // CRM desligado: a chamada fica "sem lead" e o Gui escolhe depois
    }
    return null
  }

  const analisarUma = async (id: number): Promise<Chamada> => {
    const c = uma(id)
    const chave = await d.chaveGemini()
    if (!chave) throw new Error('Falta a chave do Gemini (Conta → Ligações).')
    try {
      const a = await analisar(chave, { notas: c.notas, titulo: c.titulo, inicio: c.inicio, contacto: c.contacto?.nome ?? c.convidado?.nome ?? null }, d.gerar)
      d.db.prepare('UPDATE chamada SET analise = ?, erro_analise = NULL WHERE id = ?').run(JSON.stringify(a), id)
    } catch (e) {
      d.db.prepare('UPDATE chamada SET erro_analise = ? WHERE id = ?').run(String((e as Error).message).slice(0, 300), id)
    }
    return uma(id)
  }

  const importar = async (): Promise<{ novas: number }> => {
    const token = await tokenValido()
    const notas = await listarNotas(d.fetcher, token)
    const conhecidas = new Set((d.db.prepare('SELECT doc_id FROM chamada').all() as Array<{ doc_id: string }>).map((x) => x.doc_id))
    const novas = notas.filter((n) => !conhecidas.has(n.docId))
    const ins = d.db.prepare('INSERT OR IGNORE INTO chamada (doc_id, meet, inicio, titulo, duracao_min, notas, contacto, convidado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    let feitas = 0
    const ids: number[] = []
    for (const n of novas) {
      const texto = await exportarTexto(d.fetcher, token, n.docId)
      const meet = codigoMeet(n.pasta, n.nome, texto.slice(0, 2000))
      const inicio = inicioDe(n.nome, n.pasta, n.criado)
      let conv: Awaited<ReturnType<typeof convidadoDoMeet>> = null
      if (meet) conv = await convidadoDoMeet(d.fetcher, token, meet, inicio).catch(() => null)
      const contacto = await encontrar(conv)
      const titulo = conv?.titulo && tituloDe(n.nome) === 'Reunião' ? conv.titulo.slice(0, 200) : tituloDe(n.nome)
      const r = ins.run(n.docId, meet, inicio, titulo, duracaoDe(texto), texto, contacto ? JSON.stringify(contacto) : null, conv ? JSON.stringify({ nome: conv.nome, email: conv.email }) : null)
      if (r.changes) ids.push(Number(r.lastInsertRowid))
      d.emitir({ tipo: 'progresso', feitas: ++feitas, total: novas.length })
    }
    // A análise vem depois de tudo importado: a lista aparece logo, as notas vão chegando.
    for (const id of ids) await analisarUma(id)
    // Erros passageiros do Gemini (sobrecarga, tempo, rede) voltam a ser tentados em cada ronda, até 40 de cada vez.
    const repetir = d.db
      .prepare(`SELECT id FROM chamada WHERE analise IS NULL AND (erro_analise LIKE '%high demand%' OR erro_analise LIKE '%demorou demasiado%' OR erro_analise LIKE '%sobrecarregado%' OR erro_analise LIKE '%fetch failed%' OR erro_analise LIKE '%Falha de rede%' OR erro_analise LIKE '%no longer available%' OR erro_analise LIKE '%quota%') ORDER BY inicio DESC LIMIT 40`)
      .all() as Array<{ id: number }>
    for (const r of repetir) if (!ids.includes(r.id)) await analisarUma(r.id)
    d.gravarConfig(CHAVE_ULTIMA, new Date(agora()).toISOString())
    return { novas: ids.length }
  }

  const atualizar = (): Promise<{ novas: number }> => {
    if (aImportar) return aImportar
    aImportar = importar()
      .then((r) => (d.emitir({ tipo: 'fim', novas: r.novas }), r))
      .catch((e: Error) => {
        d.emitir({ tipo: 'fim', novas: 0, erro: e.message })
        throw e
      })
      .finally(() => (aImportar = null))
    return aImportar
  }

  const id = (v: unknown): number => {
    const n = Number(v)
    if (!Number.isInteger(n) || n < 1) throw new Error('Chamada inválida.')
    return n
  }

  d.ipcMain.handle('chamadas:estado', () => estado())
  d.ipcMain.handle('chamadas:ligar', () => ligar())
  d.ipcMain.handle('chamadas:desligar', async () => {
    await gravar(CHAVE_TOKEN, null)
    return estado()
  })
  d.ipcMain.handle('chamadas:atualizar', () => atualizar())
  d.ipcMain.handle('chamadas:listar', () => (d.db.prepare('SELECT * FROM chamada ORDER BY inicio DESC LIMIT 500').all() as Linha[]).map(deLinha))
  d.ipcMain.handle('chamadas:definirFecho', async (_e, v: unknown, f: unknown) => {
    const n = id(v)
    if (typeof f !== 'string' || !FECHOS.includes(f as FechoChamada)) throw new Error('Estado inválido: usa Fechado, Não fechado ou Por fechar.')
    d.db.prepare('UPDATE chamada SET fecho = ? WHERE id = ?').run(f, n)
    return uma(n)
  })
  d.ipcMain.handle('chamadas:analisar', async (_e, v: unknown) => analisarUma(id(v)))
  d.ipcMain.handle('chamadas:procurarContactos', async (_e, t: unknown) => {
    if (typeof t !== 'string' || t.trim().length < 2) return []
    return d.crm.procurar(t.slice(0, 100))
  })
  d.ipcMain.handle('chamadas:definirContacto', async (_e, v: unknown, c: unknown) => {
    const n = id(v)
    const ct = validarContacto(c)
    d.db.prepare('UPDATE chamada SET contacto = ?, no_crm = 0 WHERE id = ?').run(ct ? JSON.stringify(ct) : null, n)
    return uma(n)
  })
  d.ipcMain.handle('chamadas:guardarNoCrm', async (_e, v: unknown) => {
    const c = uma(id(v))
    if (!c.contacto) throw new Error('Escolhe primeiro o contacto do CRM.')
    if (!c.analise) throw new Error('A chamada ainda não tem análise.')
    if (c.noCrm) return c
    await d.crm.guardar(c.contacto, { inicio: c.inicio, titulo: c.titulo, analise: c.analise })
    d.db.prepare('UPDATE chamada SET no_crm = 1 WHERE id = ?').run(c.id)
    return uma(c.id)
  })

  // De 10 em 10 minutos, se a conta estiver ligada (e sem ruído se o PC estiver sem rede).
  const relogio = setInterval(() => {
    void lerToken().then((t) => (t ? atualizar().catch(() => {}) : undefined))
  }, 10 * 60_000)
  relogio.unref?.()
  // Primeira ronda pouco depois de abrir: notas novas e análises que falharam entram sem esperar 10 minutos.
  const arranque = setTimeout(() => void lerToken().then((t) => (t ? atualizar().catch(() => {}) : undefined)), 30_000)
  arranque.unref?.()

  return {
    atualizar,
    analisar: analisarUma,
    procurarContactos: (t) => d.crm.procurar(t.slice(0, 100)),
    token: tokenValido,
    google: async () => {
      const t = await lerToken()
      return { ligada: !!t, conta: t?.conta ?? null }
    },
    parar: () => (clearInterval(relogio), clearTimeout(arranque)),
  }
}
