import { useEffect, useState } from 'react'
import { Check, Download, ImagePlus, RefreshCw } from 'lucide-react'
import type { InfoVideo, ThumbProposta, ThumbRef } from '../../shared/publicar'

/** Publicar → Thumbnail: a IA vê o vídeo e propõe 3 capas (frame real + título); a escolhida vai com o post. */

const msg = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

export function CartaoThumb({ video, escolhida, onEscolher }: { video: InfoVideo; escolhida: ThumbRef | null; onEscolher: (r: ThumbRef | null) => void }) {
  const [lote, setLote] = useState<string | null>(null)
  const [propostas, setPropostas] = useState<ThumbProposta[]>([])
  const [aFazer, setAFazer] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [titulo, setTitulo] = useState('')
  const [destaque, setDestaque] = useState('')

  // vídeo novo: propostas antigas saem
  useEffect(() => {
    setLote(null)
    setPropostas([])
    setErro(null)
    setInfo(null)
  }, [video.caminho])

  const atual = propostas.find((p) => lote && escolhida?.lote === lote && escolhida.id === p.id) ?? null
  useEffect(() => {
    if (atual) {
      setTitulo(atual.titulo)
      setDestaque(atual.destaque)
    }
  }, [atual?.id, atual?.titulo]) // eslint-disable-line react-hooks/exhaustive-deps

  const gerar = async (): Promise<void> => {
    setAFazer('gerar')
    setErro(null)
    setInfo(null)
    try {
      const r = await window.api.publicar.gerarThumbs(video.caminho)
      setLote(r.lote)
      setPropostas(r.propostas)
      onEscolher(r.propostas[0] ? { lote: r.lote, id: r.propostas[0].id } : null)
    } catch (e) {
      setErro(msg(e))
    } finally {
      setAFazer(null)
    }
  }

  const recompor = async (): Promise<void> => {
    if (!lote || !atual) return
    setAFazer('recompor')
    setErro(null)
    try {
      const p = await window.api.publicar.recomporThumb({ lote, id: atual.id }, titulo, destaque)
      setPropostas((ps) => ps.map((x) => (x.id === p.id ? p : x)))
    } catch (e) {
      setErro(msg(e))
    } finally {
      setAFazer(null)
    }
  }

  const guardar = async (): Promise<void> => {
    if (!lote || !atual) return
    setErro(null)
    try {
      const fs = await window.api.publicar.guardarThumb({ lote, id: atual.id }, video.caminho)
      setInfo(`Guardado ao lado do vídeo: ${fs.map((f) => f.split(/[\\/]/).pop()).join(' e ')}`)
    } catch (e) {
      setErro(msg(e))
    }
  }

  return (
    <div className="pub-thumb">
      <div className="pub-lbl pub-lbl-h">
        <span>Thumbnail e capa</span>
        <button type="button" className="btn sm" disabled={aFazer !== null} onClick={() => void gerar()}>
          <ImagePlus size={14} /> {aFazer === 'gerar' ? 'A IA está a ver o vídeo…' : propostas.length ? 'Gerar outras' : 'Gerar thumbnail'}
        </button>
      </div>
      {!propostas.length && aFazer !== 'gerar' && <p className="mut small">A IA vê o vídeo inteiro (imagem e fala), escolhe 3 frames e escreve o título. Sem thumbnail, cada rede usa a capa automática.</p>}
      {aFazer === 'gerar' && <p className="mut small" role="status">Demora cerca de 30 a 60 segundos.</p>}
      {erro && <p className="err small" role="alert">{erro}</p>}

      {propostas.length > 0 && (
        <>
          <div className="pub-thumb-grelha" role="radiogroup" aria-label="Propostas de thumbnail">
            {propostas.map((p) => {
              const on = !!lote && escolhida?.lote === lote && escolhida.id === p.id
              return (
                <button key={p.id} type="button" role="radio" aria-checked={on} className={`pub-thumb-op ${on ? 'on' : ''}`} onClick={() => onEscolher(on ? null : { lote: lote!, id: p.id })} title={p.porque || p.titulo}>
                  <img src={p.img16x9} alt={`Thumbnail 16:9: ${p.titulo}`} className="h" />
                  <img src={p.img9x16} alt={`Capa 9:16: ${p.titulo}`} className="v" />
                  {on && <span className="pub-thumb-ok"><Check size={14} /></span>}
                </button>
              )
            })}
          </div>
          {atual ? (
            <div className="pub-thumb-edit">
              <input className="inp" aria-label="Título da thumbnail" maxLength={60} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
              <input className="inp" aria-label="Palavras a dourado" maxLength={40} value={destaque} onChange={(e) => setDestaque(e.target.value)} placeholder="Palavras a dourado" />
              <button type="button" className="btn sm" disabled={aFazer !== null || !titulo.trim() || (titulo === atual.titulo && destaque === atual.destaque)} onClick={() => void recompor()}><RefreshCw size={14} /> {aFazer === 'recompor' ? 'A refazer…' : 'Aplicar'}</button>
              <button type="button" className="btn sm" onClick={() => void guardar()}><Download size={14} /> Guardar imagens</button>
            </div>
          ) : (
            <p className="mut small">Nenhuma escolhida: as redes usam a capa automática.</p>
          )}
          {info && <p className="mut small" role="status">{info}</p>}
          <p className="mut small">YouTube recebe a 16:9; Facebook a 9:16; TikTok, Instagram e Pinterest usam o mesmo frame como capa. LinkedIn ainda não.</p>
        </>
      )}
    </div>
  )
}
