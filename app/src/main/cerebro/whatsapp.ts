/**
 * Ponte para a conversa "Mensagem para mim" do WhatsApp do Gui. A ligação (whatsapp-web.js) é a do
 * Agent Floor (127.0.0.1:4317), que já está ligado ao número: não se abre um segundo dispositivo.
 * Só esta conversa passa; o Agent Floor nunca entrega mensagens de outras.
 */

export interface MensagemWhatsapp {
  id: string
  at: number
  texto: string
}

export interface LeituraWhatsapp {
  ligado: boolean
  erro: string | null
  mensagens: MensagemWhatsapp[]
}

export interface PonteWhatsapp {
  ler(depoisDe: number): Promise<LeituraWhatsapp>
  enviar(texto: string): Promise<void>
}

const MAX_MENSAGENS = 20

/** Valida a resposta do Agent Floor: tudo o que vem da rede é não confiável. */
export function lerSelf(j: unknown): LeituraWhatsapp {
  if (typeof j !== 'object' || j === null) return { ligado: false, erro: 'Resposta estranha do Agent Floor.', mensagens: [] }
  const o = j as Record<string, unknown>
  const lista = Array.isArray(o.mensagens) ? o.mensagens : []
  const mensagens: MensagemWhatsapp[] = []
  for (const m of lista.slice(-MAX_MENSAGENS)) {
    if (typeof m !== 'object' || m === null) continue
    const x = m as Record<string, unknown>
    if (typeof x.at !== 'number' || !Number.isFinite(x.at)) continue
    mensagens.push({ id: typeof x.id === 'string' ? x.id : '', at: x.at, texto: typeof x.text === 'string' ? x.text.slice(0, 4000) : '' })
  }
  mensagens.sort((a, b) => a.at - b.at)
  const ligado = o.ligado === true
  return { ligado, erro: ligado ? null : 'O WhatsApp do Agent Floor não está ligado.', mensagens }
}

export function criarPonteWhatsapp(base = 'http://127.0.0.1:4317'): PonteWhatsapp {
  return {
    async ler(depoisDe) {
      try {
        const r = await fetch(`${base}/whatsapp/self?after=${encodeURIComponent(String(Math.floor(depoisDe)))}`, { signal: AbortSignal.timeout(5_000) })
        if (r.status === 404) return { ligado: false, erro: 'O Agent Floor não tem a conversa do Cérebro (reinicia-o).', mensagens: [] }
        if (!r.ok) return { ligado: false, erro: `Agent Floor respondeu ${r.status}.`, mensagens: [] }
        return lerSelf(await r.json())
      } catch {
        return { ligado: false, erro: 'O Agent Floor está desligado (IAs > Comando > Ligar).', mensagens: [] }
      }
    },
    async enviar(texto) {
      const r = await fetch(`${base}/whatsapp/self/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: texto.slice(0, 4000) }),
        signal: AbortSignal.timeout(30_000),
      })
      if (!r.ok) throw new Error(`Agent Floor respondeu ${r.status}`)
    },
  }
}
