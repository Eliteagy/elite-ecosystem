// Cofre de passwords (Conta → Cofre). Tipos e validação partilhados. As passwords nunca vêm ao ecrã na lista:
// só uma de cada vez, a pedido (revelar) ou direto para a área de transferência (copiar).

export interface CampoExtra {
  nome: string
  valor: string
  secreto: boolean
}

export interface EntradaCofre {
  id: string
  /** Cliente da lista do Publicar (0 = Eu). */
  cliente: number
  titulo: string
  url: string
  utilizador: string
  password: string
  notas: string
  extras: CampoExtra[]
  /** Conta Google desta pessoa: ao ligar o Google na app, o login abre já nesta conta (login_hint). */
  google?: boolean
  atualizadaEm: string
}

/** O que a lista mostra: sem password nem extras secretos. */
export type EntradaVisivel = Omit<EntradaCofre, 'password' | 'extras'> & {
  temPassword: boolean
  extras: Array<{ nome: string; valor: string | null; secreto: boolean }>
}

export type EstadoCofre = { estado: 'sem_cofre' } | { estado: 'bloqueado'; esperaSeg: number } | { estado: 'aberto'; entradas: EntradaVisivel[]; bloqueiaEmMin: number }

export interface ApiCofre {
  cofre: {
    estado: () => Promise<EstadoCofre>
    criar: (mestra: string) => Promise<void>
    abrir: (mestra: string) => Promise<void>
    bloquear: () => Promise<void>
    guardar: (e: Omit<EntradaCofre, 'atualizadaEm' | 'password'> & { password: string | null }) => Promise<EntradaVisivel>
    apagar: (id: string) => Promise<void>
    revelar: (id: string, campo: string) => Promise<string>
    copiar: (id: string, campo: string) => Promise<void>
    /** Escolhe o CSV exportado do Google/Brave e junta-o ao cofre. null = cancelado. */
    importar: () => Promise<{ novas: number; atualizadas: number; ignoradas: number } | null>
    apagarCsv: () => Promise<void>
    gerar: (tamanho: number) => Promise<string>
    mudarMestra: (atual: string, nova: string) => Promise<void>
  }
}

export const LIM_COFRE = { entradas: 2000, titulo: 120, url: 500, utilizador: 200, password: 500, notas: 4000, extras: 12, extraNome: 40, extraValor: 500, mestraMin: 10, mestraMax: 200 } as const
export const ID_ENTRADA_RE = /^[A-Za-z0-9_-]{8,64}$/

export const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i
const t = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '')

/** Valida a entrada vinda do ecrã. password null = manter a que já existe. */
export function validarEntrada(v: unknown): { ok: true; valor: Omit<EntradaCofre, 'atualizadaEm' | 'password'> & { password: string | null } } | { ok: false; erro: string } {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const id = typeof o['id'] === 'string' ? o['id'] : ''
  if (!ID_ENTRADA_RE.test(id)) return { ok: false, erro: 'Entrada inválida.' }
  const titulo = t(o['titulo'], LIM_COFRE.titulo).trim()
  if (!titulo) return { ok: false, erro: 'Dá um nome à entrada (ex.: Instagram da Marisa).' }
  const utilizador = t(o['utilizador'], LIM_COFRE.utilizador).trim()
  const google = o['google'] === true
  if (google && !EMAIL_RE.test(utilizador)) return { ok: false, erro: 'Numa conta Google, o utilizador tem de ser o email (ex.: nome@gmail.com).' }
  const cli = Number(o['cliente'])
  const extras = (Array.isArray(o['extras']) ? o['extras'] : []).slice(0, LIM_COFRE.extras).flatMap((x) => {
    const e = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>
    const nome = t(e['nome'], LIM_COFRE.extraNome).trim()
    const valor = t(e['valor'], LIM_COFRE.extraValor)
    return nome || valor ? [{ nome: nome || 'Campo', valor, secreto: e['secreto'] === true }] : []
  })
  return {
    ok: true,
    valor: {
      id,
      cliente: Number.isInteger(cli) && cli >= 0 && cli < 1e9 ? cli : 0,
      titulo,
      url: t(o['url'], LIM_COFRE.url).trim(),
      utilizador,
      google,
      password: o['password'] === null ? null : t(o['password'], LIM_COFRE.password),
      notas: t(o['notas'], LIM_COFRE.notas),
      extras,
    },
  }
}

export function visivel(e: EntradaCofre): EntradaVisivel {
  const { password, extras, ...resto } = e
  return { ...resto, temPassword: password.length > 0, extras: extras.map((x) => ({ nome: x.nome, secreto: x.secreto, valor: x.secreto ? null : x.valor })) }
}
