import { useCallback, useEffect, useState } from 'react'
import type { BlocoScript, CorpoScript, EstadoScript, EstadoVariante, Script, ScriptEntrada, VarianteScript } from '../../shared/tipos'
import {
  ESTADOS_VARIANTE,
  LIMITE_TESTE,
  emTeste,
  gerarEmFalta,
  pecaGravada,
  pecasEmTeste,
  pecasPorGravar,
  proximoId,
  totalPossivel,
  varianteValida,
  type Peca,
} from '../../shared/scripts'
import { Teleprompter, type ModoTp } from './Teleprompter'

const ESTADOS: Array<{ v: EstadoScript; nome: string; pill: string }> = [
  { v: 'draft', nome: 'Rascunho', pill: 'mute' },
  { v: 'recorded', nome: 'Gravado', pill: 'info' },
  { v: 'edited', nome: 'Editado', pill: 'ok' },
]
const NOME_VARIANTE: Record<EstadoVariante, string> = {
  idea: 'Ideia',
  'to-record': 'Por gravar',
  recorded: 'Gravado',
  edited: 'Editado',
  live: 'No ar',
  paused: 'Pausado',
}
const estadoNome = (e: EstadoScript): string => ESTADOS.find((x) => x.v === e)?.nome ?? e
const estadoPill = (e: EstadoScript): string => ESTADOS.find((x) => x.v === e)?.pill ?? 'mute'
const nomeFicheiro = (p: string): string => p.split(/[\\/]/).pop() ?? p
const msg = (x: unknown): string => (x instanceof Error ? x.message : String(x))
const resumo = (t: string, n = 64): string => (t.length > n ? `${t.slice(0, n).trimEnd()}…` : t)

type Rascunho = Omit<Script, 'videoPath' | 'createdAt' | 'updatedAt' | 'blocos'>
const deScript = (s: Script): Rascunho => ({
  id: s.id,
  espacoId: s.espacoId,
  titulo: s.titulo,
  formato: s.formato,
  estado: s.estado,
  prefixo: s.prefixo,
  ganchos: s.ganchos.map((g) => ({ ...g })),
  corpos: s.corpos.map((c) => ({ ...c, blocos: c.blocos.map((b) => ({ ...b })) })),
  ctas: s.ctas.map((c) => ({ ...c })),
  variantes: s.variantes.map((v) => ({ ...v })),
  notas: s.notas,
})

export function Scripts({ espacoId, abrirId = null, onGerarIA }: { espacoId: number | null; abrirId?: number | null; onGerarIA?: () => void }) {
  const [lista, setLista] = useState<Script[] | null>(null)
  const [aberto, setAberto] = useState<Script | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(() => {
    if (espacoId === null) return
    window.api.scripts.list(espacoId).then(setLista).catch((x: unknown) => setErro(msg(x)))
  }, [espacoId])

  useEffect(() => {
    setAberto(null)
    setLista(null)
    carregar()
  }, [carregar])

  // Elite Ecosystem: um guião acabado de gerar com IA abre logo no editor.
  useEffect(() => {
    if (abrirId === null) return
    window.api.scripts.get(abrirId).then((s) => s && setAberto(s)).catch((x: unknown) => setErro(msg(x)))
  }, [abrirId])

  const criar = async (): Promise<void> => {
    if (espacoId === null) return
    try {
      const entrada: ScriptEntrada = {
        espacoId,
        titulo: `Guião novo ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
        formato: 'video-split',
        estado: 'draft',
        prefixo: '',
        ganchos: [{ id: 'G1', texto: '' }],
        corpos: [{ id: 'B1', nome: 'Corpo principal', blocos: [] }],
        ctas: [{ id: 'C1', texto: '', motion: '' }],
        variantes: [],
        notas: '',
      }
      setAberto(await window.api.scripts.save(entrada))
      carregar()
    } catch (x) {
      setErro(msg(x))
    }
  }

  if (espacoId === null) return <div className="empty"><h3>Escolhe um espaço</h3><p>Escolhe um espaço no menu para veres os guiões dele.</p></div>
  if (aberto)
    return (
      <Editor
        key={aberto.id}
        script={aberto}
        onMudou={(s) => {
          setAberto(s)
          carregar()
        }}
        onVoltar={() => {
          setAberto(null)
          carregar()
        }}
      />
    )

  return (
    <>
      {erro && <p className="err" role="alert">{erro}</p>}
      <div className="card-h" style={{ marginBottom: 0 }}>
        <span className="lbl">{lista ? `${lista.length} ${lista.length === 1 ? 'guião' : 'guiões'}` : 'A carregar…'}</span>
        <span className="acts">
          {onGerarIA && <button type="button" className="btn pri" onClick={onGerarIA}>Gerar com IA</button>}
          <button type="button" className={onGerarIA ? 'btn' : 'btn pri'} onClick={() => void criar()}>Guião novo</button>
        </span>
      </div>
      {lista && lista.length === 0 && (
        <div className="empty">
          <h3>Este espaço ainda não tem guiões</h3>
          <p>Escreve ganchos, corpos e CTAs, combina-os em variantes e lê as peças no teleprompter enquanto gravas.</p>
        </div>
      )}
      {lista && lista.length > 0 && (
        <div className="tbl">
          <table>
            <thead>
              <tr><th>Título</th><th>Estado</th><th className="r">Ganchos</th><th className="r">Variantes</th><th className="r">Em teste</th></tr>
            </thead>
            <tbody>
              {lista.map((s) => (
                <tr key={s.id} className="rowlink">
                  <td style={{ whiteSpace: 'normal' }}>
                    <button type="button" className="linkbtn" onClick={() => setAberto(s)}>{s.titulo}</button>
                  </td>
                  <td><span className={`pill ${estadoPill(s.estado)}`}>{estadoNome(s.estado)}</span></td>
                  <td className="r num">{s.ganchos.length}</td>
                  <td className="r num">{s.variantes.length}</td>
                  <td className="r num">{emTeste(s).length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

function Gravado({ valor, onChange, nome }: { valor: boolean | undefined; onChange: (v: boolean) => void; nome: string }) {
  return (
    <label className="chk">
      <input type="checkbox" checked={valor === true} onChange={(e) => onChange(e.target.checked)} aria-label={`${nome} gravado`} />
      <span>Gravado</span>
    </label>
  )
}

async function copiar(texto: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(texto)
  } catch {
    const t = document.createElement('textarea')
    t.value = texto
    document.body.appendChild(t)
    t.select()
    document.execCommand('copy')
    t.remove()
  }
}

function Editor({ script, onMudou, onVoltar }: { script: Script; onMudou: (s: Script) => void; onVoltar: () => void }) {
  const [r, setR] = useState<Rascunho>(() => deScript(script))
  const [sujo, setSujo] = useState(false)
  const [msgOk, setMsgOk] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [tp, setTp] = useState<ModoTp | null>(null)
  const [copiado, setCopiado] = useState<string | null>(null)

  const mexe = (f: (d: Rascunho) => Rascunho): void => {
    setR((d) => f(d))
    setSujo(true)
    setMsgOk(null)
  }

  const guardar = async (): Promise<Script | null> => {
    try {
      setErro(null)
      const { id, ...resto } = r
      const s = await window.api.scripts.save({ id, ...resto })
      setSujo(false)
      setMsgOk('Guardado')
      onMudou(s)
      return s
    } catch (x) {
      setErro(msg(x))
      return null
    }
  }

  const videoScript = async (acao: 'link' | 'unlink'): Promise<void> => {
    try {
      setErro(null)
      const s = acao === 'link' ? await window.api.scripts.linkVideo(script.id) : await window.api.scripts.unlinkVideo(script.id)
      if (s) onMudou(s)
    } catch (x) {
      setErro(msg(x))
    }
  }

  const videoVariante = async (codigo: string, acao: 'link' | 'unlink'): Promise<void> => {
    try {
      setErro(null)
      if (sujo && !(await guardar())) return
      const s = acao === 'link' ? await window.api.scripts.linkVariantVideo(script.id, codigo) : await window.api.scripts.unlinkVariantVideo(script.id, codigo)
      if (s) {
        setR(deScript(s))
        setSujo(false)
        onMudou(s)
      }
    } catch (x) {
      setErro(msg(x))
    }
  }

  const abrirTp = async (modo: ModoTp): Promise<void> => {
    if (sujo && !(await guardar())) return
    setTp(modo)
  }

  const setBloco = (ci: number, n: number, k: keyof BlocoScript, v: string): void =>
    mexe((d) => ({ ...d, corpos: d.corpos.map((c, j) => (j === ci ? { ...c, blocos: c.blocos.map((b, m) => (m === n ? { ...b, [k]: v } : b)) } : c)) }))
  const setCorpo = (ci: number, f: (c: CorpoScript) => CorpoScript): void =>
    mexe((d) => ({ ...d, corpos: d.corpos.map((c, j) => (j === ci ? f(c) : c)) }))
  const setVariante = (codigo: string, f: (v: VarianteScript) => VarianteScript): void =>
    mexe((d) => ({ ...d, variantes: d.variantes.map((v) => (v.codigo === codigo ? f(v) : v)) }))
  const marcarPeca = (p: Peca, valor: boolean): void =>
    mexe((d) =>
      p.tipo === 'gancho'
        ? { ...d, ganchos: d.ganchos.map((x) => (x.id === p.id ? { ...x, gravado: valor } : x)) }
        : p.tipo === 'corpo'
          ? { ...d, corpos: d.corpos.map((x) => (x.id === p.id ? { ...x, gravado: valor } : x)) }
          : { ...d, ctas: d.ctas.map((x) => (x.id === p.id ? { ...x, gravado: valor } : x)) },
    )

  const nTeste = emTeste(r).length
  const pecas = pecasEmTeste(r)
  const porGravar = pecasPorGravar(r)
  const emFalta = gerarEmFalta(r)
  const descPeca = (p: Peca): string => {
    if (p.tipo === 'gancho') return resumo(r.ganchos.find((x) => x.id === p.id)?.texto ?? '')
    if (p.tipo === 'corpo') return r.corpos.find((x) => x.id === p.id)?.nome ?? ''
    return resumo(r.ctas.find((x) => x.id === p.id)?.texto ?? '')
  }
  const tipoPeca = (p: Peca): string => (p.tipo === 'gancho' ? 'Gancho' : p.tipo === 'corpo' ? 'Corpo' : 'CTA')

  return (
    <>
      <div className="card-h" style={{ marginBottom: 0 }}>
        <button type="button" className="btn" onClick={onVoltar}>Voltar aos guiões</button>
        <span style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {msgOk && <span className="pill ok">{msgOk}</span>}
          {sujo && <span className="pill warn">Alterações por guardar</span>}
          <button type="button" className="btn" disabled={!sujo} onClick={() => void guardar()}>Guardar</button>
          <button type="button" className="btn" disabled={porGravar.length === 0} onClick={() => void abrirTp('checklist')}>
            Record checklist
          </button>
          <button
            type="button"
            className="btn pri"
            disabled={r.ganchos.length === 0 && r.corpos.length === 0 && r.ctas.length === 0}
            onClick={() => void abrirTp('variante')}
          >
            Present
          </button>
        </span>
      </div>
      {erro && <p className="err" role="alert">{erro}</p>}

      <div className="card">
        <div className="fgrid">
          <label className="fld" style={{ gridColumn: '1 / -1' }}>
            <span className="lbl">Título</span>
            <input className="inp" value={r.titulo} onChange={(e) => mexe((d) => ({ ...d, titulo: e.target.value }))} />
          </label>
          <label className="fld">
            <span className="lbl">Estado</span>
            <select className="inp" value={r.estado} onChange={(e) => mexe((d) => ({ ...d, estado: e.target.value as EstadoScript }))}>
              {ESTADOS.map((e) => <option key={e.v} value={e.v}>{e.nome}</option>)}
            </select>
          </label>
          <div className="fgrid2">
            <label className="fld">
              <span className="lbl">Formato</span>
              <input className="inp" value={r.formato} onChange={(e) => mexe((d) => ({ ...d, formato: e.target.value }))} />
            </label>
            <label className="fld">
              <span className="lbl">Prefixo do código</span>
              <input
                className="inp mono"
                maxLength={8}
                placeholder="VET"
                value={r.prefixo}
                onChange={(e) => mexe((d) => ({ ...d, prefixo: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }))}
              />
            </label>
          </div>
        </div>
        <p className="hint">
          {r.formato === 'video-split' ? 'video-split: o fundador fala na metade de baixo, motion graphics na metade de cima. ' : ''}
          O prefixo abre o código de cada variante, que é também o nome do anúncio na Meta{r.prefixo ? `, por exemplo ${r.prefixo}_G1_B1_C1` : ''}.
        </p>
      </div>

      <div className="card">
        <div className="card-h">
          <h3>Gravação em bruto</h3>
          <span style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn sm" onClick={() => void videoScript('link')}>{script.videoPath ? 'Trocar ficheiro' : 'Ligar ficheiro'}</button>
            {script.videoPath && <button type="button" className="btn sm" onClick={() => void videoScript('unlink')}>Desligar</button>}
          </span>
        </div>
        {script.videoPath ? (
          <div className="vidrow">
            <video className="vidprev" controls preload="metadata" src={`adscale-video://script/${script.id}?v=${encodeURIComponent(script.updatedAt)}`} />
            <div>
              <div style={{ fontWeight: 500 }}>{nomeFicheiro(script.videoPath)}</div>
              <div className="mono hint" style={{ overflowWrap: 'anywhere' }}>{script.videoPath}</div>
            </div>
          </div>
        ) : (
          <p className="hint" style={{ margin: 0 }}>Opcional. Cada variante montada tem o seu vídeo no painel Variantes, mais abaixo.</p>
        )}
      </div>

      <div className="card">
        <div className="card-h">
          <h3>Ganchos</h3>
          <button type="button" className="btn sm" onClick={() => mexe((d) => ({ ...d, ganchos: [...d.ganchos, { id: proximoId('G', d.ganchos.map((g) => g.id)), texto: '' }] }))}>Juntar gancho</button>
        </div>
        <div className="stack">
          {r.ganchos.length === 0 && <p className="hint" style={{ margin: 0 }}>Ainda não há ganchos. O gancho é a primeira frase; cada um é gravado num ficheiro à parte.</p>}
          {r.ganchos.map((g, n) => (
            <div key={g.id} className="piece piece-cta">
              <span className="pill mute" title={g.angulo ?? ''}>{g.id}</span>
              <textarea className="inp" rows={2} value={g.texto} aria-label={`Hook ${g.id}`}
                onChange={(e) => mexe((d) => ({ ...d, ganchos: d.ganchos.map((x, j) => (j === n ? { ...x, texto: e.target.value } : x)) }))} />
              <textarea className="inp" rows={2} value={g.motion ?? ''} aria-label={`Motion do gancho ${g.id}`} placeholder="Motion por cima"
                onChange={(e) => mexe((d) => ({ ...d, ganchos: d.ganchos.map((x, j) => (j === n ? { ...x, motion: e.target.value } : x)) }))} />
              <Gravado valor={g.gravado} nome={`Hook ${g.id}`} onChange={(v) => marcarPeca({ tipo: 'gancho', id: g.id }, v)} />
              <button type="button" className="btn sm" onClick={() => mexe((d) => ({ ...d, ganchos: d.ganchos.filter((_, j) => j !== n) }))} aria-label={`Tirar gancho ${g.id}`}>Tirar</button>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-h">
          <h3>Corpos</h3>
          <button type="button" className="btn sm" onClick={() => mexe((d) => ({ ...d, corpos: [...d.corpos, { id: proximoId('B', d.corpos.map((c) => c.id)), nome: 'Novo corpo', blocos: [] }] }))}>Juntar corpo</button>
        </div>
        <div className="stack">
          {r.corpos.length === 0 && <p className="hint" style={{ margin: 0 }}>Ainda não há corpos. O corpo é o meio do anúncio, entre o gancho e o CTA.</p>}
          {r.corpos.map((c, ci) => (
            <div key={c.id} className="subcard">
              <div className="piece piece-head">
                <span className="pill mute">{c.id}</span>
                <input className="inp" value={c.nome} aria-label={`Nome do corpo ${c.id}`} onChange={(e) => setCorpo(ci, (x) => ({ ...x, nome: e.target.value }))} />
                <Gravado valor={c.gravado} nome={`Body ${c.id}`} onChange={(v) => marcarPeca({ tipo: 'corpo', id: c.id }, v)} />
                <button type="button" className="btn sm" onClick={() => setCorpo(ci, (x) => ({ ...x, blocos: [...x.blocos, { tempo: '', fala: '', motion: '' }] }))}>Juntar bloco</button>
                <button type="button" className="btn sm" onClick={() => mexe((d) => ({ ...d, corpos: d.corpos.filter((_, j) => j !== ci) }))} aria-label={`Tirar corpo ${c.id}`}>Tirar</button>
              </div>
              <div className="tbl" style={{ boxShadow: 'none' }}>
                <table className="edt">
                  <thead>
                    <tr><th style={{ width: 90 }}>Tempo</th><th>Fala</th><th>Motion por cima</th><th style={{ width: 70 }} /></tr>
                  </thead>
                  <tbody>
                    {c.blocos.map((b, n) => (
                      <tr key={n}>
                        <td><input className="inp" value={b.tempo} aria-label={`Time, ${c.id} block ${n + 1}`} onChange={(e) => setBloco(ci, n, 'tempo', e.target.value)} /></td>
                        <td><textarea className="inp" rows={3} value={b.fala} aria-label={`Line, ${c.id} block ${n + 1}`} onChange={(e) => setBloco(ci, n, 'fala', e.target.value)} /></td>
                        <td><textarea className="inp" rows={3} value={b.motion} aria-label={`Motion, ${c.id} block ${n + 1}`} onChange={(e) => setBloco(ci, n, 'motion', e.target.value)} /></td>
                        <td><button type="button" className="btn sm" onClick={() => setCorpo(ci, (x) => ({ ...x, blocos: x.blocos.filter((_, m) => m !== n) }))} aria-label={`Tirar bloco ${n + 1} de ${c.id}`}>Tirar</button></td>
                      </tr>
                    ))}
                    {c.blocos.length === 0 && <tr><td colSpan={4} className="hint">Ainda não há blocos.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-h">
          <h3>CTAs</h3>
          <button type="button" className="btn sm" onClick={() => mexe((d) => ({ ...d, ctas: [...d.ctas, { id: proximoId('C', d.ctas.map((c) => c.id)), texto: '', motion: '' }] }))}>Juntar CTA</button>
        </div>
        <div className="stack">
          {r.ctas.length === 0 && <p className="hint" style={{ margin: 0 }}>Ainda não há CTAs. O CTA é a última frase, a que pede o clique.</p>}
          {r.ctas.map((c, n) => (
            <div key={c.id} className="piece piece-cta">
              <span className="pill mute">{c.id}</span>
              <textarea className="inp" rows={2} value={c.texto} aria-label={`CTA ${c.id} line`}
                onChange={(e) => mexe((d) => ({ ...d, ctas: d.ctas.map((x, j) => (j === n ? { ...x, texto: e.target.value } : x)) }))} />
              <textarea className="inp" rows={2} value={c.motion} aria-label={`Motion do CTA ${c.id}`} placeholder="Motion por cima"
                onChange={(e) => mexe((d) => ({ ...d, ctas: d.ctas.map((x, j) => (j === n ? { ...x, motion: e.target.value } : x)) }))} />
              <Gravado valor={c.gravado} nome={`CTA ${c.id}`} onChange={(v) => marcarPeca({ tipo: 'cta', id: c.id }, v)} />
              <button type="button" className="btn sm" onClick={() => mexe((d) => ({ ...d, ctas: d.ctas.filter((_, j) => j !== n) }))} aria-label={`Tirar CTA ${c.id}`}>Tirar</button>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-h">
          <h3>Variantes</h3>
          <span style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className={`pill ${nTeste > LIMITE_TESTE ? 'stop' : nTeste > 0 ? 'ok' : 'mute'}`} aria-live="polite">Em teste agora: {nTeste}</span>
            <button type="button" className="btn sm" disabled={emFalta.length === 0} onClick={() => mexe((d) => ({ ...d, variantes: [...d.variantes, ...gerarEmFalta(d)] }))}>
              {emFalta.length === 0 ? 'Gerar' : `Gerar ${emFalta.length} em falta`}
            </button>
          </span>
        </div>
        <p className="hint" style={{ marginTop: 0 }}>
          {r.ganchos.length} hook{r.ganchos.length === 1 ? '' : 's'} × {r.corpos.length} bod{r.corpos.length === 1 ? 'y' : 'ies'} × {r.ctas.length} CTA{r.ctas.length === 1 ? '' : 's'} = <b className="num">{totalPossivel(r)}</b> possible
          {' · '}
          <span className="num">{r.variantes.length}</span> created
        </p>
        {nTeste > LIMITE_TESTE && <p className="err" role="status" style={{ margin: '0 0 10px' }}>Small budget: test ≤{LIMITE_TESTE} at once.</p>}
        {!r.prefixo && r.variantes.length === 0 && <p className="hint">Põe primeiro um prefixo de código, lá em cima, para os códigos ficarem tipo VET_G1_B1_C1.</p>}
        {r.variantes.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>Ainda não há variantes. Gerar cria, como ideia, cada combinação de gancho, corpo e CTA que falte.</p>
        ) : (
          <div className="tbl" style={{ boxShadow: 'none' }}>
            <table className="edt">
              <thead>
                <tr><th style={{ width: 56 }}>Teste</th><th>Código</th><th>Estado</th><th>Vídeo</th></tr>
              </thead>
              <tbody>
                {r.variantes.map((v) => {
                  const ok = varianteValida(r, v)
                  return (
                    <tr key={v.codigo}>
                      <td>
                        <input type="checkbox" className="tog" checked={v.testar} aria-label={`Test ${v.codigo}`} onChange={(e) => setVariante(v.codigo, (x) => ({ ...x, testar: e.target.checked }))} />
                      </td>
                      <td>
                        <div className="codecell">
                          <span className="mono">{v.codigo}</span>
                          <button
                            type="button"
                            className="btn sm"
                            onClick={() => {
                              void copiar(v.codigo).then(() => {
                                setCopiado(v.codigo)
                                setTimeout(() => setCopiado((c) => (c === v.codigo ? null : c)), 1500)
                              })
                            }}
                          >
                            {copiado === v.codigo ? 'Copiado' : 'Copiar código'}
                          </button>
                          {!ok && <span className="pill stop" title="Um gancho, corpo ou CTA desta variante foi tirado">Falta uma peça</span>}
                        </div>
                      </td>
                      <td>
                        <select className="inp" value={v.estado} aria-label={`Estado de ${v.codigo}`} onChange={(e) => setVariante(v.codigo, (x) => ({ ...x, estado: e.target.value as EstadoVariante }))}>
                          {ESTADOS_VARIANTE.map((e) => <option key={e} value={e}>{NOME_VARIANTE[e]}</option>)}
                        </select>
                      </td>
                      <td>
                        {v.videoPath ? (
                          <span className="vfile">
                            <span title={v.videoPath}>{nomeFicheiro(v.videoPath)}</span>
                            <button type="button" className="btn sm" onClick={() => void videoVariante(v.codigo, 'unlink')}>Desligar</button>
                          </span>
                        ) : (
                          <button type="button" className="btn sm" onClick={() => void videoVariante(v.codigo, 'link')}>Ligar vídeo</button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-h">
          <h3>Lista para gravar</h3>
          <span className="lbl num">{pecas.length - porGravar.length} of {pecas.length} recorded</span>
        </div>
        {pecas.length === 0 ? (
          <p className="hint" style={{ margin: 0 }}>Liga Teste em pelo menos uma variante para veres as peças a gravar. Gravas peças, não variantes inteiras.</p>
        ) : (
          <div className="stack">
            {pecas.map((p) => (
              <label key={`${p.tipo}${p.id}`} className="chkrow">
                <input type="checkbox" checked={pecaGravada(r, p)} onChange={(e) => marcarPeca(p, e.target.checked)} />
                <span className="pill mute">{p.id}</span>
                <span className="chkdesc"><span className="lbl">{tipoPeca(p)}</span> {descPeca(p)}</span>
              </label>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-h"><h3>Notas</h3></div>
        <textarea className="inp" rows={5} value={r.notas} aria-label="Notas" onChange={(e) => mexe((d) => ({ ...d, notas: e.target.value }))} />
      </div>

      {tp && <Teleprompter script={r} modo={tp} onSair={() => setTp(null)} />}
    </>
  )
}
