import { useEffect, useMemo, useState } from 'react'
import { Download, FolderOpen, Link2, Square, Trash2 } from 'lucide-react'
import { extrairLinks, NOME_QUALIDADE, QUALIDADES, type Download as Dl, type InfoDownload, type Plataforma, type Qualidade } from '../../shared/descarregar'
import { msgErro } from './ConteudoUI'
import { LogoRede } from './LogoRede'

/**
 * Conteúdo → Descarregar vídeos: cola um link (YouTube, Instagram, TikTok, Facebook, X…), escolhe a qualidade e descarrega.
 * Tudo local (yt-dlp + ffmpeg). Vários links de uma vez entram numa fila.
 */

const NOME_ESTADO: Record<Dl['estado'], string> = { fila: 'Na fila', 'a-descarregar': 'A descarregar', 'a-juntar': 'A juntar áudio e vídeo', feito: 'Feito', erro: 'Erro', cancelado: 'Cancelado' }
const COR: Record<Dl['estado'], string> = { fila: '', 'a-descarregar': 'b', 'a-juntar': 'b', feito: 'ok', erro: 'err', cancelado: '' }
const ativo = (d: Dl): boolean => d.estado === 'fila' || d.estado === 'a-descarregar' || d.estado === 'a-juntar'
const dur = (s: number | null): string => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '')

export function Descarregar() {
  const [texto, setTexto] = useState('')
  const [qual, setQual] = useState<Qualidade>(() => (localStorage.getItem('dl-qual') as Qualidade | null) ?? '1080')
  const [info, setInfo] = useState<InfoDownload | null>(null)
  const [aLer, setALer] = useState(false)
  const [lista, setLista] = useState<Dl[]>([])
  const [estado, setEstado] = useState<{ ytdlp: boolean; ffmpeg: boolean; pasta: string } | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    window.api.descarregar.estado().then(setEstado).catch(() => {})
    window.api.descarregar.lista().then(setLista).catch(() => {})
    return window.api.descarregar.aoEvento((e) => setLista((l) => l.map((x) => (x.id === e.download.id ? e.download : x))))
  }, [])
  useEffect(() => localStorage.setItem('dl-qual', qual), [qual])

  const links = useMemo(() => extrairLinks(texto), [texto])

  // Um link só: mostra a pré-visualização (título, miniatura, qualidades que existem).
  useEffect(() => {
    setInfo(null)
    setErro(null)
    if (links.length !== 1) return
    let vivo = true
    const t = setTimeout(() => {
      setALer(true)
      window.api.descarregar
        .info(links[0]!)
        .then((i) => vivo && setInfo(i))
        .catch((x) => vivo && setErro(msgErro(x)))
        .finally(() => vivo && setALer(false))
    }, 400)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [links])

  const maxAltura = info?.alturas[0] ?? null
  const disponivel = (q: Qualidade): boolean => q === 'mp3' || q === 'max' || maxAltura === null || Number(q) <= maxAltura

  const descarregar = async (): Promise<void> => {
    setErro(null)
    try {
      setLista(await window.api.descarregar.iniciar(links, qual))
      setTexto('')
    } catch (e) {
      setErro(msgErro(e))
    }
  }

  return (
    <div className="pad wide cnt em">
      <header className="tend-h">
        <div>
          <h1>Descarregar vídeos</h1>
          <div className="dl-redes" aria-label="Redes suportadas">
            {(['YouTube', 'Instagram', 'TikTok', 'Facebook', 'X'] as Plataforma[]).map((p) => <LogoRede key={p} p={p} size={20} />)}
          </div>
          <p className="mut">Cola um link do YouTube, Instagram, TikTok, Facebook ou X. Escolhe a qualidade, ou só o áudio em MP3. Tudo corre neste PC, sem sites de terceiros.</p>
        </div>
        <div className="row">
          {estado && <span className={`chip ${estado.ytdlp ? 'ok' : 'err'}`}>{estado.ytdlp ? 'yt-dlp pronto' : 'yt-dlp em falta'}</span>}
          {estado && <span className={`chip ${estado.ffmpeg ? 'ok' : 'err'}`}>{estado.ffmpeg ? 'ffmpeg pronto' : 'ffmpeg em falta'}</span>}
          <button type="button" className="btn sm" onClick={() => void window.api.descarregar.abrirPasta()}><FolderOpen size={13} /> Abrir pasta</button>
        </div>
      </header>

      <section className="card">
        <h3><Link2 size={16} /> Link</h3>
        <div className="cnt-linha">
          <textarea
            className="inp"
            rows={links.length > 1 ? 4 : 1}
            style={{ resize: 'vertical', minHeight: 40 }}
            placeholder="https://www.youtube.com/watch?v=…  (podes colar vários, um por linha)"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && links.length) {
                e.preventDefault()
                void descarregar()
              }
            }}
            aria-label="Links a descarregar"
          />
          <button type="button" className="btn pri" disabled={!links.length} onClick={() => void descarregar()}>
            <Download size={14} /> Descarregar{links.length > 1 ? ` ${links.length}` : ''}
          </button>
        </div>

        <div className="dl-qual seg" role="radiogroup" aria-label="Qualidade">
          {QUALIDADES.map((q) => (
            <button key={q} type="button" role="radio" aria-checked={qual === q} className={qual === q ? 'on' : ''} disabled={!disponivel(q)} title={!disponivel(q) ? 'Este vídeo não tem esta qualidade' : undefined} onClick={() => setQual(q)}>
              {NOME_QUALIDADE[q]}
            </button>
          ))}
        </div>
        <span className="mut small">Até 1080p vem em H.264 (abre no Premiere e no Resolve). Acima disso o YouTube só dá VP9/AV1.</span>

        {aLer && <p className="mut small">A ler o link…</p>}
        {info && (
          <div className="dl-prev">
            {info.miniatura ? <img src={info.miniatura} alt="" referrerPolicy="no-referrer" /> : null}
            <div>
              <div className="t dl-tl"><LogoRede p={info.plataforma} size={18} /> {info.titulo}</div>
              <div className="mut small">
                {[info.plataforma, info.autor, dur(info.duracaoSeg), maxAltura ? `até ${maxAltura}p` : ''].filter(Boolean).join(' · ')}
              </div>
            </div>
          </div>
        )}
        {erro && <p className="err small" role="alert">{erro}</p>}
        {estado && <p className="mut small" style={{ marginTop: 10 }}>Guarda em {estado.pasta}\&lt;rede&gt;</p>}
      </section>

      <section className="card em-res">
        <div className="cnt-estr-h">
          <h3>Downloads</h3>
          <button type="button" className="icobtn" aria-label="Limpar terminados" title="Limpar terminados" disabled={!lista.some((x) => !ativo(x))} onClick={() => void window.api.descarregar.limpar().then(setLista)}>
            <Trash2 size={15} />
          </button>
        </div>
        {lista.length === 0 ? <p className="mut">Ainda nada descarregado.</p> : lista.map((d) => (
          <div key={d.id} className="dl-item">
            <div style={{ minWidth: 0 }}>
              <div className="t dl-tl" title={d.titulo}><LogoRede p={d.plataforma} size={16} /> <span>{d.titulo}</span></div>
              <div className="mut small">
                {d.plataforma} · {NOME_QUALIDADE[d.qualidade]}
                {d.estado === 'a-descarregar' && d.velocidade ? ` · ${d.velocidade}` : ''}
                {d.estado === 'a-descarregar' && d.eta ? ` · faltam ${d.eta}` : ''}
                {d.erro ? ` · ${d.erro}` : ''}
              </div>
            </div>
            <div className="row">
              <span className={`chip ${COR[d.estado]}`}>{NOME_ESTADO[d.estado]}</span>
              {d.estado === 'feito' && <button type="button" className="btn sm" onClick={() => void window.api.descarregar.mostrar(d.id)}><FolderOpen size={13} /> Mostrar</button>}
              {ativo(d) && <button type="button" className="icobtn" aria-label="Cancelar" title="Cancelar" onClick={() => void window.api.descarregar.cancelar(d.id)}><Square size={14} /></button>}
            </div>
            {(d.estado === 'a-descarregar' || d.estado === 'a-juntar') && (
              <div className="em-prog">
                <div className="bar"><i style={{ width: `${Math.round(d.progresso)}%` }} /></div>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  )
}
