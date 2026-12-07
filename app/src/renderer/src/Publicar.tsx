import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, ExternalLink, Film, Link2, RotateCcw, Sparkles, Upload, X } from 'lucide-react'
import { INFO_REDES, REDES, REDIRECT_PUBLICAR, type EnvioRede, type EstadoRede, type InfoVideo, type OpcoesRede, type Publicacao, type Rede, type TextoRede } from '../../shared/publicar'
import './publicar.css'

/** Elite Ecosystem, Conteúdo → Publicar: arrasta um vídeo e publica em YouTube, TikTok, Instagram, Facebook e LinkedIn. */

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const ICONE: Record<Rede, string> = { youtube: '▶', tiktok: '♪', instagram: '◎', facebook: 'f', linkedin: 'in' }
const COR_ICONE: Record<Rede, string> = { youtube: '#ff0033', tiktok: '#111', instagram: 'linear-gradient(45deg,#f58529,#dd2a7b,#8134af)', facebook: '#1877f2', linkedin: '#0a66c2' }
const NOME_ESTADO: Record<EnvioRede['estado'], string> = { fila: 'Em fila', agendado: 'Agendado', a_enviar: 'A enviar', a_processar: 'A processar', publicado: 'Publicado', erro: 'Erro' }
const tamanho = (b: number): string => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`)
const dataCurta = (iso: string): string => new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`).toLocaleString('pt-PT', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function Icone({ r }: { r: Rede }) {
  return <span className="pub-ic" style={{ background: COR_ICONE[r] }} aria-hidden>{ICONE[r]}</span>
}

const OPCOES_INICIAIS: OpcoesRede = {
  youtube: { privacidade: 'public', paraCriancas: false, short: true },
  tiktok: { privacidade: 'PUBLIC_TO_EVERYONE', semComentarios: false, semDueto: false, semStitch: false },
  instagram: { tambemNoFeed: true },
  linkedin: { visibilidade: 'PUBLIC' },
}

export function Publicar({ onLigacoes }: { onLigacoes: () => void }) {
  const [redes, setRedes] = useState<EstadoRede[]>([])
  const [ativas, setAtivas] = useState<Set<Rede>>(new Set())
  const [video, setVideo] = useState<InfoVideo | null>(null)
  const [arrastar, setArrastar] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [texto, setTexto] = useState('')
  const [porRede, setPorRede] = useState<Partial<Record<Rede, TextoRede>>>({})
  const [separador, setSeparador] = useState<Rede>('youtube')
  const [opcoes, setOpcoes] = useState<OpcoesRede>(OPCOES_INICIAIS)
  const [agendar, setAgendar] = useState(false)
  const [quando, setQuando] = useState('')
  const [historico, setHistorico] = useState<Publicacao[]>([])
  const [atual, setAtual] = useState<number | null>(null)
  const [aFazer, setAFazer] = useState<'adaptar' | 'enviar' | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    const [r, h] = await Promise.all([window.api.publicar.redes(), window.api.publicar.historico()])
    setRedes(r)
    setHistorico(h)
    setAtivas((a) => (a.size ? a : new Set(r.filter((x) => x.ligada).map((x) => x.rede))))
  }, [])
  useEffect(() => {
    carregar().catch((e) => setErro(msg(e)))
    return window.api.publicar.aoEvento((e) => {
      if (e.tipo === 'fim') void window.api.publicar.historico().then(setHistorico)
      else setHistorico((h) => h.map((p) => (p.id === e.publicacaoId ? { ...p, envios: p.envios.map((x) => (x.rede === e.envio.rede ? e.envio : x)) } : p)))
    })
  }, [carregar])

  const estadoDe = (r: Rede): EstadoRede | undefined => redes.find((x) => x.rede === r)
  const ligadas = REDES.filter((r) => estadoDe(r)?.ligada)
  const escolhidas = REDES.filter((r) => ativas.has(r) && estadoDe(r)?.ligada)
  const envioAtual = useMemo(() => historico.find((p) => p.id === atual) ?? null, [historico, atual])

  const abrirVideo = async (f: () => Promise<InfoVideo | null>): Promise<void> => {
    setErro(null)
    try {
      const v = await f()
      if (v) {
        setVideo(v)
        setAtual(null)
      }
    } catch (e) {
      setErro(msg(e))
    }
  }
  const aoSoltar = (e: React.DragEvent): void => {
    e.preventDefault()
    setArrastar(false)
    const f = e.dataTransfer.files[0]
    if (f) void abrirVideo(() => window.api.publicar.video(window.api.publicar.caminhoDe(f)))
  }

  const textoDe = (r: Rede): TextoRede => porRede[r] ?? { titulo, texto }
  const editarRede = (r: Rede, campo: keyof TextoRede, v: string): void => setPorRede((p) => ({ ...p, [r]: { ...textoDe(r), [campo]: v } }))

  const adaptar = async (): Promise<void> => {
    setAFazer('adaptar')
    setErro(null)
    try {
      const alvo = escolhidas.length ? escolhidas : [...REDES]
      const r = await window.api.publicar.adaptar({ titulo, texto }, alvo)
      setPorRede((p) => ({ ...p, ...r }))
      setSeparador(alvo[0]!)
      setInfo('Textos adaptados a cada rede. Revê nos separadores antes de publicar.')
    } catch (e) {
      setErro(msg(e))
    } finally {
      setAFazer(null)
    }
  }

  const publicar = async (): Promise<void> => {
    if (!video || !escolhidas.length) return
    setAFazer('enviar')
    setErro(null)
    setInfo(null)
    try {
      const textos = Object.fromEntries(escolhidas.map((r) => [r, textoDe(r)])) as Partial<Record<Rede, TextoRede>>
      const p = await window.api.publicar.enviar({ caminho: video.caminho, redes: escolhidas, textos, opcoes, agendadoPara: agendar && quando ? new Date(quando).toISOString() : null })
      setHistorico((h) => [p, ...h.filter((x) => x.id !== p.id)])
      setAtual(p.id)
      if (agendar && quando) setInfo(`Agendado para ${dataCurta(new Date(quando).toISOString())}. Deixa a app aberta a essa hora (o YouTube agenda sozinho).`)
    } catch (e) {
      setErro(msg(e))
    } finally {
      setAFazer(null)
    }
  }

  const limite = INFO_REDES[separador]
  const tr = textoDe(separador)
  const podePublicar = !!video && escolhidas.length > 0 && aFazer === null && (!agendar || !!quando) && (escolhidas.every((r) => textoDe(r).texto.trim() || textoDe(r).titulo.trim()))

  return (
    <div className="pad wide pub">
      <header className="tend-h">
        <div>
          <h1>Publicar vídeo</h1>
          <p className="mut">Arrasta o vídeo, escolhe as redes e publica em todas de uma vez.</p>
        </div>
        <div className="pub-acoes">
          <div className="seg" role="radiogroup" aria-label="Quando">
            <button type="button" role="radio" aria-checked={!agendar} className={!agendar ? 'on' : ''} onClick={() => setAgendar(false)}>Publicar já</button>
            <button type="button" role="radio" aria-checked={agendar} className={agendar ? 'on' : ''} onClick={() => setAgendar(true)}>Agendar</button>
          </div>
          {agendar && <input className="inp" type="datetime-local" aria-label="Data e hora" value={quando} onChange={(e) => setQuando(e.target.value)} />}
          <button type="button" className="btn pri big" disabled={!podePublicar} onClick={() => void publicar()}>
            {agendar ? <CalendarClock size={16} /> : <Upload size={16} />} {aFazer === 'enviar' ? 'A preparar…' : `${agendar ? 'Agendar' : 'Publicar'} em ${escolhidas.length || 0} ${escolhidas.length === 1 ? 'rede' : 'redes'}`}
          </button>
        </div>
      </header>

      {!ligadas.length && redes.length > 0 && (
        <p className="pub-aviso">Ainda não tens nenhuma rede ligada. <button type="button" className="btn sm" onClick={onLigacoes}><Link2 size={14} /> Ligar contas em Ligações</button></p>
      )}
      {erro && <p className="err" role="alert">{erro}</p>}
      {info && <p className="mut small" role="status">{info}</p>}

      <div className="pub-grid">
        <section className="card">
          <div className={`pub-drop ${arrastar ? 'on' : ''} ${video ? 'com' : ''}`} onDragOver={(e) => { e.preventDefault(); setArrastar(true) }} onDragLeave={() => setArrastar(false)} onDrop={aoSoltar} onClick={() => !video && void abrirVideo(() => window.api.publicar.escolherVideo())} role={video ? undefined : 'button'} tabIndex={video ? -1 : 0}>
            {video ? (
              <video src={video.url} controls preload="metadata" />
            ) : (
              <div className="pub-drop-vazio">
                <Film size={34} />
                <b>Arrasta o vídeo para aqui</b>
                <span className="mut small">ou clica para escolher · .mp4, .mov, .m4v, .webm</span>
              </div>
            )}
          </div>
          {video && (
            <div className="pub-meta">
              <span className="mut small">{video.nome} · {tamanho(video.bytes)}</span>
              <button type="button" className="pub-link" onClick={() => void abrirVideo(() => window.api.publicar.escolherVideo())}>Trocar vídeo</button>
            </div>
          )}

          <label className="pub-lbl" htmlFor="pub-titulo">Título (YouTube, Facebook, LinkedIn)</label>
          <input id="pub-titulo" className="inp" maxLength={300} value={titulo} onChange={(e) => setTitulo(e.target.value)} placeholder="Moradia T4 em Cascais com vista mar — visita completa" />
          <div className="pub-lbl pub-lbl-h">
            <label htmlFor="pub-texto">Legenda comum</label>
            <button type="button" className="btn sm" disabled={aFazer !== null || (!texto.trim() && !titulo.trim())} onClick={() => void adaptar()}><Sparkles size={14} /> {aFazer === 'adaptar' ? 'A adaptar…' : 'Adaptar com IA para cada rede'}</button>
          </div>
          <textarea id="pub-texto" className="inp pub-ta" maxLength={3000} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escreve a legenda base. Hashtags no fim." />
        </section>

        <section className="pub-col">
          <div className="pub-redes">
            {REDES.map((r) => {
              const est = estadoDe(r)
              const on = ativas.has(r) && !!est?.ligada
              const env = envioAtual?.envios.find((x) => x.rede === r)
              return (
                <div key={r} className={`pub-rede ${on ? 'on' : ''}`}>
                  <div className="pub-rede-h">
                    <Icone r={r} />
                    <button type="button" role="switch" aria-checked={on} aria-label={`Publicar no ${INFO_REDES[r].nome}`} className={`pub-sw ${on ? 'on' : ''}`} disabled={!est?.ligada} onClick={() => setAtivas((a) => { const n = new Set(a); if (n.has(r)) n.delete(r); else n.add(r); return n })} />
                  </div>
                  <b>{INFO_REDES[r].nome}</b>
                  {est?.ligada ? <span className="pub-st ok">● Ligado · {est.conta}</span> : <span className="pub-st warn">○ Não ligado</span>}
                  {!est?.ligada && <button type="button" className="btn sm pub-ligar" onClick={onLigacoes}>Ligar conta</button>}
                  {env && (
                    <>
                      <div className="pub-bar"><i style={{ width: `${env.estado === 'publicado' ? 100 : env.progresso}%` }} className={env.estado === 'erro' ? 'erro' : ''} /></div>
                      {env.estado === 'publicado' && env.link ? (
                        <button type="button" className="pub-link ok" onClick={() => void window.api.publicar.abrirLink(env.link!)}>Publicado <ExternalLink size={12} /></button>
                      ) : (
                        <span className={`pub-st ${env.estado === 'erro' ? 'err' : ''}`}>{env.estado === 'a_enviar' ? `A enviar… ${env.progresso}%` : env.estado === 'a_processar' ? `${INFO_REDES[r].nome} a processar…` : NOME_ESTADO[env.estado]}</span>
                      )}
                      {env.erro && <span className={`pub-st small ${env.estado === 'erro' ? 'err' : 'warn'}`} title={env.erro}>{env.erro}</span>}
                      {env.estado === 'erro' && envioAtual && <button type="button" className="btn sm" onClick={() => void window.api.publicar.tentarDeNovo(envioAtual.id, r)}><RotateCcw size={12} /> Tentar de novo</button>}
                    </>
                  )}
                </div>
              )
            })}
          </div>

          <div className="card">
            <div className="pub-card-h">
              <b>Texto por rede</b>
              <span className="mut small">Por defeito usa a legenda comum. Ajusta à vontade.</span>
            </div>
            <div className="pub-tabs" role="tablist">
              {REDES.map((r) => (
                <button key={r} type="button" role="tab" aria-selected={separador === r} className={separador === r ? 'on' : ''} onClick={() => setSeparador(r)}>{INFO_REDES[r].nome}{porRede[r] ? ' •' : ''}</button>
              ))}
            </div>
            {limite.maxTitulo > 0 && (
              <>
                <label className="pub-lbl" htmlFor="pub-t-rede">Título</label>
                <input id="pub-t-rede" className="inp" maxLength={limite.maxTitulo} value={tr.titulo} onChange={(e) => editarRede(separador, 'titulo', e.target.value)} />
              </>
            )}
            <label className="pub-lbl" htmlFor="pub-x-rede">{separador === 'youtube' ? 'Descrição' : 'Legenda'}</label>
            <textarea id="pub-x-rede" className="inp pub-ta pequena" maxLength={limite.maxTexto} value={tr.texto} onChange={(e) => editarRede(separador, 'texto', e.target.value)} />
            <div className="pub-cnt">
              <OpcoesDaRede r={separador} o={opcoes} set={setOpcoes} />
              <span className={tr.texto.length > limite.maxTexto ? 'err' : ''}>{tr.texto.length} / {limite.maxTexto}</span>
            </div>
            {porRede[separador] && <button type="button" className="pub-link" onClick={() => setPorRede((p) => { const n = { ...p }; delete n[separador]; return n })}>Voltar à legenda comum</button>}
          </div>

          <div className="card">
            <b>Últimas publicações</b>
            {!historico.length && <p className="mut small">Ainda não publicaste nada daqui.</p>}
            {historico.slice(0, 8).map((p) => (
              <div key={p.id} className={`pub-hist ${p.id === atual ? 'on' : ''}`}>
                <button type="button" className="pub-hist-nome" onClick={() => setAtual(p.id)}>{p.ficheiro} · {p.agendadoPara ? `agendado ${dataCurta(p.agendadoPara)}` : dataCurta(p.criadoEm)}</button>
                <span className="pub-pills">
                  {p.envios.map((e) => (
                    <button key={e.rede} type="button" className={`pub-pill ${e.estado}`} title={e.erro ?? NOME_ESTADO[e.estado]} onClick={() => (e.estado === 'publicado' && e.link ? void window.api.publicar.abrirLink(e.link) : e.estado === 'erro' ? void window.api.publicar.tentarDeNovo(p.id, e.rede).then(() => setAtual(p.id)) : setAtual(p.id))}>
                      {INFO_REDES[e.rede].nome} {e.estado === 'publicado' ? '✓' : e.estado === 'erro' ? '— tentar de novo' : `· ${NOME_ESTADO[e.estado].toLowerCase()}`}
                    </button>
                  ))}
                  {p.envios.some((e) => e.estado === 'agendado') && (
                    <button type="button" className="pub-pill erro" title="Cancelar agendamento" onClick={() => void window.api.publicar.cancelarAgendada(p.id).then(() => window.api.publicar.historico().then(setHistorico))}><X size={11} /></button>
                  )}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}

function OpcoesDaRede({ r, o, set }: { r: Rede; o: OpcoesRede; set: (f: (o: OpcoesRede) => OpcoesRede) => void }) {
  if (r === 'youtube') {
    const y = o.youtube!
    const mudar = (m: Partial<typeof y>): void => set((x) => ({ ...x, youtube: { ...x.youtube!, ...m } }))
    return (
      <span className="pub-opc">
        <select className="inp sm" aria-label="Privacidade" value={y.privacidade} onChange={(e) => mudar({ privacidade: e.target.value as typeof y.privacidade })}>
          <option value="public">Pública</option><option value="unlisted">Não listada</option><option value="private">Privada</option>
        </select>
        <label><input type="checkbox" checked={y.short} onChange={(e) => mudar({ short: e.target.checked })} /> É um Short</label>
        <label><input type="checkbox" checked={y.paraCriancas} onChange={(e) => mudar({ paraCriancas: e.target.checked })} /> Para crianças</label>
      </span>
    )
  }
  if (r === 'tiktok') {
    const t = o.tiktok!
    const mudar = (m: Partial<typeof t>): void => set((x) => ({ ...x, tiktok: { ...x.tiktok!, ...m } }))
    return (
      <span className="pub-opc">
        <select className="inp sm" aria-label="Quem pode ver" value={t.privacidade} onChange={(e) => mudar({ privacidade: e.target.value as typeof t.privacidade })}>
          <option value="PUBLIC_TO_EVERYONE">Todos</option><option value="FOLLOWER_OF_CREATOR">Seguidores</option><option value="MUTUAL_FOLLOW_FRIENDS">Amigos</option><option value="SELF_ONLY">Só eu</option>
        </select>
        <label><input type="checkbox" checked={!t.semComentarios} onChange={(e) => mudar({ semComentarios: !e.target.checked })} /> Comentários</label>
        <label><input type="checkbox" checked={!t.semDueto} onChange={(e) => mudar({ semDueto: !e.target.checked })} /> Dueto</label>
        <label><input type="checkbox" checked={!t.semStitch} onChange={(e) => mudar({ semStitch: !e.target.checked })} /> Stitch</label>
      </span>
    )
  }
  if (r === 'instagram') return <span className="pub-opc"><label><input type="checkbox" checked={o.instagram!.tambemNoFeed} onChange={(e) => set((x) => ({ ...x, instagram: { tambemNoFeed: e.target.checked } }))} /> Mostrar também no feed</label></span>
  if (r === 'linkedin')
    return (
      <span className="pub-opc">
        <select className="inp sm" aria-label="Visibilidade" value={o.linkedin!.visibilidade} onChange={(e) => set((x) => ({ ...x, linkedin: { visibilidade: e.target.value as 'PUBLIC' | 'CONNECTIONS' } }))}>
          <option value="PUBLIC">Público</option><option value="CONNECTIONS">Só ligações</option>
        </select>
      </span>
    )
  return <span className="pub-opc mut small">Publica como Reel na tua Página (até 90 s).</span>
}

/** Ligações → Redes para publicar: Client ID/Secret de cada app e o botão Ligar. Os segredos só entram. */
export function RedesPublicar() {
  const [redes, setRedes] = useState<EstadoRede[]>([])
  const [aberta, setAberta] = useState<Rede | null>(null)
  const [id, setId] = useState('')
  const [segredo, setSegredo] = useState('')
  const [config, setConfig] = useState('')
  const [aLigar, setALigar] = useState<Rede | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    window.api.publicar.redes().then(setRedes).catch((e) => setErro(msg(e)))
  }, [])
  const correr = async (f: () => Promise<EstadoRede[]>): Promise<void> => {
    setErro(null)
    try {
      setRedes(await f())
    } catch (e) {
      setErro(msg(e))
    }
  }
  const guardar = (r: Rede): Promise<void> => correr(async () => {
    const out = await window.api.publicar.guardarApp(r, id, segredo, meta(r) ? config : '')
    setId('')
    setSegredo('')
    setConfig('')
    setAberta(null)
    return out
  })
  const ligar = async (r: Rede): Promise<void> => {
    setALigar(r)
    await correr(() => window.api.publicar.ligar(r))
    setALigar(null)
  }
  const meta = (r: Rede): boolean => r === 'instagram' || r === 'facebook'

  return (
    <section className="card stack" style={{ marginBottom: 16 }}>
      <div className="card-h" style={{ marginBottom: 0 }}>
        <h3>Redes para publicar</h3>
      </div>
      <p className="mut" style={{ margin: 0 }}>
        Cada rede precisa de uma app de programador tua. Em todas, regista este endereço de retorno: <code>{REDIRECT_PUBLICAR}</code>. Instagram e Facebook usam a mesma app Meta. Os segredos ficam cifrados neste PC.
      </p>
      {REDES.map((r) => {
        const e = redes.find((x) => x.rede === r)
        return (
          <div key={r} className="chave-linha pub-lk">
            <div>
              <b>{INFO_REDES[r].nome}</b>{' '}
              {e?.ligada ? <span className="pill ok">Ligado · {e.conta}</span> : e?.configurada ? <span className="pill mute">App guardada</span> : <span className="pill mute">Sem app</span>}
              <div className="mut small">{INFO_REDES[r].ajuda} <a href={INFO_REDES[r].consola} target="_blank" rel="noopener noreferrer">Abrir consola</a></div>
              {aberta === r && (
                <div className="pub-lk-form">
                  <input className="inp" autoComplete="off" placeholder={r === 'tiktok' ? 'Client key' : meta(r) ? 'App ID' : 'Client ID'} value={id} onChange={(x) => setId(x.target.value)} />
                  <input className="inp" type="password" autoComplete="off" placeholder={meta(r) ? 'App secret' : 'Client secret'} value={segredo} onChange={(x) => setSegredo(x.target.value)} />
                  {meta(r) && <input className="inp" autoComplete="off" placeholder="Configuration ID (Facebook Login for Business)" value={config} onChange={(x) => setConfig(x.target.value)} />}
                  <button type="button" className="btn pri sm" disabled={id.trim().length < 4 || segredo.trim().length < 4} onClick={() => void guardar(r)}>Guardar</button>
                  <button type="button" className="btn sm" onClick={() => setAberta(null)}>Cancelar</button>
                </div>
              )}
            </div>
            <span />
            <button type="button" className="btn sm" onClick={() => { setAberta(aberta === r ? null : r); setId(''); setSegredo('') }}>{e?.configurada ? 'Trocar app' : 'Configurar app'}</button>
            {e?.ligada ? (
              <button type="button" className="btn sm" onClick={() => void correr(() => window.api.publicar.desligar(r))}>Desligar</button>
            ) : (
              <button type="button" className="btn pri sm" disabled={!e?.configurada || aLigar !== null} onClick={() => void ligar(r)}>{aLigar === r ? 'A aguardar o browser…' : 'Ligar'}</button>
            )}
          </div>
        )
      })}
      {erro && <p className="err" role="alert">{erro}</p>}
    </section>
  )
}
