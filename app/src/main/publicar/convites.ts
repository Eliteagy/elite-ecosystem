// Link de ligação para clientes (lado da app). O Worker do agendador recebe o login do cliente e devolve as contas
// cifradas com a chave pública desta instalação; a chave privada vive só no cofre (safeStorage) deste PC.
import { createDecipheriv, generateKeyPairSync, privateDecrypt, randomBytes, constants } from 'node:crypto'
import { REDES, type Rede } from '../../shared/publicar'
import type { ConfigNuvem } from './nuvem'
import type { AppCred, Conta, Fetcher } from './oauth'

export const REDES_LINK = ['tiktok', 'linkedin', 'pinterest'] as const satisfies readonly Rede[]
export type RedeLink = (typeof REDES_LINK)[number]
export const ehRedeLink = (v: unknown): v is RedeLink => typeof v === 'string' && (REDES_LINK as readonly string[]).includes(v)

export interface ParChaves {
  publica: string
  privada: string
}
export function gerarChaves(): ParChaves {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  return { publica: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'), privada: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString() }
}

/** Inverso de cifrarParaApp (agendador/src/convites.ts): RSA-OAEP SHA-256 → chave AES-256-GCM → texto. */
export function decifrarDoWorker(privadaPem: string, carga: string): string {
  const c = JSON.parse(carga) as { k?: string; iv?: string; ct?: string }
  if (!c.k || !c.iv || !c.ct) throw new Error('carga inválida')
  const aes = privateDecrypt({ key: privadaPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(c.k, 'base64'))
  const ct = Buffer.from(c.ct, 'base64')
  const d = createDecipheriv('aes-256-gcm', aes, Buffer.from(c.iv, 'base64'))
  d.setAuthTag(ct.subarray(ct.length - 16))
  return Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]).toString('utf8')
}

/** Só aceita contas bem formadas e de redes que o link permite: o Worker é nosso, mas o que vem da rede valida-se. */
export function contasValidas(t: string): Partial<Record<Rede, Conta>> {
  const o = JSON.parse(t) as Record<string, unknown>
  const out: Partial<Record<Rede, Conta>> = {}
  for (const [r, v] of Object.entries(o)) {
    if (!(REDES as readonly string[]).includes(r) || !ehRedeLink(r)) continue
    const c = v as Partial<Conta>
    if (typeof c.token !== 'string' || !c.token || typeof c.alvo !== 'string' || typeof c.nome !== 'string') continue
    out[r] = { token: c.token, refresh: typeof c.refresh === 'string' ? c.refresh : null, expira: typeof c.expira === 'number' ? c.expira : null, nome: c.nome.slice(0, 120), alvo: c.alvo.slice(0, 200) }
  }
  return out
}

export function clienteConvites(c: ConfigNuvem, f: Fetcher) {
  const pedir = async (caminho: string, init: RequestInit = {}): Promise<Record<string, unknown>> => {
    const r = await f(`${c.url}${caminho}`, { ...init, headers: { Authorization: `Bearer ${c.segredo}`, 'Content-Type': 'application/json' } })
    const d = ((await r.json().catch(() => ({}))) ?? {}) as Record<string, unknown>
    if (!r.ok) throw new Error(`Agendador na nuvem: ${typeof d['erro'] === 'string' ? d['erro'] : `HTTP ${r.status}`}`)
    return d
  }
  return {
    enviarApp: async (rede: RedeLink, app: AppCred): Promise<void> => {
      await pedir(`/apps/${rede}`, { method: 'PUT', body: JSON.stringify({ clientId: app.clientId, clientSecret: app.clientSecret }) })
    },
    criar: async (cliente: number, nome: string, redes: RedeLink[], chavePublica: string, dias = 7): Promise<{ url: string; expira: string }> => {
      const d = await pedir('/convites', { method: 'POST', body: JSON.stringify({ id: randomBytes(32).toString('base64url'), cliente, nome, redes, chavePublica, dias }) })
      if (typeof d['url'] !== 'string' || typeof d['expira'] !== 'string') throw new Error('Agendador na nuvem: resposta sem link.')
      return { url: d['url'], expira: d['expira'] }
    },
    ligacoes: async (): Promise<Array<{ id: number; cliente: number; carga: string }>> => ((await pedir('/ligacoes'))['ligacoes'] as Array<{ id: number; cliente: number; carga: string }>) ?? [],
    apagarLigacao: async (id: number): Promise<void> => {
      await pedir(`/ligacoes/${id}`, { method: 'DELETE' })
    },
  }
}
