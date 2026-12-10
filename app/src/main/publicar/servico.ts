// Elite Ecosystem → Conteúdo → Publicar. Um vídeo, as 6 redes, pelas APIs oficiais.
// Tokens e segredos das apps: cifrados (safeStorage) em config_app; nunca voltam ao renderer.
// As redes correm uma a uma; uma que falhe não trava as outras. Agendamento: YouTube e Facebook agendam do lado
// deles (o vídeo vai já, estado 'na_rede'); as outras esperam na fila, verificada a cada minuto (a app tem de estar
// a correr: arranca com o Windows, escondida).
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import { randomBytes } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { IpcMain } from 'electron'
import { REDES_NUVEM, clienteNuvem, idTarefa, idVideo, lerConfigNuvem, type ConfigNuvem } from './nuvem'
import { INFO_REDES, REDES, agendaNaRede, type BoardPinterest, type EnvioRede, type EstadoEnvio, type EstadoRede, type EventoPublicar, type InfoVideo, type OpcoesRede, type PedidoPublicar, type Publicacao, type Rede, type TextoRede } from '../../shared/publicar'
import { CADEIA_GUIOES, ErroGemini, extrairJson, gerarGemini } from '../elite/gemini'
import type { Cofre } from '../elite/servico'
import { esperarCodigo } from './loopback'
import { PINTEREST, descobrirContas, gerarPkce, grupoDe, renovar, trocarCodigo, urlAutorizacao, verificarAutorizacao, type AppCred, type Conta, type Fetcher, type Grupo } from './oauth'
import type { Envio, Publicador, ThumbEnvio } from './redes/comum'
import { publicarFacebook, publicarInstagram } from './redes/meta'
import { publicarLinkedin } from './redes/linkedin'
import { publicarPinterest } from './redes/pinterest'
import { publicarTiktok } from './redes/tiktok'
import { publicarYoutube } from './redes/youtube'

export const PUBLICADORES: Record<Rede, Publicador> = { youtube: publicarYoutube, tiktok: publicarTiktok, instagram: publicarInstagram, facebook: publicarFacebook, linkedin: publicarLinkedin, pinterest: publicarPinterest }
export const EXTENSOES_VIDEO = ['.mp4', '.mov', '.m4v', '.webm']
const MAX_BYTES = 4 * 1024 * 1024 * 1024 // 4 GB (limite do Facebook/Instagram; o YouTube aceita mais)

export interface DepsPublicar {
  ipcMain: IpcMain
  db: Database.Database
  lerConfig(c: string): string | null
  gravarConfig(c: string, v: string): void
  cofre: Cofre
  fetcher: Fetcher
  chaveGemini: () => Promise<string | null>
  abrirBrowser: (url: string) => Promise<void>
  escolherFicheiro: () => Promise<string | null>
  emitir: (e: EventoPublicar) => void
  esperar?: (ms: number) => Promise<void>
  agora?: () => number
  /** Arrancar com o Windows (escondida), para a fila sair à hora certa. */
  arranque?: { ler(): boolean; definir(ligado: boolean): void }
  /** Ficheiro com a configuração do agendador na nuvem ({url, segredo, prefixo}); importado e apagado no arranque. */
  ficheiroAgendador?: string
  /** Resolve a thumbnail escolhida ({lote, id}) para os ficheiros no disco. */
  thumbs?: { ficheiros(ref: unknown): ThumbEnvio | null }
}

const ehRede = (v: unknown): v is Rede => typeof v === 'string' && (REDES as readonly string[]).includes(v)
const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** O caminho vem do renderer: verifica-se tudo outra vez aqui. */
export function validarVideo(caminho: unknown): { caminho: string; bytes: number } {
  if (typeof caminho !== 'string' || !caminho || caminho.length > 1000) throw new Error('Escolhe um ficheiro de vídeo.')
  if (!EXTENSOES_VIDEO.includes(extname(caminho).toLowerCase())) throw new Error('Formato não suportado: usa .mp4, .mov, .m4v ou .webm.')
  let st
  try {
    st = statSync(caminho)
  } catch {
    throw new Error('O ficheiro já não existe nesse sítio.')
  }
  if (!st.isFile() || st.size <= 0) throw new Error('Esse ficheiro está vazio ou não é um vídeo.')
  if (st.size > MAX_BYTES) throw new Error('O vídeo tem mais de 4 GB.')
  return { caminho, bytes: st.size }
}

export function lerPedido(v: unknown): PedidoPublicar {
  const o = (v ?? {}) as Record<string, unknown>
  const redes = Array.isArray(o['redes']) ? [...new Set(o['redes'].filter(ehRede))] : []
  if (!redes.length) throw new Error('Escolhe pelo menos uma rede.')
  const textos: Partial<Record<Rede, TextoRede>> = {}
  const t = (o['textos'] ?? {}) as Record<string, unknown>
  for (const r of redes) {
    const x = (t[r] ?? {}) as Record<string, unknown>
    textos[r] = { titulo: txt(x['titulo'], 300), texto: txt(x['texto'], 6000) }
  }
  let agendadoPara: string | null = null
  if (o['agendadoPara']) {
    const d = new Date(String(o['agendadoPara']))
    if (Number.isNaN(d.getTime())) throw new Error('Data de agendamento inválida.')
    agendadoPara = d.toISOString()
  }
  const th = (o['thumb'] ?? null) as Record<string, unknown> | null
  const thumb = th && typeof th['lote'] === 'string' && typeof th['id'] === 'string' ? { lote: th['lote'].slice(0, 40), id: th['id'].slice(0, 10) } : null
  return { caminho: String(o['caminho'] ?? ''), redes, textos, opcoes: (o['opcoes'] ?? {}) as OpcoesRede, agendadoPara, thumb }
}

type LinhaPub = { id: number; ficheiro: string; criado_em: string; agendado_para: string | null; pedido: string }
type LinhaRede = { publicacao_id: number; rede: Rede; estado: EstadoEnvio; progresso: number; link: string | null; erro: string | null }

export interface ServicoPublicar {
  processarAgendadas(): Promise<void>
  parar(): void
  /** Caminho do vídeo por trás de elite-pub://video/<token> (só os que passaram por validarVideo). */
  videoDe(token: string): string | null
}

export function registarPublicar(d: DepsPublicar): ServicoPublicar {
  const agora = d.agora ?? Date.now
  const esperar = d.esperar ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))

  // ---- cofre ----
  const ler = async (chave: string): Promise<string | null> => {
    const b64 = d.lerConfig(chave)
    if (!b64 || !(await d.cofre.disponivel())) return null
    try {
      return await d.cofre.decifrar(Buffer.from(b64, 'base64'))
    } catch {
      return null
    }
  }
  const gravar = async (chave: string, valor: string | null): Promise<void> => {
    if (valor === null) return d.gravarConfig(chave, '')
    if (!(await d.cofre.disponivel())) throw new Error('A cifra do sistema não está disponível: nada foi guardado.')
    d.gravarConfig(chave, (await d.cofre.cifrar(valor)).toString('base64'))
  }
  const lerApp = async (g: Grupo): Promise<AppCred | null> => {
    const t = await ler(`pub_app_${g}`)
    if (!t) return null
    try {
      const a = JSON.parse(t) as AppCred
      return a.clientId && a.clientSecret ? a : null
    } catch {
      return null
    }
  }
  const lerConta = async (r: Rede): Promise<Conta | null> => {
    const t = await ler(`pub_conta_${r}`)
    if (!t) return null
    try {
      return JSON.parse(t) as Conta
    } catch {
      return null
    }
  }
  const gravarConta = (r: Rede, c: Conta | null): Promise<void> => gravar(`pub_conta_${r}`, c ? JSON.stringify(c) : null)

  /** Conta pronta a usar: renova o token se faltar menos de 5 min. */
  const contaValida = async (r: Rede): Promise<Conta> => {
    const c = await lerConta(r)
    if (!c) throw new Error(`${INFO_REDES[r].nome} não está ligado: vai a Ligações → Redes para publicar.`)
    if (c.expira && c.expira < agora() + 5 * 60_000) {
      const app = await lerApp(grupoDe(r))
      if (!c.refresh || !app) throw new Error(`A ligação ao ${INFO_REDES[r].nome} expirou: carrega em "Ligar" outra vez.`)
      const n = await renovar(d.fetcher, grupoDe(r), app, c.refresh, agora())
      const nova: Conta = { ...c, token: n.token, refresh: n.refresh, expira: n.expira }
      await gravarConta(r, nova)
      return nova
    }
    return c
  }

  const estados = async (): Promise<EstadoRede[]> =>
    Promise.all(
      REDES.map(async (r) => {
        const c = await lerConta(r)
        return { rede: r, configurada: !!d.lerConfig(`pub_app_${grupoDe(r)}`), ligada: !!c, conta: c?.nome ?? null, expiraEm: c?.expira ? new Date(c.expira).toISOString() : null }
      }),
    )

  let loginAberto: AbortController | null = null
  const cancelarLogin = (): void => loginAberto?.abort()
  const ligar = async (r: Rede): Promise<void> => {
    const g = grupoDe(r)
    const app = await lerApp(g)
    if (!app) throw new Error(`Primeiro guarda o Client ID e o Client Secret da app ${g === 'meta' ? 'Meta' : INFO_REDES[r].nome}.`)
    // um login esquecido no browser não pode bloquear o seguinte: cancela-o e começa de novo
    loginAberto?.abort()
    const ctl = new AbortController()
    loginAberto = ctl
    try {
      const p = gerarPkce()
      const url = urlAutorizacao(g, app, p)
      const problema = await verificarAutorizacao(d.fetcher, g, url)
      if (problema) throw new Error(problema)
      if (ctl.signal.aborted) throw new Error('Login cancelado.')
      const ret = await esperarCodigo(url, p.state, { abrir: d.abrirBrowser, sinal: ctl.signal })
      if (!ret.ok) throw new Error(ret.erro)
      const t = await trocarCodigo(d.fetcher, g, app, ret.code, p.verifier, agora())
      const contas = await descobrirContas(d.fetcher, g, t)
      for (const [rede, c] of Object.entries(contas)) await gravarConta(rede as Rede, c)
      if (g === 'meta' && !contas.instagram && r === 'instagram') throw new Error('Facebook ligado, mas a Página não tem Instagram profissional ligado.')
    } finally {
      if (loginAberto === ctl) loginAberto = null
    }
  }

  // ---- base de dados ----
  const lerPub = (id: number): Publicacao | null => {
    const p = d.db.prepare('SELECT * FROM publicacao WHERE id = ?').get(id) as LinhaPub | undefined
    if (!p) return null
    const envios = (d.db.prepare('SELECT * FROM publicacao_rede WHERE publicacao_id = ? ORDER BY rowid').all(id) as LinhaRede[]).map((x) => ({ rede: x.rede, estado: x.estado, progresso: x.progresso, link: x.link, erro: x.erro }))
    return { id: p.id, ficheiro: basename(p.ficheiro), criadoEm: p.criado_em, agendadoPara: p.agendado_para, envios }
  }
  const mudar = (id: number, rede: Rede, m: Partial<Omit<EnvioRede, 'rede'>>): void => {
    const atual = d.db.prepare('SELECT * FROM publicacao_rede WHERE publicacao_id = ? AND rede = ?').get(id, rede) as LinhaRede | undefined
    if (!atual) return
    const n: EnvioRede = { rede, estado: m.estado ?? atual.estado, progresso: m.progresso ?? atual.progresso, link: m.link !== undefined ? m.link : atual.link, erro: m.erro !== undefined ? m.erro : atual.erro }
    d.db.prepare('UPDATE publicacao_rede SET estado = ?, progresso = ?, link = ?, erro = ? WHERE publicacao_id = ? AND rede = ?').run(n.estado, n.progresso, n.link, n.erro, id, rede)
    d.emitir({ tipo: 'envio', publicacaoId: id, envio: n })
  }

  // ---- fila: uma publicação de cada vez, redes uma a uma ----
  let cadeia: Promise<void> = Promise.resolve()
  const processar = (id: number): Promise<void> => {
    cadeia = cadeia.then(() => correr(id)).catch(() => {})
    return cadeia
  }
  const correr = async (id: number): Promise<void> => {
    const p = d.db.prepare('SELECT * FROM publicacao WHERE id = ?').get(id) as LinhaPub | undefined
    if (!p) return
    const pedido = JSON.parse(p.pedido) as Pick<PedidoPublicar, 'textos' | 'opcoes'> & { thumb?: ThumbEnvio | null }
    const thumb = pedido.thumb && [pedido.thumb.img16x9, pedido.thumb.img9x16].every((f) => typeof f === 'string' && existsSync(f)) ? pedido.thumb : null
    const redes = (d.db.prepare("SELECT rede FROM publicacao_rede WHERE publicacao_id = ? AND estado = 'fila' ORDER BY rowid").all(id) as Array<{ rede: Rede }>).map((x) => x.rede)
    for (const rede of redes) {
      mudar(id, rede, { estado: 'a_enviar', progresso: 0, erro: null })
      try {
        const { caminho, bytes } = validarVideo(p.ficheiro)
        const conta = await contaValida(rede)
        let ultimo = -1
        const e: Envio = {
          caminho,
          bytes,
          conta,
          texto: pedido.textos[rede] ?? { titulo: '', texto: '' },
          opcoes: pedido.opcoes ?? {},
          agendadoPara: agendaNaRede(rede, p.agendado_para, agora()) ? p.agendado_para : null,
          f: d.fetcher,
          esperar,
          thumb,
          progresso: (pct, fase) => {
            if (pct === ultimo && !fase) return
            ultimo = pct
            mudar(id, rede, { progresso: pct, ...(fase ? { estado: fase } : {}) })
          },
        }
        const r = await PUBLICADORES[rede](e)
        mudar(id, rede, { estado: e.agendadoPara ? 'na_rede' : 'publicado', progresso: 100, link: r.link, erro: r.aviso ?? null })
      } catch (x) {
        mudar(id, rede, { estado: 'erro', erro: (x instanceof Error ? x.message : String(x)).slice(0, 400) })
      }
    }
    d.emitir({ tipo: 'fim', publicacaoId: id })
  }

  // ---- agendador na nuvem (Instagram, LinkedIn com o PC desligado) ----
  const lerNuvem = async (): Promise<ConfigNuvem | null> => lerConfigNuvem(await ler('pub_agendador'))
  const tentadasNuvem = new Set<number>()
  /** Passa as redes 'agendado' (Instagram/LinkedIn) desta publicação para a nuvem. Se falhar, ficam na fila do PC. */
  const paraNuvem = async (id: number): Promise<void> => {
    const c = await lerNuvem()
    if (!c) return
    const p = d.db.prepare('SELECT * FROM publicacao WHERE id = ?').get(id) as LinhaPub | undefined
    if (!p?.agendado_para || Date.parse(p.agendado_para) < agora() + 120_000) return
    const redes = (d.db.prepare("SELECT rede FROM publicacao_rede WHERE publicacao_id = ? AND estado = 'agendado'").all(id) as Array<{ rede: Rede }>).map((x) => x.rede).filter((r) => REDES_NUVEM.includes(r))
    if (!redes.length) return
    tentadasNuvem.add(id)
    const pedido = JSON.parse(p.pedido) as Pick<PedidoPublicar, 'textos' | 'opcoes'>
    const tarefas = []
    for (const rede of redes) {
      const conta = await contaValida(rede).catch(() => null)
      // token que expira antes da hora: fica no PC (aí ainda pode pedir para ligar outra vez)
      if (!conta || (conta.expira && conta.expira < Date.parse(p.agendado_para) + 2 * 3600_000)) continue
      tarefas.push({ id: idTarefa(c, id, rede), rede, texto: pedido.textos[rede] ?? { titulo: '', texto: '' }, opcoes: pedido.opcoes ?? {}, conta: { token: conta.token, alvo: conta.alvo } })
    }
    if (!tarefas.length) return
    try {
      const cli = clienteNuvem(c, d.fetcher)
      await cli.enviarVideo(idVideo(c, id), p.ficheiro)
      await cli.criar(idVideo(c, id), p.agendado_para, tarefas)
      for (const t of tarefas) mudar(id, t.rede, { estado: 'na_nuvem', erro: null })
    } catch (x) {
      for (const t of tarefas) mudar(id, t.rede, { erro: `Ficou no PC (o agendador na nuvem falhou: ${(x instanceof Error ? x.message : String(x)).slice(0, 200)})` })
    }
  }
  /** Lê da nuvem o resultado das redes 'na_nuvem'. */
  const sincronizarNuvem = async (): Promise<void> => {
    const c = await lerNuvem()
    if (!c) return
    const linhas = d.db.prepare("SELECT publicacao_id, rede FROM publicacao_rede WHERE estado = 'na_nuvem' LIMIT 100").all() as Array<{ publicacao_id: number; rede: Rede }>
    if (linhas.length) {
      const est = new Map((await clienteNuvem(c, d.fetcher).estados(linhas.map((l) => idTarefa(c, l.publicacao_id, l.rede))).catch(() => [])).map((e) => [e.id, e]))
      for (const l of linhas) {
        const e = est.get(idTarefa(c, l.publicacao_id, l.rede))
        if (!e) continue
        if (e.estado === 'publicado') mudar(l.publicacao_id, l.rede, { estado: 'publicado', progresso: 100, link: e.link, erro: null })
        else if (e.estado === 'erro' || e.estado === 'cancelado') mudar(l.publicacao_id, l.rede, { estado: 'erro', erro: e.erro ?? 'Cancelado na nuvem.' })
      }
    }
    // agendamentos ainda no PC que podem subir (ex.: feitos antes de ligar o agendador): uma tentativa por sessão
    const pendentes = d.db
      .prepare("SELECT DISTINCT p.id FROM publicacao p JOIN publicacao_rede r ON r.publicacao_id = p.id WHERE r.estado = 'agendado' AND r.rede IN ('instagram','linkedin') AND p.agendado_para > ?")
      .all(new Date(agora() + 120_000).toISOString()) as Array<{ id: number }>
    for (const { id } of pendentes) if (!tentadasNuvem.has(id)) await paraNuvem(id)
  }
  /** Tira da nuvem (cancela lá) e devolve à fila do PC, para mudar a hora ou publicar já. */
  const puxarDaNuvem = async (id: number): Promise<void> => {
    const linhas = d.db.prepare("SELECT rede FROM publicacao_rede WHERE publicacao_id = ? AND estado = 'na_nuvem'").all(id) as Array<{ rede: Rede }>
    if (!linhas.length) return
    const c = await lerNuvem()
    if (!c) throw new Error('O agendador na nuvem não está configurado.')
    const cli = clienteNuvem(c, d.fetcher)
    for (const { rede } of linhas) {
      await cli.cancelar(idTarefa(c, id, rede))
      d.db.prepare("UPDATE publicacao_rede SET estado = 'agendado', erro = NULL WHERE publicacao_id = ? AND rede = ?").run(id, rede)
    }
  }

  const enviar = (v: unknown): Publicacao => {
    const pedido = lerPedido(v)
    const { caminho } = validarVideo(pedido.caminho)
    const futuro = pedido.agendadoPara && Date.parse(pedido.agendadoPara) > agora() + 60_000
    const id = Number(
      d.db.prepare('INSERT INTO publicacao (ficheiro, agendado_para, pedido) VALUES (?, ?, ?)').run(caminho, futuro ? pedido.agendadoPara : null, JSON.stringify({ textos: pedido.textos, opcoes: pedido.opcoes, thumb: pedido.thumb ? (d.thumbs?.ficheiros(pedido.thumb) ?? null) : null })).lastInsertRowid,
    )
    const ins = d.db.prepare('INSERT INTO publicacao_rede (publicacao_id, rede, estado) VALUES (?, ?, ?)')
    // YouTube e Facebook vão já (agendam do lado deles); as outras esperam pela hora
    for (const r of pedido.redes) ins.run(id, r, futuro && !agendaNaRede(r, pedido.agendadoPara, agora()) ? 'agendado' : 'fila')
    void processar(id)
    if (futuro) void paraNuvem(id)
    return lerPub(id)!
  }

  const processarAgendadas = async (): Promise<void> => {
    await sincronizarNuvem().catch(() => {})
    const agoraIso = new Date(agora()).toISOString()
    // o que estava agendado na rede já saiu (a rede publicou à hora)
    d.db.prepare("UPDATE publicacao_rede SET estado = 'publicado' WHERE estado = 'na_rede' AND publicacao_id IN (SELECT id FROM publicacao WHERE agendado_para <= ?)").run(agoraIso)
    const prontas = d.db.prepare("SELECT DISTINCT p.id FROM publicacao p JOIN publicacao_rede r ON r.publicacao_id = p.id WHERE r.estado = 'agendado' AND p.agendado_para <= ?").all(new Date(agora()).toISOString()) as Array<{ id: number }>
    for (const { id } of prontas) {
      d.db.prepare("UPDATE publicacao_rede SET estado = 'fila' WHERE publicacao_id = ? AND estado = 'agendado'").run(id)
      await processar(id)
    }
  }

  /**
   * Tira da publicação as redes que esperam na fila da app e põe-nas numa publicação nova com outra hora
   * (null = já). As que já estão agendadas na rede ficam onde estão, com a hora delas.
   */
  const separar = (id: number, hora: string | null): number | null => {
    const p = d.db.prepare('SELECT * FROM publicacao WHERE id = ?').get(id) as LinhaPub | undefined
    if (!p) return null
    return d.db.transaction((): number | null => {
      const naFila = d.db.prepare("SELECT COUNT(*) AS n FROM publicacao_rede WHERE publicacao_id = ? AND estado = 'agendado'").get(id) as { n: number }
      if (!naFila.n) return null
      const novo = Number(d.db.prepare('INSERT INTO publicacao (ficheiro, agendado_para, pedido) VALUES (?, ?, ?)').run(p.ficheiro, hora, p.pedido).lastInsertRowid)
      d.db.prepare("UPDATE publicacao_rede SET publicacao_id = ?, estado = ? WHERE publicacao_id = ? AND estado = 'agendado'").run(novo, hora ? 'agendado' : 'fila', id)
      const resto = d.db.prepare('SELECT COUNT(*) AS n FROM publicacao_rede WHERE publicacao_id = ?').get(id) as { n: number }
      if (!resto.n) d.db.prepare('DELETE FROM publicacao WHERE id = ?').run(id)
      return novo
    })()
  }

  const agendadas = (): Publicacao[] =>
    (
      d.db
        .prepare("SELECT DISTINCT p.id, p.agendado_para FROM publicacao p JOIN publicacao_rede r ON r.publicacao_id = p.id WHERE r.estado IN ('agendado','na_rede','na_nuvem') AND p.agendado_para > ? ORDER BY p.agendado_para LIMIT 100")
        .all(new Date(agora()).toISOString()) as Array<{ id: number }>
    )
      .map((x) => lerPub(x.id)!)
      .filter(Boolean)

  const boardsPinterest = async (): Promise<BoardPinterest[]> => {
    const c = await contaValida('pinterest')
    const out: BoardPinterest[] = []
    let bookmark = ''
    for (let i = 0; i < 4; i++) {
      const r = await d.fetcher(`${PINTEREST}/boards?page_size=100${bookmark ? `&bookmark=${encodeURIComponent(bookmark)}` : ''}`, { headers: { Authorization: `Bearer ${c.token}` } })
      const j = ((await r.json().catch(() => ({}))) ?? {}) as { items?: Array<{ id?: string; name?: string }>; bookmark?: string }
      if (!r.ok) throw new Error('Pinterest: não consegui ler os boards. Liga a conta outra vez.')
      for (const b of j.items ?? []) if (b.id) out.push({ id: b.id, nome: b.name ?? 'Board' })
      if (!j.bookmark) break
      bookmark = j.bookmark
    }
    return out
  }

  // um envio que ficou a meio (app fechada) não fica pendurado para sempre
  d.db.prepare("UPDATE publicacao_rede SET estado = 'erro', erro = 'Interrompido: a app fechou a meio do envio.' WHERE estado IN ('a_enviar','a_processar')").run()

  // ---- adaptar com IA ----
  const adaptar = async (base: TextoRede, redes: Rede[]): Promise<Partial<Record<Rede, TextoRede>>> => {
    const chave = await d.chaveGemini()
    if (!chave) throw new Error('Falta a chave do Gemini (Ligações).')
    const sistema = `És o diretor de copy social da Elite Agency (Lisboa). Adapta o texto base de um vídeo a cada rede pedida, em português europeu natural (PT-PT: "tu", ênclise, sem gerúndio brasileiro, sem clichés de coach, sem inventar factos).
Regras:
- youtube: título pesquisável até 90 caracteres; descrição curta com CTA para subscrever; 3-5 hashtags incluindo #Shorts.
- tiktok: sem título; texto em 2-3 linhas com gancho e CTA rápido; 4-6 hashtags.
- instagram: sem título; legenda de Reel com quebras de linha, CTA para DM ou comentário; 5-8 hashtags.
- facebook: título curto; tom próximo que convida a comentar e partilhar; 2-4 hashtags.
- linkedin: título curto; tom profissional em parágrafos curtos, poucos emojis, CTA profissional; 3-5 hashtags.
As hashtags vão no fim do texto. Devolve só JSON: {"<rede>": {"titulo": "...", "texto": "..."}} com exatamente as redes pedidas.`
    const prompt = `Redes: ${redes.join(', ')}\nTítulo base: ${base.titulo.slice(0, 300)}\nTexto base:\n${base.texto.slice(0, 3000)}`
    let ultimoErro: unknown
    for (const modelo of CADEIA_GUIOES) {
      try {
        const out = extrairJson<Record<string, { titulo?: unknown; texto?: unknown }>>(await gerarGemini({ chave, modelo, sistema, prompt, temperatura: 0.7, timeoutMs: 60_000 }))
        const res: Partial<Record<Rede, TextoRede>> = {}
        for (const r of redes) {
          const x = out[r]
          if (x) res[r] = { titulo: txt(x.titulo, INFO_REDES[r].maxTitulo || 300), texto: txt(x.texto, INFO_REDES[r].maxTexto) }
        }
        return res
      } catch (e) {
        ultimoErro = e
        if (!(e instanceof ErroGemini && e.passarAoSeguinte)) break
      }
    }
    throw new Error(`A IA não conseguiu adaptar: ${ultimoErro instanceof Error ? ultimoErro.message : 'erro'}`)
  }

  // ---- vídeos para pré-visualizar (elite-pub://video/<token>) ----
  const previas = new Map<string, string>()
  const info = (caminho: unknown): InfoVideo => {
    const v = validarVideo(caminho)
    const token = randomBytes(12).toString('hex')
    previas.set(token, v.caminho)
    if (previas.size > 20) previas.delete(previas.keys().next().value!)
    return { caminho: v.caminho, nome: basename(v.caminho), bytes: v.bytes, url: `elite-pub://video/${token}` }
  }

  // ---- IPC ----
  const rede = (v: unknown): Rede => {
    if (!ehRede(v)) throw new Error('invalid network')
    return v
  }
  d.ipcMain.handle('publicar:redes', () => estados())
  d.ipcMain.handle('publicar:guardarApp', async (_e, r: unknown, id: unknown, segredo: unknown, config: unknown) => {
    const clientId = txt(id, 300).trim()
    const clientSecret = txt(segredo, 300).trim()
    const configId = txt(config, 40).trim()
    if (configId && !/^\d{6,30}$/.test(configId)) throw new Error('O Configuration ID da Meta é só números.')
    if (clientId.length < 4 || clientSecret.length < 4) throw new Error('Client ID e Client Secret são obrigatórios.')
    if (grupoDe(rede(r)) === 'youtube') {
      if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error('Esse não é um Client ID do Google: tem de acabar em .apps.googleusercontent.com (não uses a chave de API "AIza…").')
      if (clientSecret.endsWith('.apps.googleusercontent.com')) throw new Error('Trocaste os campos: o Client ID vai no primeiro, o Client Secret (GOCSPX-…) no segundo.')
    }
    await gravar(`pub_app_${grupoDe(rede(r))}`, JSON.stringify({ clientId, clientSecret, ...(configId && grupoDe(rede(r)) === 'meta' ? { configId } : {}) }))
    return estados()
  })
  d.ipcMain.handle('publicar:ligar', async (_e, r: unknown) => {
    await ligar(rede(r))
    return estados()
  })
  d.ipcMain.handle('publicar:cancelarLogin', () => {
    cancelarLogin()
    return true
  })
  d.ipcMain.handle('publicar:desligar', async (_e, r: unknown) => {
    await gravarConta(rede(r), null)
    return estados()
  })
  d.ipcMain.handle('publicar:video', (_e, c: unknown) => info(c))
  d.ipcMain.handle('publicar:escolherVideo', async () => {
    const c = await d.escolherFicheiro()
    return c ? info(c) : null
  })
  d.ipcMain.handle('publicar:adaptar', (_e, base: unknown, redes: unknown) => {
    const b = (base ?? {}) as Record<string, unknown>
    const lista = Array.isArray(redes) ? redes.filter(ehRede) : []
    if (!lista.length) throw new Error('Escolhe pelo menos uma rede.')
    return adaptar({ titulo: txt(b['titulo'], 300), texto: txt(b['texto'], 3000) }, lista)
  })
  d.ipcMain.handle('publicar:enviar', (_e, p: unknown) => enviar(p))
  d.ipcMain.handle('publicar:tentarDeNovo', (_e, id: unknown, r: unknown) => {
    if (typeof id !== 'number' || !Number.isInteger(id)) throw new Error('invalid request')
    const n = d.db.prepare("UPDATE publicacao_rede SET estado = 'fila', erro = NULL, progresso = 0 WHERE publicacao_id = ? AND rede = ? AND estado = 'erro'").run(id, rede(r)).changes
    if (n) void processar(id)
    return n > 0
  })
  d.ipcMain.handle('publicar:cancelarAgendada', async (_e, id: unknown) => {
    if (typeof id !== 'number' || !Number.isInteger(id)) throw new Error('invalid request')
    await puxarDaNuvem(id)
    const n = d.db.prepare("UPDATE publicacao_rede SET estado = 'erro', erro = 'Agendamento cancelado.' WHERE publicacao_id = ? AND estado = 'agendado'").run(id).changes
    return n > 0
  })
  const idValido = (id: unknown): number => {
    if (typeof id !== 'number' || !Number.isInteger(id)) throw new Error('invalid request')
    return id
  }
  d.ipcMain.handle('publicar:agendadas', () => agendadas())
  d.ipcMain.handle('publicar:reagendar', async (_e, id: unknown, iso: unknown) => {
    const t = Date.parse(String(iso ?? ''))
    if (Number.isNaN(t)) throw new Error('Data inválida.')
    if (t < agora() + 60_000) throw new Error('Escolhe uma hora pelo menos 1 minuto à frente.')
    if (t > agora() + 365 * 24 * 3600_000) throw new Error('No máximo 1 ano à frente.')
    await puxarDaNuvem(idValido(id))
    const novo = separar(idValido(id), new Date(t).toISOString())
    if (novo !== null) void paraNuvem(novo)
    return novo !== null
  })
  d.ipcMain.handle('publicar:publicarJa', async (_e, id: unknown) => {
    await puxarDaNuvem(idValido(id))
    const novo = separar(idValido(id), null)
    if (novo !== null) void processar(novo)
    return novo !== null
  })
  d.ipcMain.handle('publicar:boardsPinterest', () => boardsPinterest())
  d.ipcMain.handle('publicar:arranque', () => d.arranque?.ler() ?? false)
  d.ipcMain.handle('publicar:definirArranque', (_e, v: unknown) => {
    if (!d.arranque) throw new Error('Só funciona na app instalada no PC.')
    d.arranque.definir(v === true)
    return d.arranque.ler()
  })
  d.ipcMain.handle('publicar:nuvem', async () => {
    const c = await lerNuvem()
    if (!c) return { ligado: false, ok: false }
    try {
      return { ligado: true, ok: await clienteNuvem(c, d.fetcher).saude() }
    } catch (x) {
      return { ligado: true, ok: false, erro: (x instanceof Error ? x.message : String(x)).slice(0, 200) }
    }
  })
  d.ipcMain.handle('publicar:historico', () => (d.db.prepare('SELECT id FROM publicacao ORDER BY id DESC LIMIT 30').all() as Array<{ id: number }>).map((x) => lerPub(x.id)!).filter(Boolean))
  d.ipcMain.handle('publicar:abrirLink', async (_e, u: unknown) => {
    if (typeof u !== 'string' || !/^https:\/\//.test(u)) throw new Error('invalid link')
    await d.abrirBrowser(u)
  })

  // configuração do agendador entregue num ficheiro (nunca pelo chat nem pela UI): cifra no cofre e apaga o ficheiro
  const importarNuvem = async (): Promise<void> => {
    if (!d.ficheiroAgendador || !existsSync(d.ficheiroAgendador)) return
    const t = readFileSync(d.ficheiroAgendador, 'utf8')
    if (lerConfigNuvem(t)) {
      await gravar('pub_agendador', t)
      rmSync(d.ficheiroAgendador, { force: true })
    }
  }
  const relogio = setInterval(() => void processarAgendadas(), 60_000)
  void importarNuvem().catch(() => {}).then(() => processarAgendadas())
  return { processarAgendadas, parar: () => clearInterval(relogio), videoDe: (t) => previas.get(t) ?? null }
}
