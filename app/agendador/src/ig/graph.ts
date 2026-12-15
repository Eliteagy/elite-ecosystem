// Chamadas à Graph API usadas pelas automações Instagram. Todas com o token da Página ligada à conta.
import { GRAPH, type Fetcher } from '../nucleo'

export type MensagemIg =
  | { text: string }
  | { attachment: { type: 'template'; payload: { template_type: 'button'; text: string; buttons: Array<{ type: 'postback'; title: string; payload: string } | { type: 'web_url'; title: string; url: string }> } } }

export const msgTexto = (texto: string): MensagemIg => ({ text: texto.slice(0, 1000) })
export const msgBotao = (texto: string, botao: string, payload: string): MensagemIg => ({
  attachment: { type: 'template', payload: { template_type: 'button', text: texto.slice(0, 640), buttons: [{ type: 'postback', title: botao.slice(0, 20), payload }] } },
})
export const msgLink = (texto: string, botao: string, url: string): MensagemIg => ({
  attachment: { type: 'template', payload: { template_type: 'button', text: texto.slice(0, 640), buttons: [{ type: 'web_url', title: botao.slice(0, 20), url }] } },
})

/** Erro da Graph API com o código da Meta (190 = token inválido/expirado). */
export class ErroGraph extends Error {
  constructor(
    msg: string,
    readonly codigo: number,
    readonly status: number,
  ) {
    super(msg)
  }
  get tokenMorto(): boolean {
    return this.codigo === 190
  }
}

async function chamar(f: Fetcher, url: string, init: RequestInit, onde: string, token: string): Promise<Record<string, unknown>> {
  const r = await f(url, init)
  const t = await r.text().catch(() => '')
  let d: Record<string, unknown> = {}
  try {
    d = (JSON.parse(t) ?? {}) as Record<string, unknown>
  } catch {
    d = {}
  }
  if (!r.ok || d['error']) {
    const e = (d['error'] && typeof d['error'] === 'object' ? d['error'] : {}) as Record<string, unknown>
    const msg = (typeof e['error_user_msg'] === 'string' && e['error_user_msg']) || (typeof e['message'] === 'string' && e['message']) || `HTTP ${r.status}`
    // o token nunca sai num erro
    throw new ErroGraph(`${onde}: ${token ? msg.split(token).join('***') : msg}`.slice(0, 300), Number(e['code']) || 0, r.status)
  }
  return d
}

const jsonPost = (token: string, corpo: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
  body: JSON.stringify(corpo),
})

/** Resposta pública ao comentário. */
export async function responderComentario(f: Fetcher, token: string, comentarioId: string, texto: string): Promise<void> {
  await chamar(f, `${GRAPH}/${comentarioId}/replies`, jsonPost(token, { message: texto.slice(0, 2200) }), 'Resposta pública', token)
}

/** Private Reply: a 1.ª DM, ligada ao comentário (só 1 por comentário, até 7 dias depois). */
export async function respostaPrivada(f: Fetcher, token: string, conta: string, comentarioId: string, m: MensagemIg): Promise<void> {
  await chamar(f, `${GRAPH}/${conta}/messages`, jsonPost(token, { recipient: { comment_id: comentarioId }, message: m }), 'DM', token)
}

/** DM normal, dentro da janela de 24 h aberta pela pessoa (clique ou mensagem). */
export async function enviarDm(f: Fetcher, token: string, conta: string, igsid: string, m: MensagemIg): Promise<void> {
  await chamar(f, `${GRAPH}/${conta}/messages`, jsonPost(token, { recipient: { id: igsid }, message: m }), 'DM', token)
}

/** A pessoa segue a conta? (só funciona depois de ela ter falado com a conta, o que o clique garante). */
export async function segueConta(f: Fetcher, token: string, igsid: string): Promise<boolean> {
  const d = await chamar(f, `${GRAPH}/${igsid}?fields=is_user_follow_business`, { headers: { Authorization: `Bearer ${token}` } }, 'Ver se segue', token)
  return d['is_user_follow_business'] === true
}

/** Liga a Página à app para receber os eventos de mensagens (cliques nos botões e respostas). */
export async function subscreverPagina(f: Fetcher, token: string, paginaId: string): Promise<void> {
  const q = new URLSearchParams({ subscribed_fields: 'messages,messaging_postbacks,feed' })
  await chamar(f, `${GRAPH}/${paginaId}/subscribed_apps?${q}`, { method: 'POST', headers: { Authorization: `Bearer ${token}` } }, 'Subscrever a Página', token)
}
