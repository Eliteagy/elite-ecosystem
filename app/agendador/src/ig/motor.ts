// Motor das automações Instagram: comentário → resposta pública + 1.ª DM com botão → (seguir) → (email) → passos.
// Cada pessoa tem UMA linha em ig_disparo por regra e por post; o estado dessa linha é onde ela está no fluxo.
import { casaTexto, emailValido, escolherVariante, preencher, regraServePost, type RegraIg } from '../../../src/shared/ig-automacoes'
import { decifrar, type Env, type Fetcher } from '../nucleo'
import { enviarDm, ErroGraph, msgBotao, msgLink, msgTexto, respostaPrivada, responderComentario, segueConta } from './graph'

export const SCHEMA_IG = `CREATE TABLE IF NOT EXISTS ig_conta (id TEXT PRIMARY KEY, nome TEXT NOT NULL, cliente TEXT NOT NULL DEFAULT '', token_cifrado TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'ok', erro TEXT, atualizado_em TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS ig_regra (id TEXT PRIMARY KEY, conta TEXT NOT NULL, dados TEXT NOT NULL, ativa INTEGER NOT NULL DEFAULT 1, atualizado_em TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS ig_disparo (
  id TEXT PRIMARY KEY, regra TEXT NOT NULL, conta TEXT NOT NULL, media TEXT NOT NULL, comentario TEXT NOT NULL UNIQUE,
  pessoa TEXT NOT NULL, nome TEXT NOT NULL DEFAULT '', texto TEXT NOT NULL DEFAULT '', igsid TEXT,
  estado TEXT NOT NULL, passo INTEGER NOT NULL DEFAULT 0, email TEXT, erro TEXT, tentativas INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL, enviado_em TEXT, atualizado_em TEXT NOT NULL,
  UNIQUE (regra, media, pessoa)
);
CREATE INDEX IF NOT EXISTS ig_disparo_estado ON ig_disparo (estado, criado_em);
CREATE INDEX IF NOT EXISTS ig_disparo_igsid ON ig_disparo (conta, igsid, estado);`

/** fila: à espera do limite por hora ou de nova tentativa · aberto: 1.ª DM enviada, à espera do clique ·
 *  seguir: à espera que siga · email: à espera do email · passos: à espera de um clique a meio dos passos. */
export type EstadoDisparo = 'fila' | 'aberto' | 'seguir' | 'email' | 'passos' | 'fim' | 'falhou' | 'expirado'

export interface Disparo {
  id: string
  regra: string
  conta: string
  media: string
  comentario: string
  pessoa: string
  nome: string
  texto: string
  igsid: string | null
  estado: EstadoDisparo
  passo: number
  email: string | null
  tentativas: number
  criado_em: string
}

export const PRAZO_RESPOSTA_PRIVADA_MS = 7 * 24 * 3600_000
export const MAX_TENTATIVAS_IG = 3
const JANELA_24H_MS = 24 * 3600_000

export interface Comentario {
  conta: string
  id: string
  texto: string
  media: string
  de: string
  nome: string
}
export interface Mensagem {
  conta: string
  de: string
  texto?: string
  payload?: string
}

const iso = (t: number): string => new Date(t).toISOString()
const novoId = (): string => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('')
const payload = (id: string, acao: string): string => `ig:${id}:${acao}`
export function lerPayload(p: string): { id: string; acao: string } | null {
  const m = /^ig:([0-9a-f]{24}):(abrir|p\d{1,2})$/.exec(p)
  return m ? { id: m[1]!, acao: m[2]! } : null
}

async function tokenDe(env: Env, conta: string): Promise<string | null> {
  const c = await env.DB.prepare("SELECT token_cifrado FROM ig_conta WHERE id = ? AND estado = 'ok'").bind(conta).first<{ token_cifrado: string }>()
  if (!c) return null
  try {
    return JSON.parse(await decifrar(env, c.token_cifrado)).token as string
  } catch {
    return null
  }
}
async function regrasAtivas(env: Env, conta: string): Promise<RegraIg[]> {
  const { results } = await env.DB.prepare('SELECT dados FROM ig_regra WHERE conta = ? AND ativa = 1 ORDER BY atualizado_em').bind(conta).all<{ dados: string }>()
  return results.map((r) => JSON.parse(r.dados) as RegraIg)
}
async function regraDe(env: Env, id: string): Promise<RegraIg | null> {
  const r = await env.DB.prepare('SELECT dados FROM ig_regra WHERE id = ?').bind(id).first<{ dados: string }>()
  return r ? (JSON.parse(r.dados) as RegraIg) : null
}
async function marcarContaMorta(env: Env, conta: string, e: unknown): Promise<void> {
  if (e instanceof ErroGraph && e.tokenMorto) {
    await env.DB.prepare("UPDATE ig_conta SET estado = 'religar', erro = ? WHERE id = ?").bind('A ligação expirou: volta a Ligar a conta no Ecosystem.', conta).run()
  }
}
const msgDe = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 300)
async function gravar(env: Env, id: string, campos: Record<string, unknown>, agora: number): Promise<void> {
  const k = Object.keys(campos)
  await env.DB.prepare(`UPDATE ig_disparo SET ${k.map((c) => `${c} = ?`).join(', ')}, atualizado_em = ? WHERE id = ?`).bind(...k.map((c) => campos[c]), iso(agora), id).run()
}

/** Um comentário novo (webhook). Devolve o id do disparo criado, ou null se nenhuma regra casou. */
export async function aoComentario(env: Env, f: Fetcher, c: Comentario, agora: number): Promise<string | null> {
  // comentários da própria conta (incluindo as nossas respostas públicas) nunca disparam
  if (!c.de || c.de === c.conta) return null
  const regra = (await regrasAtivas(env, c.conta)).find((r) => regraServePost(r, c.media) && casaTexto(c.texto, r.palavras, r.modo))
  if (!regra) return null
  const id = novoId()
  // UNIQUE(comentario) e UNIQUE(regra, media, pessoa): webhook repetido ou 2.º comentário da mesma pessoa não dispara outra vez
  const r = (await env.DB.prepare(
    "INSERT OR IGNORE INTO ig_disparo (id, regra, conta, media, comentario, pessoa, nome, texto, estado, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'fila', ?, ?)",
  )
    .bind(id, regra.id, c.conta, c.media, c.id, c.de, c.nome.slice(0, 60), c.texto.slice(0, 500), iso(agora), iso(agora))
    .run()) as { meta?: { changes?: number } }
  if (r?.meta?.changes === 0) return null
  await abrir(env, f, id, agora)
  return id
}

/** Envia a resposta pública e a 1.ª DM, se o limite por hora deixar. Usado no webhook e no cron (fila). */
export async function abrir(env: Env, f: Fetcher, id: string, agora: number): Promise<void> {
  const d = await env.DB.prepare('SELECT * FROM ig_disparo WHERE id = ?').bind(id).first<Disparo>()
  if (!d || d.estado !== 'fila') return
  if (agora - Date.parse(d.criado_em) > PRAZO_RESPOSTA_PRIVADA_MS) return gravar(env, id, { estado: 'expirado', erro: 'Passaram 7 dias: a Meta já não deixa responder a este comentário.' }, agora)
  const regra = await regraDe(env, d.regra)
  if (!regra) return gravar(env, id, { estado: 'falhou', erro: 'A regra foi apagada.' }, agora)
  const enviadas = await env.DB.prepare('SELECT COUNT(*) AS n FROM ig_disparo WHERE regra = ? AND enviado_em > ?').bind(regra.id, iso(agora - 3600_000)).first<{ n: number }>()
  if ((enviadas?.n ?? 0) >= regra.limiteHora) return // fica na fila; o cron tenta outra vez
  const token = await tokenDe(env, d.conta)
  if (!token) return gravar(env, id, { estado: 'falhou', erro: 'A conta não está ligada no agendador.' }, agora)
  try {
    await respostaPrivada(f, token, d.conta, d.comentario, msgBotao(preencher(regra.abertura.texto, d.nome), regra.abertura.botao, payload(id, 'abrir')))
    await gravar(env, id, { estado: 'aberto', enviado_em: iso(agora), erro: null }, agora)
  } catch (e) {
    await marcarContaMorta(env, d.conta, e)
    const tent = d.tentativas + 1
    return gravar(env, id, { estado: tent >= MAX_TENTATIVAS_IG ? 'falhou' : 'fila', tentativas: tent, erro: msgDe(e) }, agora)
  }
  // a resposta pública é um extra: se falhar, a DM já foi e o disparo continua
  const publica = escolherVariante(regra.respostaPublica, d.comentario)
  if (publica) await responderComentario(f, token, d.comentario, preencher(publica, d.nome)).catch(async (e) => gravar(env, id, { erro: `Resposta pública falhou: ${msgDe(e)}` }, agora))
}

/** Envia os passos a partir de `desde`. Para num passo 'botao' (espera o clique) ou no fim. */
async function correrPassos(env: Env, f: Fetcher, d: Disparo, regra: RegraIg, token: string, igsid: string, desde: number, agora: number): Promise<void> {
  for (let i = desde; i < regra.passos.length; i++) {
    const p = regra.passos[i]!
    const texto = preencher(p.texto, d.nome)
    if (p.tipo === 'botao') {
      await enviarDm(f, token, d.conta, igsid, msgBotao(texto, p.botao, payload(d.id, `p${i + 1}`)))
      return gravar(env, d.id, { estado: 'passos', passo: i + 1, erro: null }, agora)
    }
    await enviarDm(f, token, d.conta, igsid, p.tipo === 'link' ? msgLink(texto, p.botao, p.url) : msgTexto(texto))
  }
  await gravar(env, d.id, { estado: 'fim', passo: regra.passos.length, erro: null }, agora)
}

/** Depois do clique no botão da 1.ª DM: seguir → email → passos. */
async function continuar(env: Env, f: Fetcher, d: Disparo, regra: RegraIg, token: string, igsid: string, agora: number): Promise<void> {
  if (regra.seguirObrigatorio && !(await segueConta(f, token, igsid))) {
    await enviarDm(f, token, d.conta, igsid, msgBotao(preencher(regra.textoSeguir, d.nome), regra.abertura.botao, payload(d.id, 'abrir')))
    return gravar(env, d.id, { estado: 'seguir', erro: null }, agora)
  }
  if (regra.pedirEmail && !d.email) {
    await enviarDm(f, token, d.conta, igsid, msgTexto(preencher(regra.textoEmail, d.nome)))
    return gravar(env, d.id, { estado: 'email', erro: null }, agora)
  }
  await correrPassos(env, f, d, regra, token, igsid, 0, agora)
}

/** Mensagem ou clique recebido (webhook de messaging). */
export async function aoMensagem(env: Env, f: Fetcher, m: Mensagem, agora: number): Promise<void> {
  let d: Disparo | null = null
  let acao = ''
  const p = m.payload ? lerPayload(m.payload) : null
  if (p) {
    d = await env.DB.prepare('SELECT * FROM ig_disparo WHERE id = ? AND conta = ?').bind(p.id, m.conta).first<Disparo>()
    acao = p.acao
  } else if (m.texto) {
    // texto solto só interessa a quem está a meio de dar o email
    d = await env.DB.prepare("SELECT * FROM ig_disparo WHERE conta = ? AND igsid = ? AND estado = 'email' ORDER BY atualizado_em DESC LIMIT 1").bind(m.conta, m.de).first<Disparo>()
    acao = 'email'
  }
  if (!d || ['fim', 'falhou', 'expirado', 'fila'].includes(d.estado)) return
  if (d.igsid && d.igsid !== m.de) return // o botão é de outra pessoa
  const regra = await regraDe(env, d.regra)
  const token = await tokenDe(env, d.conta)
  if (!regra || !token) return
  if (!d.igsid) {
    await gravar(env, d.id, { igsid: m.de }, agora)
    d.igsid = m.de
  }
  try {
    if (acao === 'abrir' && ['aberto', 'seguir'].includes(d.estado)) return await continuar(env, f, d, regra, token, m.de, agora)
    if (acao.startsWith('p') && d.estado === 'passos' && Number(acao.slice(1)) === d.passo) return await correrPassos(env, f, d, regra, token, m.de, d.passo, agora)
    if (acao === 'email' && d.estado === 'email') {
      const email = emailValido(m.texto ?? '')
      if (!email) return await enviarDm(f, token, d.conta, m.de, msgTexto('Hmm, esse email não parece certo. Escreve só o email, por exemplo nome@gmail.com'))
      await gravar(env, d.id, { email }, agora)
      d.email = email
      return await correrPassos(env, f, d, regra, token, m.de, 0, agora)
    }
  } catch (e) {
    await marcarContaMorta(env, d.conta, e)
    await gravar(env, d.id, { erro: msgDe(e) }, agora)
  }
}

/** Cron: tenta outra vez a fila (limite por hora ou erro passageiro) e fecha o que já não tem janela. */
export async function cronIg(env: Env, f: Fetcher, agora: number): Promise<number> {
  const { results } = await env.DB.prepare("SELECT id FROM ig_disparo WHERE estado = 'fila' ORDER BY criado_em LIMIT 20").all<{ id: string }>()
  for (const r of results) await abrir(env, f, r.id, agora)
  // à espera de clique/email há mais de 24 h: a Meta já não deixa escrever-lhe sem ela falar primeiro
  await env.DB.prepare("UPDATE ig_disparo SET estado = 'expirado', erro = 'Sem resposta em 24 h.', atualizado_em = ? WHERE estado IN ('seguir','email','passos') AND atualizado_em < ?").bind(iso(agora), iso(agora - JANELA_24H_MS)).run()
  return results.length
}
