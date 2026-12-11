import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, Pause, Play, RefreshCw, RotateCcw, Sparkles } from 'lucide-react'
import {
  CATEGORIAS_ESTUDO,
  NOME_ALVO,
  NOME_CATEGORIA,
  type CategoriaEstudo,
  type DetalheEstudo,
  type EstadoEstudo,
  type ExemploEstudo,
  type LicaoEstudo,
  type PadraoEstudo,
  type RegraEstudo,
  type VideoEstudo,
} from '../../shared/estudo'
import { msgErro } from './ConteudoUI'
import './estudo.css'

/**
 * Engenharia reversa → Estudo: o que os vídeos guardados têm em comum. O Gemini vê cada vídeo em segundo plano,
 * o Claude junta as fichas em padrões, lições e regras. Tudo aponta para vídeos reais (clicar abre a ficha).
 */

type Sep = 'padroes' | 'licoes' | 'regras' | 'videos'
const seg = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const eta = (s: number | null): string => (s === null ? '' : s < 90 ? '≈ 1 min' : s < 3600 ? `≈ ${Math.round(s / 60)} min` : `≈ ${(s / 3600).toFixed(1)} h`)

function Miniatura({ e, onAbrir }: { e: ExemploEstudo; onAbrir: (id: number) => void }) {
  return (
    <button type="button" className="est-th" title={e.nome} onClick={() => onAbrir(e.analiseId)} style={e.img ? { backgroundImage: `url("${e.img}")` } : undefined}>
      <b>{seg(e.segundo)}</b>
    </button>
  )
}

export function Estudo() {
  const [estado, setEstado] = useState<EstadoEstudo | null>(null)
  const [sep, setSep] = useState<Sep>('padroes')
  const [cat, setCat] = useState<CategoriaEstudo | 'todas'>('todas')
  const [padroes, setPadroes] = useState<PadraoEstudo[] | null>(null)
  const [licoes, setLicoes] = useState<LicaoEstudo[] | null>(null)
  const [regras, setRegras] = useState<RegraEstudo[] | null>(null)
  const [videos, setVideos] = useState<VideoEstudo[] | null>(null)
  const [aberto, setAberto] = useState<DetalheEstudo | null>(null)
  const [quiz, setQuiz] = useState<{ i: number; ver: boolean } | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    try {
      const [e, p, l, r, v] = await Promise.all([window.api.estudo.estado(), window.api.estudo.padroes(), window.api.estudo.licoes(), window.api.estudo.regras(), window.api.estudo.videos()])
      setEstado(e)
      setPadroes(p)
      setLicoes(l)
      setRegras(r)
      setVideos(v)
    } catch (x) {
      setErro(msgErro(x))
    }
  }, [])

  useEffect(() => {
    void carregar()
    let ultSintese: string | null = null
    let ultEstudados = -1
    return window.api.estudo.aoEvento((ev) => {
      setEstado(ev.estado)
      // recarrega as listas quando acaba uma síntese ou um vídeo (não a cada evento)
      if (ev.estado.ultimaSintese !== ultSintese || ev.estado.estudados !== ultEstudados) {
        const primeiro = ultEstudados === -1
        ultSintese = ev.estado.ultimaSintese
        ultEstudados = ev.estado.estudados
        if (!primeiro) void carregar()
      }
    })
  }, [carregar])

  const abrir = async (id: number): Promise<void> => {
    try {
      const d = await window.api.estudo.detalhe(id)
      if (d) setAberto(d)
      else setErro('Este vídeo ainda não foi estudado.')
    } catch (x) {
      setErro(msgErro(x))
    }
  }

  const lista = useMemo(() => (padroes ?? []).filter((p) => cat === 'todas' || p.categoria === cat), [padroes, cat])
  const porAprender = useMemo(() => (licoes ?? []).filter((l) => !l.aprendida), [licoes])

  if (aberto) return <Ficha d={aberto} onVoltar={() => setAberto(null)} onReestudar={async () => { setEstado(await window.api.estudo.reestudar(aberto.analiseId)); setAberto(null); void carregar() }} />

  const pct = estado && estado.total ? Math.round((estado.estudados / estado.total) * 100) : 0
  const contagem: Record<Sep, number> = { padroes: padroes?.length ?? 0, licoes: licoes?.length ?? 0, regras: regras?.length ?? 0, videos: videos?.length ?? 0 }

  return (
    <div className="pad wide estudo">
      <header className="tend-h">
        <div>
          <h1>Estudo</h1>
          <p className="mut">O que os vídeos que guardaste têm em comum. O Gemini vê cada vídeo, o Claude junta os padrões, as lições e as regras.</p>
        </div>
      </header>

      {estado && (
        <div className="est-prog card">
          <span>Estudados <b>{estado.estudados}</b> / {estado.total}{estado.erros ? <span className="mut"> · {estado.erros} com erro</span> : null}</span>
          <div className="est-bar"><i style={{ width: `${pct}%` }} /></div>
          <span className="mut small est-agora">
            {estado.aSintetizar ? <><span className="spin" /> O Claude está a juntar os padrões…</>
              : estado.atual ? <><span className="spin" /> A estudar: {estado.atual.slice(0, 60)}</>
              : estado.pausado ? 'Em pausa'
              : estado.naFila ? `${eta(estado.etaSeg)} · em segundo plano`
              : estado.total ? 'Tudo estudado' : 'Sem vídeos analisados'}
          </span>
          <button type="button" className="btn sm" onClick={async () => setEstado(await window.api.estudo.pausar(!estado.pausado))}>
            {estado.pausado ? <><Play size={13} /> Retomar</> : <><Pause size={13} /> Pausar</>}
          </button>
          <button type="button" className="btn pri sm" disabled={estado.aSintetizar || estado.estudados < 3} title={estado.estudados < 3 ? 'Precisa de pelo menos 3 vídeos estudados' : 'O Claude junta já todas as fichas'} onClick={async () => setEstado(await window.api.estudo.sintetizar())}>
            <Sparkles size={13} /> Atualizar padrões
          </button>
        </div>
      )}
      {estado?.aviso && <p className="warn small" role="status">{estado.aviso}</p>}
      {erro && <p className="err" role="alert">{erro}</p>}

      <div className="est-barra">
        <div className="seg" role="tablist" aria-label="Secção">
          {(['padroes', 'licoes', 'regras', 'videos'] as Sep[]).map((s) => (
            <button key={s} type="button" role="tab" aria-selected={sep === s} className={sep === s ? 'on' : ''} onClick={() => setSep(s)}>
              {{ padroes: 'Padrões', licoes: 'Lições', regras: 'Regras para a IA', videos: 'Vídeos' }[s]} {contagem[s]}
            </button>
          ))}
        </div>
        {sep === 'padroes' && (
          <div className="est-chips">
            <button type="button" className={cat === 'todas' ? 'on' : ''} onClick={() => setCat('todas')}>Tudo</button>
            {CATEGORIAS_ESTUDO.map((c) => <button key={c} type="button" className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{NOME_CATEGORIA[c]}</button>)}
          </div>
        )}
        {sep === 'licoes' && !!porAprender.length && (
          <button type="button" className="btn sm" onClick={() => setQuiz({ i: 0, ver: false })}><Sparkles size={13} /> Testar-me</button>
        )}
      </div>

      {!estado && !erro && <p className="mut"><span className="spin" /> A carregar…</p>}

      {sep === 'padroes' && padroes && (
        !lista.length ? <p className="mut">{padroes.length ? 'Sem padrões nesta categoria.' : 'Ainda sem padrões. Aparecem quando houver pelo menos 3 vídeos estudados e o Claude os juntar.'}</p> : (
          <div className="est-grid">
            {lista.map((p) => (
              <article key={p.id} className="card est-pat">
                <div className="est-cat">{NOME_CATEGORIA[p.categoria]}<em>em {p.frequencia} de {estado?.estudados ?? '?'}</em></div>
                <h3>{p.titulo}</h3>
                <p>{p.como}</p>
                {!!p.exemplos.length && <div className="est-ths">{p.exemplos.map((e, i) => <Miniatura key={i} e={e} onAbrir={(id) => void abrir(id)} />)}</div>}
                <div className="est-freq"><i style={{ width: `${Math.min(100, Math.round((p.frequencia / Math.max(1, estado?.estudados ?? 1)) * 100))}%` }} /></div>
              </article>
            ))}
          </div>
        )
      )}

      {sep === 'licoes' && licoes && (
        quiz && porAprender.length ? (
          <Quiz licoes={porAprender} q={quiz} setQ={setQuiz} onAbrir={(id) => void abrir(id)} onAprendida={async (l) => { await window.api.estudo.marcarLicao(l.id, true); void carregar() }} />
        ) : !licoes.length ? <p className="mut">Ainda sem lições.</p> : (
          <>
            <p className="mut small">{licoes.length - porAprender.length} de {licoes.length} aprendidas</p>
            <div className="est-licoes">
              {licoes.map((l) => (
                <article key={l.id} className={`card est-licao ${l.aprendida ? 'feita' : ''}`}>
                  <div>
                    <h3>{l.titulo}</h3>
                    <p>{l.porque}</p>
                  </div>
                  {l.exemplo && <Miniatura e={l.exemplo} onAbrir={(id) => void abrir(id)} />}
                  <button type="button" className={`btn sm ${l.aprendida ? '' : 'pri'}`} onClick={async () => { await window.api.estudo.marcarLicao(l.id, !l.aprendida); void carregar() }}>
                    {l.aprendida ? <><RotateCcw size={13} /> Rever</> : <><Check size={13} /> Aprendi</>}
                  </button>
                </article>
              ))}
            </div>
          </>
        )
      )}

      {sep === 'regras' && regras && (
        !regras.length ? <p className="mut">Ainda sem regras.</p> : (
          <>
            <p className="mut small">As regras ligadas entram sozinhas nos prompts de Guiões, Storyboard e Ganchos.</p>
            <div className="est-regras">
              {regras.map((r) => (
                <label key={r.id} className="card est-regra">
                  <input type="checkbox" checked={r.ativa} onChange={async (e) => { await window.api.estudo.ativarRegra(r.id, e.target.checked); setRegras((x) => (x ?? []).map((y) => (y.id === r.id ? { ...y, ativa: !r.ativa } : y))) }} />
                  <span className="est-regra-t">{r.texto}</span>
                  <span className="est-alvo">{NOME_ALVO[r.alvo]}</span>
                  <span className="mut small">{r.suporte} vídeos</span>
                </label>
              ))}
            </div>
          </>
        )
      )}

      {sep === 'videos' && videos && (
        !videos.length ? <p className="mut">Sem vídeos analisados na Engenharia reversa.</p> : (
          <div className="est-videos">
            {videos.map((v) => (
              <button key={v.analiseId} type="button" className={`est-vid e-${v.estado}`} disabled={v.estado !== 'pronto'} title={v.erro ?? v.nome} onClick={() => void abrir(v.analiseId)}>
                <span className="est-vid-img" style={v.img ? { backgroundImage: `url("${v.img}")` } : undefined} />
                <span className="est-vid-n">{v.nome}</span>
                <span className="est-vid-e">{{ pronto: 'Estudado', fila: 'Na fila', 'a-estudar': 'A estudar…', erro: 'Erro' }[v.estado]}</span>
              </button>
            ))}
          </div>
        )
      )}
    </div>
  )
}

function Quiz({ licoes, q, setQ, onAbrir, onAprendida }: { licoes: LicaoEstudo[]; q: { i: number; ver: boolean }; setQ: (q: { i: number; ver: boolean } | null) => void; onAbrir: (id: number) => void; onAprendida: (l: LicaoEstudo) => Promise<void> }) {
  const l = licoes[q.i % licoes.length]
  if (!l) return null
  const prox = (): void => setQ({ i: (q.i + 1) % licoes.length, ver: false })
  return (
    <div className="card est-quiz">
      <p className="mut small">Lição {(q.i % licoes.length) + 1} de {licoes.length} por aprender</p>
      <h2>{l.titulo}</h2>
      <p className="mut">Porque é que isto funciona? Pensa na resposta antes de a ver.</p>
      {q.ver ? <p className="est-quiz-r">{l.porque}</p> : <button type="button" className="btn" onClick={() => setQ({ ...q, ver: true })}>Ver resposta</button>}
      {q.ver && l.exemplo && <div className="est-ths"><Miniatura e={l.exemplo} onAbrir={onAbrir} /></div>}
      <div className="est-quiz-acts">
        <button type="button" className="btn sm" onClick={() => setQ(null)}>Sair</button>
        {q.ver && <button type="button" className="btn sm" onClick={prox}>Ainda não sei</button>}
        {q.ver && <button type="button" className="btn pri sm" onClick={async () => { await onAprendida(l); prox() }}><Check size={13} /> Já sei</button>}
      </div>
    </div>
  )
}

function Ficha({ d, onVoltar, onReestudar }: { d: DetalheEstudo; onVoltar: () => void; onReestudar: () => Promise<void> }) {
  const f = d.ficha
  const linhas: Array<[string, string]> = [
    ['Gancho', `${f.gancho.texto}${f.gancho.tipo ? ` (${f.gancho.tipo}, até ${seg(f.gancho.ateSeg)})` : ''}`],
    ['Ritmo', f.cortesPorMinuto ? `${f.cortesPorMinuto} cortes por minuto` : 'não deu para estimar'],
    ['Legendas', f.legendas],
    ['Som e música', f.som],
    ['Visual e cor', f.visual],
    ['CTA', f.cta],
    ['Porque funciona', f.porqueFunciona],
  ]
  return (
    <div className="pad wide estudo est-ficha">
      <button type="button" className="btn sm" onClick={onVoltar}><ArrowLeft size={13} /> Estudo</button>
      <header className="tend-h">
        <div>
          <h1>{d.nome}</h1>
          {f.resumo && <p className="mut">{f.resumo}</p>}
        </div>
        <button type="button" className="btn sm" onClick={() => void onReestudar()}><RefreshCw size={13} /> Estudar outra vez</button>
      </header>
      <div className="est-ficha-g">
        <div>
          {d.video && <video src={d.video} controls preload="metadata" className="est-ficha-v" />}
          <dl className="est-dl">
            {linhas.filter(([, v]) => v).map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
          </dl>
        </div>
        <div>
          <h3 className="est-sub">Estrutura</h3>
          <ol className="est-blocos">
            {f.blocos.map((b, i) => <li key={i}><b>{seg(b.inicioSeg)}–{seg(b.fimSeg)} · {b.nome}</b><span>{b.descricao}</span></li>)}
          </ol>
          {!!f.licoes.length && (<>
            <h3 className="est-sub">Lições deste vídeo</h3>
            <ul className="est-blocos">{f.licoes.map((l, i) => <li key={i}><b>{seg(l.segundo)} · {l.titulo}</b><span>{l.porque}</span></li>)}</ul>
          </>)}
        </div>
      </div>
      <h3 className="est-sub">Frames</h3>
      <div className="est-frames">
        {d.frames.map((fr, i) => <div key={i} className="est-th" style={fr.img ? { backgroundImage: `url("${fr.img}")` } : undefined}><b>{seg(fr.segundo)}</b></div>)}
      </div>
    </div>
  )
}
