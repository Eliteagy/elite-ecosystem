import { useEffect, useState } from 'react'
import { RefreshCw, Trash2, TrendingUp } from 'lucide-react'
import type { ContaSeguida, MedidaConta } from '../../shared/pesquisa'
import { msgErro } from './ConteudoUI'
import { LogoRede } from './LogoRede'

/** Engenharia reversa → Contas a acompanhar: seguidores (e visualizações médias no YouTube) semana a semana. */

const NOME_REDE = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' } as const
const fmt = (n: number | null): string => (n === null ? '—' : n >= 1e6 ? `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} M` : n >= 1e4 ? `${Math.round(n / 1e3)} mil` : n.toLocaleString('pt-PT'))
const data = (d: string): string => {
  const m = d.match(/^\d{4}-(\d{2})-(\d{2})/)
  return m ? `${m[2]}/${m[1]}` : d
}

/** Variação entre a última medida válida e a medida válida mais antiga (até 12 semanas). */
function variacao(ms: MedidaConta[]): { abs: number; pct: number; desde: string } | null {
  const ok = ms.filter((m) => m.seguidores !== null)
  if (ok.length < 2) return null
  const agora = ok[0]!.seguidores!
  const antes = ok[ok.length - 1]!.seguidores!
  return { abs: agora - antes, pct: antes ? ((agora - antes) / antes) * 100 : 0, desde: data(ok[ok.length - 1]!.medidoEm) }
}

export function AcompanharContas() {
  const [lista, setLista] = useState<ContaSeguida[]>([])
  const [url, setUrl] = useState('')
  const [aFazer, setAFazer] = useState<'novo' | 'medir' | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    window.api.reverse.contas().then(setLista).catch((e) => setErro(msgErro(e)))
  }, [])
  const correr = async (k: 'novo' | 'medir', f: () => Promise<ContaSeguida[]>): Promise<void> => {
    setAFazer(k)
    setErro(null)
    try {
      setLista(await f())
    } catch (e) {
      setErro(msgErro(e))
    } finally {
      setAFazer(null)
    }
  }
  const seguir = (): void => void correr('novo', () => window.api.reverse.seguirConta(url.trim()).then((l) => (setUrl(''), l)))

  return (
    <section className="card vg">
      <div className="cnt-estr-h">
        <div>
          <h3><TrendingUp size={16} /> Contas a acompanhar</h3>
          <span className="mut small">Concorrentes e referências no Instagram, TikTok e YouTube. Uma vez por semana a app guarda os seguidores (e as visualizações médias no YouTube) e mostra quem está a crescer.</span>
        </div>
        <button type="button" className="btn sm" disabled={!lista.length || aFazer !== null} onClick={() => void correr('medir', () => window.api.reverse.medirContas())}>
          <RefreshCw size={13} /> {aFazer === 'medir' ? 'A medir…' : 'Medir agora'}
        </button>
      </div>
      <div className="vg-novo">
        <input className="inp" placeholder="instagram.com/conta · tiktok.com/@conta · youtube.com/@canal · ou @conta (Instagram)" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) seguir() }} aria-label="Conta a acompanhar" />
        <button type="button" className="btn pri" disabled={!url.trim() || aFazer !== null} onClick={seguir}>{aFazer === 'novo' ? 'A ler…' : 'Acompanhar'}</button>
      </div>
      {erro && <p className="err small" role="alert">{erro}</p>}
      {lista.length > 0 && (
        <div className="md-tbl">
          <table className="em-tab">
            <thead><tr><th>Conta</th><th>Seguidores</th><th>Variação</th><th>Posts</th><th>Views médias</th><th>Última medida</th><th /></tr></thead>
            <tbody>
              {[...lista].sort((a, b) => (variacao(b.medidas)?.pct ?? -1e9) - (variacao(a.medidas)?.pct ?? -1e9)).map((c) => {
                const u = c.medidas[0]
                const v = variacao(c.medidas)
                return (
                  <tr key={c.id}>
                    <td><span className="dl-tl"><LogoRede p={NOME_REDE[c.rede]} size={15} /> <span>{c.nome}</span></span></td>
                    <td>{fmt(c.medidas.find((m) => m.seguidores !== null)?.seguidores ?? null)}</td>
                    <td className={v ? (v.abs >= 0 ? 'ok' : 'err') : 'mut'}>{v ? `${v.abs >= 0 ? '+' : ''}${fmt(v.abs)} (${v.pct.toFixed(1)} %) desde ${v.desde}` : 'falta 1 semana'}</td>
                    <td>{fmt(u?.posts ?? null)}</td>
                    <td>{fmt(u?.viewsMedia ?? null)}</td>
                    <td className="mut small">{u ? (u.erro ? <span className="err">{u.erro}</span> : data(u.medidoEm)) : '—'}</td>
                    <td><button type="button" className="icobtn" aria-label={`Deixar de acompanhar ${c.nome}`} title="Deixar de acompanhar" onClick={() => void correr('medir', () => window.api.reverse.deixarDeSeguir(c.id))}><Trash2 size={14} /></button></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
