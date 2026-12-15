// Quadro do fluxo (mock design/mock-automacoes-B.png): cartões que se arrastam, fios entre eles, zoom e pan.
import { useLayoutEffect, useRef, useState, type PointerEvent as PE, type ReactNode } from 'react'
import { AtSign, CircleCheck, ExternalLink, Flag, Mail, MessageSquareText, MessageCircle, MousePointerClick, RotateCcw, Send } from 'lucide-react'
import type { IdCartao, Posicoes, RegraIg } from '../../shared/ig-automacoes'
import { caminho, cartoes, fios, LARG, posicaoDe } from './automacoes-fluxo'

const COR: Record<string, string> = { normal: '#4a4a4a', ouro: '#D3A874', sim: '#3ccf7a', nao: '#ff8a8a', tracejado: '#4a4a4a' }
const ZOOMS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25]
const PEDE_LARG = 210
const pedeSeguirPos = (s: { x: number; y: number }): { x: number; y: number } => ({ x: s.x - 250, y: s.y + 210 })

function cab(id: IdCartao, r: RegraIg): { ico: ReactNode; cls: string; tit: string; nota: string } {
  if (id === 'gatilho') return { ico: <MessageSquareText size={13} />, cls: 'ig', tit: 'Comentário no post', nota: 'gatilho' }
  if (id === 'publica') return { ico: <MessageCircle size={13} />, cls: 'pub', tit: 'Resposta pública', nota: `${r.respostaPublica.length} variante${r.respostaPublica.length === 1 ? '' : 's'}` }
  if (id === 'abertura') return { ico: <Send size={13} />, cls: 'dm', tit: '1.ª DM com botão', nota: 'Private Reply' }
  if (id === 'seguir') return { ico: <CircleCheck size={13} />, cls: 'seg', tit: 'Segue a conta?', nota: 'condição' }
  if (id === 'email') return { ico: <AtSign size={13} />, cls: 'em', tit: 'Pedir email', nota: 'vai para o CRM' }
  if (id === 'fim') return { ico: <Flag size={13} />, cls: 'fim', tit: 'Fim', nota: 'lead no CRM' }
  const p = r.passos[Number(id.slice(6))]!
  return p.tipo === 'link'
    ? { ico: <ExternalLink size={13} />, cls: 'dm', tit: 'Mensagem com link', nota: `passo ${Number(id.slice(6)) + 1}` }
    : p.tipo === 'botao'
      ? { ico: <MousePointerClick size={13} />, cls: 'dm', tit: 'Mensagem com botão', nota: `passo ${Number(id.slice(6)) + 1}` }
      : { ico: <Mail size={13} />, cls: 'dm', tit: 'Mensagem', nota: `passo ${Number(id.slice(6)) + 1}` }
}

function corpo(id: IdCartao, r: RegraIg): ReactNode {
  if (id === 'gatilho')
    return (
      <>
        <div className="aq-post"><div className="aq-thumb" /><div><div className="aq-fg">{r.posts === 'todos' ? 'Todos os posts' : `${r.posts.length} post${r.posts.length === 1 ? '' : 's'} escolhido${r.posts.length === 1 ? '' : 's'}`}</div><div className="aq-dica">{r.modo === 'palavra' ? 'palavra inteira' : 'contém a palavra'}</div></div></div>
        <div className="aq-chips">{r.palavras.length ? r.palavras.map((p, i) => <span key={p} className={`aq-chip ${i === 0 ? 'ouro' : ''}`}>{p}</span>) : <span className="aq-falta">Falta a palavra-chave</span>}</div>
      </>
    )
  if (id === 'publica') return <><div className="aq-bolha">{r.respostaPublica[0]}</div>{r.respostaPublica.length > 1 && <div className="aq-dica">+ {r.respostaPublica.length - 1} variante(s)</div>}</>
  if (id === 'abertura') return <div className="aq-bolha">{r.abertura.texto}<div className="aq-bbtn">{r.abertura.botao}</div></div>
  if (id === 'seguir') return <>Só continua se a pessoa seguir a conta.<div className="aq-saida"><span className="nao">Não</span><span className="sim">Sim</span></div></>
  if (id === 'email') return <><div className="aq-bolha">{r.textoEmail}</div><div className="aq-dica">Valida o email; se estiver mal, pede outra vez.</div></>
  if (id === 'fim') return <>O lead entra no CRM com o @{r.pedirEmail ? ', o email' : ''} e a origem "Instagram · {r.nome}".</>
  const p = r.passos[Number(id.slice(6))]!
  return <div className="aq-bolha">{p.texto}{p.tipo !== 'texto' && <div className="aq-bbtn">{p.botao}</div>}</div>
}

export function AutomacoesQuadro({ regra, posicoes, sel, onSel, onMover, onAjustar, extra }: {
  regra: RegraIg
  posicoes: Posicoes
  sel: IdCartao | null
  onSel: (id: IdCartao | null) => void
  onMover: (id: IdCartao, x: number, y: number) => void
  onAjustar: () => void
  extra: ReactNode
}) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 70 })
  const [alturas, setAlturas] = useState<Record<string, number>>({})
  const refs = useRef(new Map<string, HTMLDivElement>())
  const arrasto = useRef<{ tipo: 'pan' | 'card'; id?: IdCartao; x0: number; y0: number; ox: number; oy: number; moveu: boolean } | null>(null)
  const ids = cartoes(regra)

  // os fios precisam da altura real de cada cartão
  useLayoutEffect(() => {
    const h: Record<string, number> = {}
    refs.current.forEach((el, k) => (h[k] = el.offsetHeight))
    setAlturas((a) => (Object.keys(h).length === Object.keys(a).length && Object.keys(h).every((k) => a[k] === h[k]) ? a : h))
  })

  const caixa = (id: IdCartao | 'pede-seguir'): { x: number; y: number; w: number; h: number } => {
    if (id === 'pede-seguir') return { ...pedeSeguirPos(posicaoDe(regra, posicoes, 'seguir')), w: PEDE_LARG, h: alturas['pede-seguir'] ?? 90 }
    return { ...posicaoDe(regra, posicoes, id), w: LARG, h: alturas[id] ?? 120 }
  }

  const baixo = (e: PE<HTMLDivElement>, id?: IdCartao): void => {
    if (e.button !== 0) return
    e.stopPropagation()
    const p = id ? posicaoDe(regra, posicoes, id) : pan
    arrasto.current = { tipo: id ? 'card' : 'pan', id, x0: e.clientX, y0: e.clientY, ox: p.x, oy: p.y, moveu: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const mexe = (e: PE<HTMLDivElement>): void => {
    const a = arrasto.current
    if (!a) return
    const dx = e.clientX - a.x0
    const dy = e.clientY - a.y0
    if (Math.abs(dx) + Math.abs(dy) > 3) a.moveu = true
    if (!a.moveu) return
    if (a.tipo === 'pan') setPan({ x: a.ox + dx, y: a.oy + dy })
    else if (a.id) onMover(a.id, Math.max(0, a.ox + dx / zoom), Math.max(0, a.oy + dy / zoom))
  }
  const cima = (): void => {
    const a = arrasto.current
    arrasto.current = null
    if (a && !a.moveu) onSel(a.tipo === 'card' && a.id ? a.id : null)
  }
  const zm = (d: number): void => setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, ZOOMS.indexOf(z) + d))] ?? 1)

  return (
    <div className="aq" onPointerDown={(e) => baixo(e)} onPointerMove={mexe} onPointerUp={cima} onWheel={(e) => setPan((p) => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }))}>
      <div className="aq-mundo" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
        <svg className="aq-fios" width="2400" height="2000">
          {fios(regra, sel).map((f) => (
            <path key={`${f.de}-${f.para}`} d={caminho(caixa(f.de), caixa(f.para))} fill="none" stroke={COR[f.tipo]} strokeWidth={2} strokeDasharray={f.tipo === 'tracejado' || f.tipo === 'nao' ? '5 5' : undefined} />
          ))}
        </svg>
        {ids.map((id) => {
          const p = posicaoDe(regra, posicoes, id)
          const c = cab(id, regra)
          return (
            <div
              key={id}
              ref={(el) => void (el ? refs.current.set(id, el) : refs.current.delete(id))}
              className={`aq-card ${sel === id ? 'sel' : ''}`}
              style={{ left: p.x, top: p.y, width: LARG }}
              onPointerDown={(e) => baixo(e, id)}
              role="button"
              tabIndex={0}
              aria-label={c.tit}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSel(id)}
            >
              <div className="aq-ch"><span className={`aq-ic ${c.cls}`}>{c.ico}</span>{c.tit}<small>{c.nota}</small></div>
              <div className="aq-cb">{corpo(id, regra)}</div>
            </div>
          )
        })}
        {regra.seguirObrigatorio && (
          <div className="aq-mini" ref={(el) => void (el ? refs.current.set('pede-seguir', el) : refs.current.delete('pede-seguir'))} style={{ ...pedeSeguirPos(posicaoDe(regra, posicoes, 'seguir')), width: PEDE_LARG }}>
            <RotateCcw size={12} /> <b>Pede para seguir</b>
            <div>"{regra.textoSeguir}"</div>
            <div className="aq-dica">Volta a verificar quando carrega no botão.</div>
          </div>
        )}
      </div>
      <div className="aq-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => zm(-1)} aria-label="Afastar">−</button>
        <span>{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => zm(1)} aria-label="Aproximar">+</button>
        <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 70 }); onAjustar() }}>Ajustar</button>
      </div>
      <div onPointerDown={(e) => e.stopPropagation()}>{extra}</div>
    </div>
  )
}
