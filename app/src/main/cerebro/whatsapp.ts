/**
 * Ponte para a conversa "Mensagem para mim" do WhatsApp do Gui. A ligação (whatsapp-web.js) é a do módulo
 * WhatsApp da própria Ecosystem (src/main/whatsapp), no mesmo processo: não se abre um segundo dispositivo.
 * Só esta conversa passa; o módulo nunca entrega mensagens de outras.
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

/** O que a ponte usa do serviço WhatsApp (src/main/whatsapp/servico.ts). */
export interface FonteWhatsappPropria {
  mensagensProprias(depoisDe: number): unknown
  enviarProprio(texto: string): Promise<void>
}

const MAX_MENSAGENS = 20

/** Valida a fila "Mensagem para mim": mesmo vinda do próprio processo, é texto escrito por fora. */
export function lerSelf(j: unknown): LeituraWhatsapp {
  if (typeof j !== 'object' || j === null) return { ligado: false, erro: 'Resposta estranha do WhatsApp.', mensagens: [] }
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
  return { ligado, erro: ligado ? null : 'O WhatsApp da Ecosystem não está ligado: liga-o e lê o código QR com o telemóvel.', mensagens }
}

export function criarPonteWhatsapp(fonte: FonteWhatsappPropria): PonteWhatsapp {
  return {
    async ler(depoisDe) {
      try {
        return lerSelf(fonte.mensagensProprias(Math.floor(depoisDe)))
      } catch (e) {
        return { ligado: false, erro: `Não consegui ler o WhatsApp: ${e instanceof Error ? e.message : String(e)}`, mensagens: [] }
      }
    },
    async enviar(texto) {
      await fonte.enviarProprio(texto.slice(0, 4000))
    },
  }
}
