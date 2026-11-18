import { useEffect, useState } from 'react'
import type { Criativo, EstadoValidacao } from '../../shared/tipos'
import type { DadosBiblioteca } from '../../shared/biblioteca'
import { useT } from './i18n'

export type EstK = 'review' | 'redo' | 'approved' | 'live' | 'dead'
export const ESTK: EstK[] = ['review', 'redo', 'approved', 'live', 'dead']
export const COR_EST: Record<EstK, string> = { review: 'var(--info)', redo: 'var(--warn)', approved: 'var(--ok)', live: 'var(--signal)', dead: 'var(--faint)' }
const DE_VALIDACAO: Record<EstadoValidacao, EstK> = { por_validar: 'review', a_refazer: 'redo', aprovado: 'approved', morto: 'dead' }

/** Estado mostrado: "No ar" manda sobre a validacao; senao vem do estado calculado pelo dominio. */
export const estK = (c: Criativo, est: Record<number, EstadoValidacao>): EstK =>
  c.estado === 'live' ? 'live' : DE_VALIDACAO[est[c.id] ?? 'por_validar']

export function Badge({ k, className = '' }: { k: EstK; className?: string }) {
  const { t } = useT()
  return (
    <span className={`bd ${className}`}>
      <span className="dot" style={{ background: COR_EST[k] }} />
      {t(`st.${k}`)}
    </span>
  )
}

let cacheBib: Promise<DadosBiblioteca> | null = null
/** Winners, estruturas e aprendizagens: uma leitura por sessao. */
export function useBiblioteca(): DadosBiblioteca | null {
  const [d, setD] = useState<DadosBiblioteca | null>(null)
  useEffect(() => {
    cacheBib ??= window.api.biblioteca.dados()
    let vivo = true
    cacheBib.then((x) => vivo && setD(x)).catch(() => {
      cacheBib = null
    })
    return () => {
      vivo = false
    }
  }, [])
  return d
}

const cacheRefs = new Map<number, Promise<Record<string, string>>>()
export function useRefs(largura: number): Record<string, string> {
  const [r, setR] = useState<Record<string, string>>({})
  useEffect(() => {
    let p = cacheRefs.get(largura)
    if (!p) {
      p = window.api.biblioteca.refs(largura)
      cacheRefs.set(largura, p)
    }
    let vivo = true
    p.then((x) => vivo && setR(x)).catch(() => cacheRefs.delete(largura))
    return () => {
      vivo = false
    }
  }, [largura])
  return r
}

export function VazioEspaco({ espaco, o, onCriar }: { espaco: string; o: string; onCriar: () => void }) {
  const { t } = useT()
  return (
    <div className="vazio">
      <div>
        <b>{t('empty.title', { espaco, o })}</b>
        {t('empty.body')}
        <br />
        <button type="button" className="btn" onClick={onCriar} style={{ marginTop: 12 }}>
          {t('empty.goCreate')}
        </button>
      </div>
    </div>
  )
}
