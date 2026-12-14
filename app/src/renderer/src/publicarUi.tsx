// Peças partilhadas pelos ecrãs de Publicar (Conteúdo → Publicar e Conta → Ligações).
import type { Rede } from '../../shared/publicar'

export const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
export const ICONE: Record<Rede, string> = { youtube: '▶', tiktok: '♪', instagram: '◎', facebook: 'f', linkedin: 'in', pinterest: 'P' }
export const COR_ICONE: Record<Rede, string> = { youtube: '#ff0033', tiktok: '#111', instagram: 'linear-gradient(45deg,#f58529,#dd2a7b,#8134af)', facebook: '#1877f2', linkedin: '#0a66c2', pinterest: '#e60023' }
export const dataCurta = (iso: string): string => new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`).toLocaleString('pt-PT', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function Icone({ r }: { r: Rede }) {
  return <span className="pub-ic" style={{ background: COR_ICONE[r] }} aria-hidden>{ICONE[r]}</span>
}
