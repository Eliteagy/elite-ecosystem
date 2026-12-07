import { useCallback, useEffect, useRef, useState } from 'react'
import { version } from '../../../package.json'
import logo from './assets/logo.svg'
import { aplicarCor, aplicarFundo, aplicarVidro, corGuardada, CORES, escuroGuardado, FUNDOS, fundoGuardado, guardarEscuro, guardarImagem, imagemGuardada, vidroGuardado } from './aparencia'
import type { EstadoMotor, NomeMotor, RegistoMotor, ResultadoMotor, TipoErro } from '../../shared/tipos'

const NOMES: Record<NomeMotor, string> = { claude: 'Claude', codex: 'Codex' }

const ERRO_AMIGAVEL: Record<TipoErro, string> = {
  sem_sessao: 'Not logged in. Open a terminal, sign in to this engine, then test again.',
  limite: 'The engine hit its usage limit. Wait for the limit to reset, then test again.',
  binario_nao_encontrado: 'Binary not found. Install the engine or add it to your PATH, then test again.',
  timeout: 'Timed out. The engine took too long to answer. Test again; if it repeats, check your connection.',
  json_invalido: 'Invalid JSON. The engine answered, but not in the format the app needs. Test again.',
  sem_saida: 'The engine returned nothing. Test again.',
  falha_processo: 'The engine process failed. Check that it runs in a terminal, then test again.',
}

const fmtUsd = (v: number | null): string => (v === null ? 'n/a' : `US$${v.toFixed(4)}`)
const fmtMs = (ms: number): string => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`)
const fmtTok = (motor: NomeMotor, total: number): string => (motor === 'codex' && total <= 0 ? 'n/a' : total.toLocaleString('en-GB'))

type Teste =
  | { fase: 'idle' }
  | { fase: 'a_correr'; desde: number; estado: string }
  | { fase: 'feito'; r: ResultadoMotor }
  | { fase: 'erro'; msg: string }

function ganchoDe(saida: unknown): string | null {
  if (saida && typeof saida === 'object' && 'gancho' in saida) {
    const g = (saida as { gancho: unknown }).gancho
    return typeof g === 'string' ? g : null
  }
  return null
}

function CartaoMotor({ estado, onFeito }: { estado: EstadoMotor | undefined; onFeito: () => void }) {
  const motor = estado?.motor
  const [t, setT] = useState<Teste>({ fase: 'idle' })
  const [seg, setSeg] = useState(0)
  const ativo = useRef(false)

  useEffect(() => {
    if (t.fase !== 'a_correr') return
    const id = setInterval(() => setSeg(Math.floor((Date.now() - t.desde) / 1000)), 500)
    return () => clearInterval(id)
  }, [t])

  useEffect(
    () =>
      window.api.aoEvento((e) => {
        if (!ativo.current) return
        setT((cur) => (cur.fase === 'a_correr' ? { ...cur, estado: e.estado === 'fila' ? 'Queued' : e.estado === 'a_correr' ? 'Running' : cur.estado } : cur))
      }),
    [],
  )

  if (!estado || !motor) return <div className="card">Checking engine…</div>

  const testar = async (): Promise<void> => {
    ativo.current = true
    setSeg(0)
    setT({ fase: 'a_correr', desde: Date.now(), estado: 'Queued' })
    try {
      const r = await window.api.motores.testar(motor)
      setT({ fase: 'feito', r })
    } catch (x) {
      setT({ fase: 'erro', msg: x instanceof Error ? x.message : String(x) })
    } finally {
      ativo.current = false
      onFeito()
    }
  }

  const nome = NOMES[motor]
  return (
    <div className="card">
      <div className="card-h">
        <h3 className="eng-name">{nome}</h3>
        <span className={`pill ${estado.encontrado ? 'ok' : 'stop'}`}>{estado.encontrado ? 'Found' : 'Not found'}</span>
      </div>
      <dl className="kv">
        <dt>Version</dt>
        <dd>{estado.versao ?? 'unknown'}</dd>
        <dt>Location</dt>
        <dd className="mono">{estado.caminho ?? '—'}</dd>
        {estado.detalhe && (
          <>
            <dt>Note</dt>
            <dd>{estado.detalhe}</dd>
          </>
        )}
      </dl>
      <button type="button" className="btn pri" disabled={t.fase === 'a_correr'} onClick={() => void testar()}>
        {t.fase === 'a_correr' ? <><span className="spin" aria-hidden="true" /> Testing…</> : `Test ${nome}`}
      </button>

      <div className="result" aria-live="polite">
        {t.fase === 'a_correr' && (
          <span>
            {t.estado} · <span className="num">{seg} s</span> elapsed
          </span>
        )}
        {t.fase === 'erro' && <span className="err">{t.msg}</span>}
        {t.fase === 'feito' && !t.r.ok && (
          <>
            <span className="err">{t.r.erro ? ERRO_AMIGAVEL[t.r.erro.tipo] : 'The test failed.'}</span>
            {t.r.erro && <span className="mono" style={{ color: 'var(--ink-faint)' }}>{t.r.erro.mensagem.slice(0, 240)}</span>}
            <span className="num">{fmtMs(t.r.ms)} · {t.r.tentativas} attempt(s)</span>
          </>
        )}
        {t.fase === 'feito' && t.r.ok && (
          <>
            <span className="hook">{ganchoDe(t.r.saida) ?? JSON.stringify(t.r.saida)}</span>
            <span className="num">
              {fmtMs(t.r.ms)} · {fmtTok(motor, t.r.tokens.total)} tokens · {motor === 'codex' ? 'n/a' : fmtUsd(t.r.custoUsd)}
              {t.r.alarmeCusto && <span className="alarm"> · Cost alarm</span>}
            </span>
          </>
        )}
      </div>
    </div>
  )
}

/** Aparência como no Cinemex: cor de destaque e vidro (desliga o vidro em PCs lentos). */
function Aparencia() {
  const [cor, setCor] = useState(corGuardada)
  const [vidro, setVidro] = useState(vidroGuardado)
  return (
    <div className="aparencia">
      <div className="lbl" style={{ marginBottom: 10 }}>Aparência</div>
      <div className="apa-linha" role="radiogroup" aria-label="Cor de destaque">
        {CORES.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={cor === c.id} className={`apa-cor ${cor === c.id ? 'on' : ''}`} title={c.nome} onClick={() => { aplicarCor(c.id); setCor(c.id) }}>
            <i style={{ background: `rgb(${c.rgb})` }} />
            <span>{c.nome}</span>
          </button>
        ))}
      </div>
      <label className="apa-vidro">
        <input type="checkbox" checked={vidro} onChange={(e) => { aplicarVidro(e.target.checked); setVidro(e.target.checked) }} />
        <span>Vidro (Liquid Glass). Desliga se a app ficar lenta neste PC.</span>
      </label>
      <Fundo />
    </div>
  )
}

/** Fundo da app: fundos prontos ou uma imagem tua (fica só neste PC). */
function Fundo() {
  const [fundo, setFundo] = useState(fundoGuardado)
  const [img, setImg] = useState(imagemGuardada)
  const [escuro, setEscuro] = useState(escuroGuardado)
  const [erro, setErro] = useState<string | null>(null)
  const escolher = (id: string): void => { aplicarFundo(id); setFundo(id) }
  const carregar = async (f: File | undefined): Promise<void> => {
    if (!f) return
    setErro(null)
    try {
      await guardarImagem(f)
      setImg(imagemGuardada())
      setFundo('imagem')
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e))
    }
  }
  return (
    <div className="apa-fundo">
      <div className="lbl" style={{ margin: '18px 0 10px' }}>Fundo</div>
      <div className="fundos" role="radiogroup" aria-label="Fundo da app">
        {FUNDOS.filter((f) => f.id !== 'imagem').map((f) => (
          <button key={f.id} type="button" role="radio" aria-checked={fundo === f.id} className={`fundo-op ${fundo === f.id ? 'on' : ''}`} onClick={() => escolher(f.id)}>
            <i style={{ background: f.css }} />
            <span>{f.nome}</span>
          </button>
        ))}
        {img && (
          <button type="button" role="radio" aria-checked={fundo === 'imagem'} className={`fundo-op ${fundo === 'imagem' ? 'on' : ''}`} onClick={() => escolher('imagem')}>
            <i style={{ background: `url("${img}") center / cover` }} />
            <span>A minha imagem</span>
          </button>
        )}
        <label className="fundo-op novo">
          <i><span>+</span></i>
          <span>{img ? 'Trocar imagem' : 'Escolher imagem'}</span>
          <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { void carregar(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      </div>
      {fundo === 'imagem' && (
        <label className="apa-vidro">
          <span>Escurecer a imagem</span>
          <input type="range" min={0} max={90} step={5} value={escuro} style={{ width: 200, height: 'auto' }} onChange={(e) => { const n = Number(e.target.value); setEscuro(n); guardarEscuro(n) }} />
          <span className="mut">{escuro} %</span>
        </label>
      )}
      {erro && <p className="err small" role="alert">{erro}</p>}
    </div>
  )
}

export function Settings() {
  const [estados, setEstados] = useState<EstadoMotor[] | null>(null)
  const [registo, setRegisto] = useState<RegistoMotor[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const recarregarRegisto = useCallback(() => {
    window.api.motores.registo().then(setRegisto).catch((x: unknown) => setErro(x instanceof Error ? x.message : String(x)))
  }, [])

  useEffect(() => {
    window.api.motores.estado().then(setEstados).catch((x: unknown) => setErro(x instanceof Error ? x.message : String(x)))
    recarregarRegisto()
  }, [recarregarRegisto])

  return (
    <>
      <Aparencia />
      <div>
        <div className="lbl" style={{ marginBottom: 10 }}>Engines</div>
        {erro && <p className="err" role="alert">{erro}</p>}
        <div className="engines">
          <CartaoMotor estado={estados?.find((e) => e.motor === 'claude')} onFeito={recarregarRegisto} />
          <CartaoMotor estado={estados?.find((e) => e.motor === 'codex')} onFeito={recarregarRegisto} />
        </div>
      </div>

      <div>
        <div className="lbl" style={{ marginBottom: 10 }}>Last 20 engine calls</div>
        {registo && registo.length === 0 ? (
          <div className="empty">
            <h3>No engine calls yet</h3>
            <p>Run a test above. Every call to Claude or Codex is logged here with its time and cost.</p>
          </div>
        ) : (
          <div className="tbl">
            <table>
              <thead>
                <tr>
                  <th>When</th><th>Engine</th><th>Role</th><th className="r">Time</th><th className="r">Tokens</th><th className="r">Cost</th><th>Result</th>
                </tr>
              </thead>
              <tbody>
                {(registo ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="num">{r.quando}</td>
                    <td>{NOMES[r.motor]}</td>
                    <td>{r.papel}</td>
                    <td className="r num">{fmtMs(r.ms)}</td>
                    <td className="r num">{fmtTok(r.motor, r.tokensTotal)}</td>
                    <td className="r num">
                      {r.motor === 'codex' ? 'n/a' : fmtUsd(r.custoUsd)}
                      {r.alarmeCusto && <span className="alarm" title="Cost above US$0.10"> ▲ over US$0.10</span>}
                    </td>
                    <td>
                      {r.ok ? <span className="pill ok">OK</span> : <span className="pill stop" title={r.erro ?? ''}>Failed</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <div className="lbl" style={{ marginBottom: 10 }}>About</div>
        <div className="card about">
          <img src={logo} alt="" />
          <div>
            <div style={{ fontWeight: 600 }}>Elite Ecosystem</div>
            <div className="num" style={{ color: 'var(--muted)' }}>Version {version}</div>
            <div style={{ color: 'var(--muted)' }}>Developed by Espaço Exemplo</div>
          </div>
        </div>
      </div>
    </>
  )
}
