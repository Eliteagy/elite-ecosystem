import { useCallback, useEffect, useState } from 'react'
import type { ResumoCustos } from '../../shared/copiloto'
import { useT } from './i18n'

const usd = (v: number | null, d = 3): string => (v === null ? 'n/a' : `US$${v.toFixed(d)}`)
const TIPOS = ['copiloto', 'ganchos', 'sonda']

function Quebra({ titulo, linhas }: { titulo: string; linhas: Array<{ nome: string; usd: number; n: number }> }) {
  const { t } = useT()
  const max = Math.max(...linhas.map((l) => l.usd), 0.000001)
  return (
    <section className="card co-card">
      <h3>{titulo}</h3>
      {linhas.length === 0 && <p className="muted">{t('co.none')}</p>}
      {linhas.map((l) => (
        <div key={l.nome} className="co-row">
          <span className="co-n">{l.nome}</span>
          <span className="co-bar"><i style={{ width: `${Math.max((l.usd / max) * 100, l.usd > 0 ? 3 : 0)}%` }} /></span>
          <span className="num mono">{usd(l.usd)}</span>
          <span className="muted num co-c">{t('co.calls', { n: l.n })}</span>
        </div>
      ))}
    </section>
  )
}

export function Custos() {
  const { t } = useT()
  const [r, setR] = useState<ResumoCustos | null>(null)
  const [lim, setLim] = useState('')
  const [aviso, setAviso] = useState('')
  const carregar = useCallback(() => {
    window.api.custos.resumo().then((x) => {
      setR(x)
      setLim(x.limiteDiario === null ? '' : String(x.limiteDiario))
    }).catch(() => undefined)
  }, [])
  useEffect(carregar, [carregar])
  if (!r) return <div className="pad"><p className="muted">…</p></div>
  const nomeTipo = (k: string): string => (TIPOS.includes(k) ? t(`co.type.${k}`) : k)
  const guardar = (): void => {
    const v = Number(lim.replace(',', '.'))
    window.api.custos.definirLimite(Number.isFinite(v) && v > 0 ? v : null).then((x) => {
      setR(x)
      setAviso(t('co.saved'))
    }).catch(() => undefined)
  }
  return (
    <div className="pad co">
      <h2 className="co-h">{t('co.title')}</h2>
      <p className="muted co-sub">{t('co.sub')}</p>
      <div className="co-kpis">
        {([['co.today', r.hoje], ['co.d7', r.d7], ['co.d30', r.d30]] as const).map(([k, v]) => (
          <div key={k} className="card co-kpi" data-co-kpi={k}>
            <span className="muted">{t(k)}</span>
            <b className="num">{usd(v, 2)}</b>
          </div>
        ))}
        <div className="card co-kpi" data-co-kpi="perApproved">
          <span className="muted">{t('co.perApproved')}</span>
          <b className="num">{r.custoPorAprovado === null ? '—' : usd(r.custoPorAprovado, 3)}</b>
          <span className="muted">{r.custoPorAprovado === null ? t('co.perApprovedNone') : t('co.approvedN', { n: r.aprovados })}</span>
        </div>
      </div>
      <div className="co-grid">
        <Quebra titulo={t('co.bySpace')} linhas={r.porEspaco.map((x) => ({ nome: x.espaco || t('co.noSpace'), usd: x.usd, n: x.n }))} />
        <Quebra titulo={t('co.byType')} linhas={r.porTipo.map((x) => ({ nome: nomeTipo(x.tipo), usd: x.usd, n: x.n }))} />
        <Quebra titulo={t('co.byEngine')} linhas={r.porMotor.map((x) => ({ nome: x.motor === 'claude' ? 'Claude' : 'Codex', usd: x.usd, n: x.n }))} />
        <section className="card co-card">
          <h3>{t('co.limit')}</h3>
          <p className="muted">{t('co.limitHelp')}</p>
          <div className="co-lim">
            <input className="inp" data-co-limit inputMode="decimal" value={lim} placeholder="—" onChange={(e) => { setLim(e.target.value); setAviso('') }} />
            <button type="button" className="btn pri sm" data-co-save onClick={guardar}>{t('co.save')}</button>
            {aviso && <span className="muted">{aviso}</span>}
          </div>
        </section>
      </div>
      <h3 className="co-h3">{t('co.last')}</h3>
      {r.ultimas.length === 0 ? (
        <p className="muted">{t('co.none')}</p>
      ) : (
        <div className="tbl">
          <table data-co-table>
            <thead>
              <tr>
                <th>{t('co.col.when')}</th><th>{t('co.col.engine')}</th><th>{t('co.col.type')}</th><th>{t('co.col.space')}</th>
                <th className="r">{t('co.col.tokens')}</th><th className="r">{t('co.col.cost')}</th><th>{t('co.col.ok')}</th>
              </tr>
            </thead>
            <tbody>
              {r.ultimas.map((u) => (
                <tr key={u.id}>
                  <td className="mono">{new Date(u.quando).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</td>
                  <td>{u.motor === 'claude' ? 'Claude' : 'Codex'}</td>
                  <td>{nomeTipo(u.tipo)}</td>
                  <td>{u.espaco ?? '—'}</td>
                  <td className="r num">{u.tokens.toLocaleString('en-GB')}</td>
                  <td className="r num mono">{usd(u.usd)}</td>
                  <td>{u.ok ? t('co.ok') : <span className="err">{t('co.fail')}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
