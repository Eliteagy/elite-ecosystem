import { useCallback, useEffect, useMemo, useState } from 'react'
import { CalendarClock, ExternalLink, Film, Link2, RotateCcw, Sparkles, Upload, X } from 'lucide-react'
import { SeletorCliente, useClientes } from './ClientesPublicar'
import { INFO_REDES, REDES, type BoardPinterest, type EnvioRede, type EstadoRede, type InfoVideo, type OpcoesRede, type Publicacao, type Rede, type TextoRede, type ThumbRef } from '../../shared/publicar'
import { CartaoThumb } from './ThumbPublicar'
import { Icone, dataCurta, msg } from './publicarUi'
import './publicar.css'

/** Elite Ecosystem, Conteúdo → Publicar: arrasta um vídeo e publica em YouTube, TikTok, Instagram, Facebook, LinkedIn e Pinterest. */

const NOME_ESTADO: Record<EnvioRede['estado'], string> = { fila: 'Em fila', agendado: 'Agendado', na_rede: 'Agendado na rede', na_nuvem: 'Agendado na nuvem', a_enviar: 'A enviar', a_processar: 'A processar', publicado: 'Publicado', erro: 'Erro' }
const tamanho = (b: number): string => (b > 1e9 ? `${(b / 1e9).toFixed(1)} GB` : `${Math.round(b / 1e6)} MB`)

const OPCOES_INICIAIS: OpcoesRede = {
  youtube: { privacidade: 'public', paraCriancas: false, short: true },
  tiktok: { privacidade: '', semComentarios: false, semDueto: false, semStitch: false, comercial: false, tuaMarca: false, deMarca: false },
  instagram: { tambemNoFeed: true },
  linkedin: { visibilidade: 'PUBLIC' },
  pinterest: {},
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
  const [thumb, setThumb] = useState<ThumbRef | null>(null)
  const [cliente, setCliente] = useState(0)
  const { clientes, recarregar: recarregarClientes } = useClientes()
  const nomeCliente = clientes.find((c) => c.id === cliente)?.nome ?? 'Eu'

  const carregar = useCallback(async (trocou = false) => {
    const [r, h] = await Promise.all([window.api.publicar.redes(cliente), window.api.publicar.historico(cliente)])
    setRedes(r)
    setHistorico(h)
    // outro cliente: as redes ligadas dele ficam todas escolhidas
    setAtivas((a) => (a.size && !trocou ? a : new Set(r.filter((x) => x.ligada).map((x) => x.rede))))
  }, [cliente])
  const escolherCliente = (id: number): void => {
    if (id === cliente) return
    setCliente(id)
    setAtual(null)
    setAtivas(new Set())
  }
  useEffect(() => {
    carregar(true).catch((e) => setErro(msg(e)))
    return window.api.publicar.aoEvento((e) => {
      if (e.tipo === 'fim') void window.api.publicar.historico(cliente).then(setHistorico)
      else if (e.tipo === 'ligacao') void carregar()
      else if (e.tipo === 'envio') setHistorico((h) => h.map((p) => (p.id === e.publicacaoId ? { ...p, envios: p.envios.map((x) => (x.rede === e.envio.rede ? e.envio : x)) } : p)))
    })
  }, [carregar, cliente])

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
        setThumb(null)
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
      const p = await window.api.publicar.enviar({ caminho: video.caminho, redes: escolhidas, textos, opcoes, agendadoPara: agendar && quando ? new Date(quando).toISOString() : null, thumb, clienteId: cliente })
      setHistorico((h) => [p, ...h.filter((x) => x.id !== p.id)])
      setAtual(p.id)
      if (agendar && quando) setInfo(`Agendado para ${dataCurta(new Date(quando).toISOString())}. YouTube e Facebook agendam do lado deles; as outras redes saem deste PC (tem de estar ligado a essa hora). Vê tudo em Ligações → Agendamento.`)
    } catch (e) {
      setErro(msg(e))
    } finally {
      setAFazer(null)
    }
  }

  const limite = INFO_REDES[separador]
  const tr = textoDe(separador)
  const tt = opcoes.tiktok!
  const tiktokEscolhido = escolhidas.includes('tiktok')
  const tiktokOk = !tiktokEscolhido || (!!tt.privacidade && (!tt.comercial || !!tt.tuaMarca || !!tt.deMarca))
  const podePublicar = !!video && escolhidas.length > 0 && aFazer === null && (!agendar || !!quando) && tiktokOk && (escolhidas.every((r) => textoDe(r).texto.trim() || textoDe(r).titulo.trim()))

  return (
    <div className="pad wide pub">
      <header className="tend-h">
        <div>
          <h1>Publicar vídeo</h1>
          <p className="mut">Escolhe para quem, arrasta o vídeo e publica nas redes ligadas desse cliente.</p>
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

      <SeletorCliente clientes={clientes} atual={cliente} onEscolher={escolherCliente} onCriado={(c) => { void recarregarClientes(); escolherCliente(c.id) }} />

      {tiktokEscolhido && (
        <p className="pub-aviso small">
          {!tt.privacidade && <>TikTok: escolhe <b>quem pode ver</b> no separador TikTok. </>}
          {tt.comercial && !tt.tuaMarca && !tt.deMarca && <>TikTok: escolhe se o conteúdo comercial é sobre a tua marca ou de marca. </>}
          Ao publicar no TikTok, aceitas a{' '}
          {tt.comercial && tt.deMarca && <><a href="https://www.tiktok.com/legal/page/global/bc-policy/en" target="_blank" rel="noreferrer">Branded Content Policy</a> e a{' '}</>}
          <a href="https://www.tiktok.com/legal/page/global/music-usage-confirmation/en" target="_blank" rel="noreferrer">Music Usage Confirmation</a> do TikTok.
        </p>
      )}

      {!ligadas.length && redes.length > 0 && (
        <p className="pub-aviso">{cliente ? `${nomeCliente} ainda não tem nenhuma rede ligada.` : 'Ainda não tens nenhuma rede ligada.'} <button type="button" className="btn sm" onClick={onLigacoes}><Link2 size={14} /> {cliente ? 'Ligar em Redes dos clientes' : 'Ligar contas em Ligações'}</button></p>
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
          {video && <CartaoThumb video={video} escolhida={thumb} onEscolher={setThumb} />}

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
              <OpcoesDaRede key={`${separador}-${cliente}`} r={separador} o={opcoes} set={setOpcoes} cliente={cliente} conta={redes.find((x) => x.rede === separador)?.conta ?? undefined} />
              <span className={tr.texto.length > limite.maxTexto ? 'err' : ''}>{tr.texto.length} / {limite.maxTexto}</span>
            </div>
            {porRede[separador] && <button type="button" className="pub-link" onClick={() => setPorRede((p) => { const n = { ...p }; delete n[separador]; return n })}>Voltar à legenda comum</button>}
          </div>

          <div className="card">
            <b>Últimas publicações{cliente ? ` · ${nomeCliente}` : ''}</b>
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
                    <button type="button" className="pub-pill erro" title="Cancelar agendamento" onClick={() => void window.api.publicar.cancelarAgendada(p.id).then(() => window.api.publicar.historico(cliente).then(setHistorico))}><X size={11} /></button>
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

function OpcoesDaRede({ r, o, set, conta, cliente }: { r: Rede; o: OpcoesRede; set: (f: (o: OpcoesRede) => OpcoesRede) => void; conta?: string; cliente: number }) {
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
        {conta && <span className="small">Publicar em <b>{conta}</b></span>}
        <select className="inp sm" aria-label="Quem pode ver" value={t.privacidade} onChange={(e) => mudar({ privacidade: e.target.value as typeof t.privacidade })}>
          <option value="" disabled>Quem pode ver…</option>
          <option value="PUBLIC_TO_EVERYONE">Todos</option><option value="FOLLOWER_OF_CREATOR">Seguidores</option><option value="MUTUAL_FOLLOW_FRIENDS">Amigos</option>
          <option value="SELF_ONLY" disabled={!!(t.comercial && t.deMarca)}>Só eu</option>
        </select>
        <label><input type="checkbox" checked={!t.semComentarios} onChange={(e) => mudar({ semComentarios: !e.target.checked })} /> Comentários</label>
        <label><input type="checkbox" checked={!t.semDueto} onChange={(e) => mudar({ semDueto: !e.target.checked })} /> Dueto</label>
        <label><input type="checkbox" checked={!t.semStitch} onChange={(e) => mudar({ semStitch: !e.target.checked })} /> Stitch</label>
        <label><input type="checkbox" checked={!!t.comercial} onChange={(e) => mudar({ comercial: e.target.checked, ...(e.target.checked ? {} : { tuaMarca: false, deMarca: false }) })} /> Conteúdo comercial</label>
        {t.comercial && (
          <>
            <label><input type="checkbox" checked={!!t.tuaMarca} onChange={(e) => mudar({ tuaMarca: e.target.checked })} /> A tua marca</label>
            <label><input type="checkbox" checked={!!t.deMarca} onChange={(e) => mudar({ deMarca: e.target.checked, ...(e.target.checked && t.privacidade === 'SELF_ONLY' ? { privacidade: '' } : {}) })} /> Conteúdo de marca (parceria paga)</label>
            <span className="small mut">{t.deMarca ? 'Vai ser marcado como "Paid partnership".' : t.tuaMarca ? 'Vai ser marcado como "Promotional content".' : ''}</span>
          </>
        )}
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
  if (r === 'pinterest') return <OpcoesPinterest o={o} set={set} cliente={cliente} />
  return <span className="pub-opc mut small">Publica como Reel na Página{conta ? ` ${conta}` : ''} (até 90 s).</span>
}

function OpcoesPinterest({ o, set, cliente }: { o: OpcoesRede; set: (f: (o: OpcoesRede) => OpcoesRede) => void; cliente: number }) {
  const [boards, setBoards] = useState<BoardPinterest[] | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  useEffect(() => {
    window.api.publicar.boardsPinterest(cliente).then(setBoards).catch((e) => setErro(msg(e)))
  }, [cliente])
  const p = o.pinterest ?? {}
  return (
    <span className="pub-opc">
      {erro ? (
        <span className="mut small">{erro}</span>
      ) : (
        <select className="inp sm" aria-label="Board" value={p.boardId ?? ''} onChange={(e) => set((x) => ({ ...x, pinterest: { ...x.pinterest, boardId: e.target.value || undefined } }))}>
          <option value="">{boards ? 'Primeiro board' : 'A carregar boards…'}</option>
          {boards?.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
        </select>
      )}
      <input className="inp sm" type="url" placeholder="Link do Pin (opcional, https://…)" aria-label="Link do Pin" value={p.link ?? ''} onChange={(e) => set((x) => ({ ...x, pinterest: { ...x.pinterest, link: e.target.value || undefined } }))} />
    </span>
  )
}
