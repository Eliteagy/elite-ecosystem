// Automações Instagram (tipo ManyChat): forma das regras, validação e o "casar" de um comentário com uma regra.
// Puro: corre igual no Worker (agendador/) e na app, para os dois validarem com as mesmas regras.

export type ModoPalavra = 'palavra' | 'contem'

export type PassoFluxo =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'link'; texto: string; botao: string; url: string }
  | { tipo: 'botao'; texto: string; botao: string }

export interface RegraIg {
  id: string
  /** ig_user_id da conta profissional (a da app ou a de um cliente). */
  conta: string
  nome: string
  ativa: boolean
  /** ids dos posts, ou 'todos'. */
  posts: string[] | 'todos'
  palavras: string[]
  modo: ModoPalavra
  /** Variantes da resposta pública ao comentário (vazio = não responde em público). */
  respostaPublica: string[]
  /** Primeira DM (Private Reply): texto + botão. */
  abertura: { texto: string; botao: string }
  /** Só segue para os passos se a pessoa seguir a conta. */
  seguirObrigatorio: boolean
  textoSeguir: string
  /** Pede o email antes dos passos. */
  pedirEmail: boolean
  textoEmail: string
  passos: PassoFluxo[]
  /** Máximo de DMs novas por hora nesta regra (anti-spam). */
  limiteHora: number
}

export const LIMITES = {
  palavras: 20,
  palavra: 40,
  posts: 50,
  variantes: 5,
  texto: 900,
  botao: 20,
  passos: 8,
  nome: 80,
  url: 500,
  limiteHoraMax: 200,
} as const

export const ID_REGRA_RE = /^[A-Za-z0-9_-]{8,64}$/
const ID_META_RE = /^\d{5,30}$/

/** Minúsculas, sem acentos, só letras/números separados por um espaço. */
export function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

/** O comentário contém uma das palavras-chave? 'palavra' exige palavra inteira; 'contem' aceita dentro de outra. */
export function casaTexto(texto: string, palavras: readonly string[], modo: ModoPalavra): boolean {
  const t = normalizar(texto)
  if (!t) return false
  for (const p of palavras) {
    const k = normalizar(p)
    if (!k) continue
    if (modo === 'contem' ? t.includes(k) : ` ${t} `.includes(` ${k} `)) return true
  }
  return false
}

export function regraServePost(r: Pick<RegraIg, 'posts'>, mediaId: string): boolean {
  return r.posts === 'todos' || r.posts.includes(mediaId)
}

/** Escolha estável de variante: o mesmo comentário dá sempre a mesma (repetir o webhook não muda nada). */
export function escolherVariante(variantes: readonly string[], semente: string): string {
  if (!variantes.length) return ''
  let h = 0
  for (let i = 0; i < semente.length; i++) h = (h * 31 + semente.charCodeAt(i)) >>> 0
  return variantes[h % variantes.length]!
}

/** {nome} → @username da pessoa. */
export function preencher(texto: string, nome: string): string {
  return texto.replace(/\{nome\}/g, nome ? `@${nome}` : '').replace(/ {2,}/g, ' ').trim()
}

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/
export function emailValido(s: string): string | null {
  const e = s.trim().replace(/^mailto:/i, '')
  return e.length <= 254 && EMAIL_RE.test(e) ? e.toLowerCase() : null
}

const URL_RE = /^https:\/\/[^\s<>"]+$/i

type Res<T> = { ok: true; valor: T } | { ok: false; erro: string }
const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '')

function validarPasso(v: unknown, i: number): Res<PassoFluxo> {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const texto = txt(o['texto'], LIMITES.texto)
  if (!texto) return { ok: false, erro: `Passo ${i + 1}: falta o texto.` }
  if (o['tipo'] === 'texto') return { ok: true, valor: { tipo: 'texto', texto } }
  const botao = txt(o['botao'], LIMITES.botao)
  if (!botao) return { ok: false, erro: `Passo ${i + 1}: falta o texto do botão (até ${LIMITES.botao} caracteres).` }
  if (o['tipo'] === 'botao') return { ok: true, valor: { tipo: 'botao', texto, botao } }
  if (o['tipo'] === 'link') {
    const url = txt(o['url'], LIMITES.url)
    if (!URL_RE.test(url)) return { ok: false, erro: `Passo ${i + 1}: o link tem de começar por https://` }
    return { ok: true, valor: { tipo: 'link', texto, botao, url } }
  }
  return { ok: false, erro: `Passo ${i + 1}: tipo desconhecido.` }
}

/** Valida tudo o que vem de fora (ecrã ou rede). Devolve a regra limpa ou o erro em PT-PT.
 *  contaOpcional: rascunho na app, antes de a conta estar ligada (conta = ''). O Worker exige sempre a conta. */
export function validarRegra(v: unknown, opcoes: { contaOpcional?: boolean } = {}): Res<RegraIg> {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const id = typeof o['id'] === 'string' ? o['id'] : ''
  if (!ID_REGRA_RE.test(id)) return { ok: false, erro: 'Id da regra inválido.' }
  const conta = typeof o['conta'] === 'string' ? o['conta'] : ''
  if (!ID_META_RE.test(conta) && !(opcoes.contaOpcional && conta === '')) return { ok: false, erro: 'Escolhe a conta de Instagram.' }
  const nome = txt(o['nome'], LIMITES.nome) || 'Sem nome'

  let posts: string[] | 'todos'
  if (o['posts'] === 'todos') posts = 'todos'
  else if (Array.isArray(o['posts'])) {
    posts = [...new Set(o['posts'].filter((p): p is string => typeof p === 'string' && ID_META_RE.test(p)))].slice(0, LIMITES.posts)
    if (!posts.length) return { ok: false, erro: 'Escolhe pelo menos um post (ou "todos os posts").' }
  } else return { ok: false, erro: 'Escolhe pelo menos um post (ou "todos os posts").' }

  const palavras = Array.isArray(o['palavras'])
    ? [...new Set(o['palavras'].map((p) => txt(p, LIMITES.palavra)).filter((p) => normalizar(p)))].slice(0, LIMITES.palavras)
    : []
  if (!palavras.length) return { ok: false, erro: 'Falta a palavra-chave (por exemplo "arroz").' }
  const modo: ModoPalavra = o['modo'] === 'contem' ? 'contem' : 'palavra'

  const respostaPublica = Array.isArray(o['respostaPublica'])
    ? o['respostaPublica'].map((p) => txt(p, LIMITES.texto)).filter(Boolean).slice(0, LIMITES.variantes)
    : []

  const ab = (o['abertura'] && typeof o['abertura'] === 'object' ? o['abertura'] : {}) as Record<string, unknown>
  const abertura = { texto: txt(ab['texto'], LIMITES.texto), botao: txt(ab['botao'], LIMITES.botao) }
  if (!abertura.texto || !abertura.botao) return { ok: false, erro: 'A primeira DM precisa de texto e de botão.' }

  const seguirObrigatorio = o['seguirObrigatorio'] === true
  const textoSeguir = txt(o['textoSeguir'], LIMITES.texto) || 'Para receberes, segue a conta e carrega outra vez no botão 👇'
  const pedirEmail = o['pedirEmail'] === true
  const textoEmail = txt(o['textoEmail'], LIMITES.texto) || 'Qual é o teu melhor email? Escreve-o aqui na conversa.'

  const brutos = Array.isArray(o['passos']) ? o['passos'].slice(0, LIMITES.passos) : []
  const passos: PassoFluxo[] = []
  for (let i = 0; i < brutos.length; i++) {
    const p = validarPasso(brutos[i], i)
    if (!p.ok) return p
    passos.push(p.valor)
  }
  if (!passos.length) return { ok: false, erro: 'Falta pelo menos um passo depois do botão (por exemplo o link).' }

  const lh = Number(o['limiteHora'])
  const limiteHora = Number.isFinite(lh) ? Math.min(LIMITES.limiteHoraMax, Math.max(1, Math.round(lh))) : 60

  return {
    ok: true,
    valor: { id, conta, nome, ativa: o['ativa'] !== false, posts, palavras, modo, respostaPublica, abertura, seguirObrigatorio, textoSeguir, pedirEmail, textoEmail, passos, limiteHora },
  }
}

// ---------- app: regras guardadas no PC (antes e depois de ligar ao Worker) ----------

/** Cartões do quadro. Os passos usam `passo-<n>`. */
export type IdCartao = 'gatilho' | 'publica' | 'abertura' | 'seguir' | 'email' | 'fim' | `passo-${number}`
export type Posicoes = Partial<Record<IdCartao, { x: number; y: number }>>

export interface RegraLocal {
  regra: RegraIg
  /** Cliente da lista do Publicar (0 = Eu). A conta de Instagram fica em regra.conta quando estiver ligada. */
  cliente: number
  posicoes: Posicoes
  atualizadaEm: string
}

export interface NumerosRegra {
  comentarios: number
  dms: number
  cliques: number
  emails: number
  fila: number
}

export interface ContaLigada {
  igId: string
  nome: string
}

export interface EstadoAutomacoes {
  regras: RegraLocal[]
  /** A app tem a ligação ao agendador na nuvem (a mesma do Publicar). */
  ligado: boolean
  /** Contas já ligadas às automações, por cliente (0 = Eu). */
  contas: Record<number, ContaLigada>
  numeros: Record<string, NumerosRegra>
  /** Aviso a mostrar (ex.: o agendador não respondeu). */
  aviso: string | null
}

export interface ApiAutomacoes {
  automacoes: {
    estado: () => Promise<EstadoAutomacoes>
    guardar: (r: RegraLocal) => Promise<{ ok: true; regra: RegraLocal; aviso: string | null } | { ok: false; erro: string }>
    ligar: (cliente: number) => Promise<{ conta: ContaLigada; aviso: string | null }>
    apagar: (id: string) => Promise<void>
  }
}

export const MAX_REGRAS_LOCAIS = 100
const COORD = 5000

/** Valida a regra vinda do ecrã antes de a gravar no PC. */
export function validarRegraLocal(v: unknown): Res<RegraLocal> {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const r = validarRegra(o['regra'], { contaOpcional: true })
  if (!r.ok) return r
  const cli = Number(o['cliente'])
  const cliente = Number.isInteger(cli) && cli >= 0 && cli < 1e9 ? cli : 0
  const posicoes: Posicoes = {}
  const pos = (o['posicoes'] && typeof o['posicoes'] === 'object' ? o['posicoes'] : {}) as Record<string, unknown>
  for (const [k, p] of Object.entries(pos).slice(0, 40)) {
    if (!/^(gatilho|publica|abertura|seguir|email|fim|passo-\d{1,2})$/.test(k)) continue
    const q = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>
    const x = Number(q['x'])
    const y = Number(q['y'])
    if (Number.isFinite(x) && Number.isFinite(y) && Math.abs(x) < COORD && Math.abs(y) < COORD) posicoes[k as IdCartao] = { x: Math.round(x), y: Math.round(y) }
  }
  return { ok: true, valor: { regra: r.valor, cliente, posicoes, atualizadaEm: new Date().toISOString() } }
}

/** Regra nova, já válida exceto a palavra-chave (o ecrã pede-a). */
export function regraNova(id: string, cliente: number): RegraLocal {
  return {
    cliente,
    posicoes: {},
    atualizadaEm: new Date().toISOString(),
    regra: {
      id,
      conta: '',
      nome: 'Nova regra',
      ativa: false,
      posts: 'todos',
      palavras: [],
      modo: 'palavra',
      respostaPublica: ['Enviei-te DM {nome} 👀'],
      abertura: { texto: 'Obrigado por comentares {nome}! Tenho isto pronto para ti 👇', botao: 'Ok, seguir em frente' },
      seguirObrigatorio: false,
      textoSeguir: 'Para receberes, segue a conta e carrega outra vez no botão 👇',
      pedirEmail: false,
      textoEmail: 'Qual é o teu melhor email? Escreve-o aqui na conversa.',
      passos: [{ tipo: 'link', texto: 'Aqui está, {nome} 🙌', botao: 'Abrir', url: 'https://eliteagency.digital' }],
      limiteHora: 60,
    },
  }
}
