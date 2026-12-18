/**
 * Gemini por HTTP (REST v1beta), sem SDK. Fica fora do motor/ (Claude/Codex por CLI): o registo_motor
 * só aceita 'claude' e 'codex'. A chave vem do cofre (safeStorage) e nunca sai do processo main.
 */

export const MODELO_RAPIDO = 'gemini-2.5-flash'
/** Reserva quando os outros estão sobrecarregados (503 "high demand"): mais leve e com menos procura. */
export const MODELO_RESERVA = 'gemini-2.5-flash-lite'
/** Melhor primeiro (muito melhor em PT-PT). A chave grátis não tem quota do Pro: 429/404 passa ao seguinte. */
export const CADEIA_GUIOES = ['gemini-3.1-pro-preview', 'gemini-3-flash-preview', MODELO_RAPIDO]

export type SchemaGemini = Record<string, unknown>

export interface PedidoGemini {
  chave: string
  modelo: string
  prompt: string
  sistema?: string
  schema?: SchemaGemini
  pesquisaGoogle?: boolean
  temperatura?: number
  timeoutMs?: number
  /** Imagens (JPEG/PNG em base64) enviadas antes do texto: visão do Gemini. */
  imagens?: Array<{ mime: string; base64: string }>
}

export class ErroGemini extends Error {
  constructor(
    message: string,
    readonly estado: number,
  ) {
    super(message)
  }
  /** Quota, modelo indisponível ou sobrecarga: vale a pena tentar o modelo seguinte. */
  get passarAoSeguinte(): boolean {
    return this.estado === 429 || this.estado === 404 || this.estado === 503
  }
}

export async function gerarGemini(p: PedidoGemini): Promise<string> {
  const ctrl = new AbortController()
  const t = setTimeout(() => ctrl.abort(), p.timeoutMs ?? 75_000)
  try {
    const corpo: Record<string, unknown> = {
      contents: [{ role: 'user', parts: [...(p.imagens ?? []).map((i) => ({ inlineData: { mimeType: i.mime, data: i.base64 } })), { text: p.prompt }] }],
      generationConfig: {
        temperature: p.temperatura ?? 0.9,
        maxOutputTokens: 8192,
        ...(p.schema ? { responseMimeType: 'application/json', responseSchema: p.schema } : {}),
      },
      ...(p.sistema ? { systemInstruction: { parts: [{ text: p.sistema }] } } : {}),
      ...(p.pesquisaGoogle ? { tools: [{ googleSearch: {} }] } : {}),
    }
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.modelo)}:generateContent`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': p.chave },
      body: JSON.stringify(corpo),
    })
    const json = (await res.json().catch(() => ({}))) as {
      error?: { message?: string }
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    if (!res.ok) throw new ErroGemini(json.error?.message?.slice(0, 200) ?? `HTTP ${res.status}`, res.status)
    const texto = json.candidates?.[0]?.content?.parts?.map((x) => x.text ?? '').join('') ?? ''
    if (!texto) throw new ErroGemini('Resposta vazia do Gemini', 502)
    return texto
  } catch (e) {
    if (e instanceof ErroGemini) throw e
    if ((e as Error)?.name === 'AbortError') throw new ErroGemini('O Gemini demorou demasiado a responder', 504)
    throw new ErroGemini((e as Error)?.message ?? 'Falha de rede', 0)
  } finally {
    clearTimeout(t)
  }
}

/** Tira o primeiro objeto ou array JSON de uma resposta (as chamadas com pesquisa Google não forçam JSON). */
export function extrairJson<T>(texto: string): T {
  const cerca = texto.match(/```(?:json)?\s*([\s\S]*?)```/)
  const bruto = cerca ? cerca[1]! : texto
  const ini = bruto.search(/[[{]/)
  const fim = Math.max(bruto.lastIndexOf('}'), bruto.lastIndexOf(']'))
  if (ini < 0 || fim < ini) throw new Error('Resposta da IA sem JSON')
  return JSON.parse(bruto.slice(ini, fim + 1)) as T
}
