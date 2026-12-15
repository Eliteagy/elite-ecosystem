import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, ExternalLink, LogIn, PhoneCall, RefreshCw, Search, Sparkles, VideoOff } from 'lucide-react'
import type { EstadoReunioes, ResultadoPesquisa, Reuniao, ReuniaoCompleta } from '../../shared/reunioes'
import './reunioes.css'

/** Agência → Reuniões (mock design/mock-reunioes.png): lista, gravação + resumo, transcrição. */

const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const dd = (n: number): string => String(n).padStart(2, '0')
const hora = (iso: string): string => {
  const d = new Date(iso)
  return `${dd(d.getHours())}:${dd(d.getMinutes())}`
}
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const diaDe = (iso: string): string => {
  const d = new Date(iso)
  const h = new Date()
  const ini = (x: Date): number => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const dif = Math.round((ini(h) - ini(d)) / 86_400_000)
  if (dif === 0) return 'Hoje'
  if (dif === 1) return 'Ontem'
  return `${DIAS[d.getDay()]}, ${d.getDate()} ${MESES[d.getMonth()]}${d.getFullYear() !== h.getFullYear() ? ` ${d.getFullYear()}` : ''}`
}
const tempo = (s: number | null): string => {
  if (s === null) return ''
  const h = Math.floor(s / 3600)
  return h ? `${h}:${dd(Math.floor((s % 3600) / 60))}:${dd(s % 60)}` : `${dd(Math.floor(s / 60))}:${dd(s % 60)}`
}
const nomeDe = (r: Reuniao): string => r.contacto?.nome ?? r.convidado ?? (r.titulo === 'Reunião' ? (r.meet ?? 'Sem contacto') : r.titulo)

/** Realça o termo procurado sem HTML (só texto e <mark>). */
function Realce({ texto, termo }: { texto: string; termo: string }) {
  if (termo.length < 2) return <>{texto}</>
  const partes = texto.split(new RegExp(`(${termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'))
  return <>{partes.map((p, i) => (i % 2 ? <mark key={i}>{p}</mark> : p))}</>
}

export function Reunioes({ onIrChamadas }: { onIrChamadas: () => void }) {
  const [estado, setEstado] = useState<EstadoReunioes | null>(null)
  const [lista, setLista] = useState<Reuniao[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [aberta, setAberta] = useState<ReuniaoCompleta | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [progresso, setProgresso] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [resultados, setResultados] = useState<ResultadoPesquisa[] | null>(null)
  const [termo, setTermo] = useState('')
  const [agora, setAgora] = useState(-1)
  const [aResumir, setAResumir] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const video = useRef<HTMLVideoElement>(null)
  const linhas = useRef<Array<HTMLDivElement | null>>([])
  const pedidos = useRef(new Set<number>())

  const carregar = useCallback(async () => {
    const [e, l] = await Promise.all([window.api.reunioes.estado(), window.api.reunioes.listar()])
    setEstado(e)
    setLista(l)
    setSel((s) => s ?? l[0]?.id ?? null)
  }, [])

  useEffect(() => {
    carregar().catch((x) => setErro(msg(x)))
    return window.api.reunioes.aoEvento((e) => {
      if (e.tipo === 'progresso') setProgresso(`A ler transcrições ${e.feitas} de ${e.total}…`)
      else {
        setProgresso(null)
        if (e.erro) setErro(e.erro)
        void carregar()
      }
    })
  }, [carregar])

  // abrir a reunião escolhida; sem resumo mas com texto, o Gemini faz um (uma vez por reunião)
  useEffect(() => {
    if (sel === null) return setAberta(null)
    let vivo = true
    setAgora(-1)
    window.api.reunioes
      .abrir(sel)
      .then(async (r) => {
        if (!vivo) return
        setAberta(r)
        if (!r.analise && !r.erroAnalise && (r.temTranscricao || r.notas) && !pedidos.current.has(r.id)) {
          pedidos.current.add(r.id)
          setAResumir(true)
          try {
            const n = await window.api.reunioes.resumir(r.id)
            if (vivo) setAberta((a) => (a && a.id === n.id ? { ...a, ...n } : a))
            setLista((l) => l.map((x) => (x.id === n.id ? n : x)))
          } finally {
            if (vivo) setAResumir(false)
          }
        }
      })
      .catch((x) => vivo && setErro(msg(x)))
    return () => {
      vivo = false
    }
  }, [sel])

  // pesquisa em todas as reuniões
  useEffect(() => {
    const t = busca.trim()
    if (t.length < 2) return setResultados(null)
    const h = setTimeout(() => {
      window.api.reunioes.procurar(t).then(setResultados).catch((x) => setErro(msg(x)))
    }, 300)
    return () => clearTimeout(h)
  }, [busca])

  const atualizar = (): void => {
    setErro(null)
    setProgresso('A procurar no Drive…')
    window.api.reunioes.atualizar().catch((x) => {
      setProgresso(null)
      setErro(msg(x))
    })
  }

  const grupos = useMemo(() => {
    const m = new Map<string, Reuniao[]>()
    for (const r of lista) {
      const k = diaDe(r.inicio)
      m.set(k, [...(m.get(k) ?? []), r])
    }
    return [...m.entries()]
  }, [lista])

  const cores = useMemo(() => {
    const m = new Map<string, number>()
    for (const f of aberta?.falas ?? []) if (!m.has(f.quem)) m.set(f.quem, m.size % 4)
    return m
  }, [aberta])

  const encontradas = useMemo(() => (termo.length < 2 ? 0 : (aberta?.falas ?? []).filter((f) => f.texto.toLowerCase().includes(termo.toLowerCase())).length), [aberta, termo])

  const aoTempo = (): void => {
    const v = video.current
    const fs = aberta?.falas
    if (!v || !fs?.length) return
    let i = -1
    for (let k = 0; k < fs.length; k++) {
      const t = fs[k]!.t
      if (t !== null && t <= v.currentTime + 0.5) i = k
      else if (t !== null) break
    }
    if (i !== agora) {
      setAgora(i)
      if (!v.paused) linhas.current[i]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }

  const saltar = (t: number | null): void => {
    const v = video.current
    if (!v || t === null) return
    v.currentTime = t
    void v.play().catch(() => {})
  }

  const copiar = (): void => {
    if (!aberta) return
    const txt = aberta.falas.length ? aberta.falas.map((f) => `${f.t !== null ? `[${tempo(f.t)}] ` : ''}${f.quem}: ${f.texto}`).join('\n') : (aberta.notas ?? '')
    void navigator.clipboard.writeText(txt).then(() => {
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1500)
    })
  }

  const a = aberta?.analise ?? null
  const pontos = a ? [...a.objecoes.map((x) => `Objeção: ${x}`), ...a.sinais.map((x) => `Sinal: ${x}`)].slice(0, 6) : []

  if (estado && !estado.ligada && estado.total === 0) {
    return (
      <div className="reu-vazio">
        <h1>Reuniões</h1>
        <p className="muted">Todas as tuas chamadas do Meet num só sítio: gravação, transcrição e resumo, lidas do teu Google Drive.</p>
        <p className="muted">Usa o mesmo login Google das Chamadas.</p>
        <button className="btn primary" onClick={onIrChamadas}>
          <LogIn size={14} /> Ligar Google em Chamadas
        </button>
      </div>
    )
  }

  return (
    <div className="reu">
      <div className="reu-top">
        <div className="reu-tit">
          Agência → <b>Reuniões</b>
        </div>
        {estado?.conta && (
          <span className="reu-pill ok">
            <span className="reu-dot" />
            Google · {estado.conta.replace(/^(.).*(@.*)$/, '$1•••$2')}
          </span>
        )}
        {estado && (
          <span className="reu-pill">
            {estado.total} reuniões · {estado.comVideo} com vídeo
          </span>
        )}
        {progresso && <span className="reu-pill">{progresso}</span>}
        <div className="reu-f" />
        <label className="reu-busca">
          <Search size={13} />
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Procurar em todas as transcrições…" maxLength={100} />
        </label>
        <button className="btn" onClick={atualizar} disabled={!!progresso}>
          <RefreshCw size={13} /> Atualizar
        </button>
      </div>
      {erro && (
        <div className="reu-erro" onClick={() => setErro(null)}>
          {erro}
        </div>
      )}

      <div className="reu-grid">
        <div className="reu-card reu-lst">
          <h3>
            {resultados ? 'Resultados' : 'Reuniões'} <span>{resultados ? `${resultados.length} encontradas` : 'mais recentes'}</span>
          </h3>
          <div className="reu-itens">
            {resultados
              ? resultados.map((r) => (
                  <button key={r.id} className={`reu-re${sel === r.id ? ' on' : ''}`} onClick={() => (setSel(r.id), setTermo(busca.trim()))}>
                    <b>{r.titulo}</b>
                    <time>{diaDe(r.inicio)}</time>
                    <small className="reu-exc">
                      <Realce texto={r.excerto} termo={busca.trim()} />
                    </small>
                  </button>
                ))
              : grupos.map(([dia, rs]) => (
                  <div key={dia}>
                    <div className="reu-dia">{dia}</div>
                    {rs.map((r) => (
                      <button key={r.id} className={`reu-re${sel === r.id ? ' on' : ''}`} onClick={() => setSel(r.id)}>
                        <b>{nomeDe(r)}</b>
                        <time>{hora(r.inicio)}</time>
                        <small>
                          {r.titulo}
                          {r.duracaoMin ? ` · ${r.duracaoMin} min` : ''}
                        </small>
                        <span className="reu-ic">
                          <i className={r.temVideo ? '' : 'no'}>vídeo</i>
                          <i className={r.temTranscricao ? '' : 'no'}>texto</i>
                          <i className={r.temNotas ? '' : 'no'}>notas</i>
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
            {!lista.length && !resultados && <p className="muted reu-nada">{progresso ? 'A procurar…' : 'Ainda não há reuniões. Carrega em Atualizar.'}</p>}
          </div>
        </div>

        <div className="reu-meio">
          {aberta ? (
            <>
              <div className="reu-card">
                {aberta.temVideo ? (
                  <video key={aberta.id} ref={video} className="reu-video" src={`elite-reuniao://video/${aberta.id}`} controls preload="metadata" onTimeUpdate={aoTempo} />
                ) : (
                  <div className="reu-video reu-semvideo">
                    <VideoOff size={22} />
                    <span>Sem gravação. Só há vídeo quando alguém carrega em "Gravar" no Meet.</span>
                  </div>
                )}
                <div className="reu-nome">{aberta.contacto?.nome ?? aberta.convidado ? `${aberta.titulo} · ${aberta.contacto?.nome ?? aberta.convidado}` : aberta.titulo}</div>
                <div className="reu-meta">
                  {aberta.contacto && <span className="reu-tag ouro">{aberta.contacto.tipo === 'cliente' ? 'Cliente' : 'Lead'} · CRM</span>}
                  <span className="muted">
                    {diaDe(aberta.inicio)} {hora(aberta.inicio)}
                    {aberta.duracaoMin ? ` · ${aberta.duracaoMin} min` : ''}
                  </span>
                  <div className="reu-f" />
                  <button className="btn" onClick={() => window.api.reunioes.abrirDrive(aberta.id).catch((x) => setErro(msg(x)))}>
                    <ExternalLink size={13} /> Abrir no Drive
                  </button>
                  {aberta.chamadaId && (
                    <button className="btn" onClick={onIrChamadas}>
                      <PhoneCall size={13} /> Chamadas
                    </button>
                  )}
                </div>
              </div>
              {a ? (
                <div className="reu-res">
                  <div className="reu-card">
                    <h3>Resumo</h3>
                    <p>{a.resumo}</p>
                  </div>
                  <div className="reu-card">
                    <h3>Pontos-chave</h3>
                    {pontos.length ? (
                      <ul className="reu-k">
                        {pontos.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">Sem objeções nem sinais.</p>
                    )}
                  </div>
                  <div className="reu-card">
                    <h3>Nota</h3>
                    <div className="reu-nota">
                      {a.nota}
                      <span>/10</span>
                    </div>
                    {a.proximoPasso && <p className="muted">Próximo passo: {a.proximoPasso}</p>}
                  </div>
                </div>
              ) : (
                <div className="reu-card reu-sem">
                  {aResumir ? (
                    <span className="muted">
                      <Sparkles size={13} /> A fazer o resumo com o Gemini…
                    </span>
                  ) : aberta.erroAnalise ? (
                    <>
                      <span className="muted">{aberta.erroAnalise}</span>
                      <button
                        className="btn"
                        onClick={() => {
                          setAResumir(true)
                          window.api.reunioes
                            .resumir(aberta.id)
                            .then((n) => setAberta((x) => (x ? { ...x, ...n } : x)))
                            .catch((x) => setErro(msg(x)))
                            .finally(() => setAResumir(false))
                        }}
                      >
                        Tentar de novo
                      </button>
                    </>
                  ) : (
                    <span className="muted">Sem transcrição nem notas: não há nada para resumir.</span>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="reu-card reu-sem">
              <span className="muted">Escolhe uma reunião.</span>
            </div>
          )}
        </div>

        <div className="reu-card reu-tr">
          <h3>
            Transcrição
            {aberta && (aberta.falas.length > 0 || aberta.notas) && (
              <button className="reu-link" onClick={copiar}>
                <Copy size={12} /> {copiado ? 'Copiado' : 'Copiar tudo'}
              </button>
            )}
          </h3>
          {aberta && aberta.falas.length > 0 && (
            <label className="reu-trb">
              <Search size={12} />
              <input value={termo} onChange={(e) => setTermo(e.target.value)} placeholder="Procurar nesta reunião…" maxLength={100} />
              {termo.length >= 2 && <span>{encontradas}</span>}
            </label>
          )}
          <div className="reu-falas">
            {aberta?.falas.map((f, i) => (
              <div
                key={i}
                ref={(el) => {
                  linhas.current[i] = el
                }}
                className={`reu-fala${i === agora ? ' agora' : ''}${aberta.temVideo && f.t !== null ? ' clica' : ''}`}
                onClick={() => aberta.temVideo && saltar(f.t)}
              >
                <time>{tempo(f.t)}</time>
                <div>
                  <b className={`c${cores.get(f.quem) ?? 0}`}>{f.quem}</b>
                  <p>
                    <Realce texto={f.texto} termo={termo} />
                  </p>
                </div>
              </div>
            ))}
            {aberta && !aberta.falas.length && aberta.notas && (
              <>
                <p className="muted reu-aviso">Sem transcrição desta reunião. Estas são as Notas do Gemini:</p>
                <pre className="reu-notas">{aberta.notas}</pre>
              </>
            )}
            {aberta && !aberta.falas.length && !aberta.notas && <p className="muted reu-aviso">Sem transcrição. Só há quando alguém carrega em "Transcrever" no Meet.</p>}
          </div>
        </div>
      </div>
    </div>
  )
}
