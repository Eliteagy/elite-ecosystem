// Referencias: prototipo aprovado prototipo/v2/adscaleai-v2.html (painel .chat, chips, cartoes .act, sugestoes)
// e os modos do Claude Code (Shift+Tab cicla Ask / Accept edits / Bypass, etiqueta sempre visivel).
import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, ShieldAlert, Square, X } from 'lucide-react'
import type { Cartao, ContextoCopiloto, EventoCopiloto, MensagemCopiloto, ModoCopiloto } from '../../shared/copiloto'
import { MODOS, proximoModo } from '../../shared/copiloto'
import { camposPorOmissao, modeloPorId } from '../../shared/criativos/templates'
import type { Criativo } from '../../shared/tipos'
import { Previa } from './Criativos'
import { useT } from './i18n'
import { Markdown } from './Markdown'

type Vivo =
  | { k: 'user'; texto: string }
  | { k: 'texto'; texto: string }
  | { k: 'cartao'; cartao: Cartao }
  | { k: 'confirmar'; id: string; ferramenta: string; resumo: string }
  | { k: 'limite'; gasto: number; limite: number; texto: string }

const SUG: Record<string, string[]> = {
  review: ['cp.sug.review.1', 'cp.sug.review.2', 'cp.sug.review.3'],
  ads: ['cp.sug.ads.1', 'cp.sug.ads.2', 'cp.sug.ads.3'],
  create: ['cp.sug.create.1', 'cp.sug.create.2', 'cp.sug.create.3'],
}
const SUG_OUTRO = ['cp.sug.other.1', 'cp.sug.other.2', 'cp.sug.other.3']

function Mini({ id, onAbrir }: { id: number; onAbrir: (id: number) => void }) {
  const [c, setC] = useState<Criativo | null>(null)
  useEffect(() => {
    let vivo = true
    window.api.criativos.get(id).then((x) => vivo && setC(x)).catch(() => undefined)
    return () => {
      vivo = false
    }
  }, [id])
  const m = c ? modeloPorId(c.modelo) : undefined
  return (
    <button type="button" className="cp-act" data-cp-item={id} onClick={() => onAbrir(id)}>
      <span className="cp-th">{c && m ? <Previa modelo={m} campos={{ ...camposPorOmissao(m), ...c.campos }} formato={c.formato} fotoLargura={120} /> : null}</span>
      <span className="cp-it">
        <b className="mono">{c?.codigo ?? `#${id}`}</b>
        <span>{m?.nome ?? c?.modelo ?? ''}{c ? ` · ${c.formato}` : ''}</span>
      </span>
    </button>
  )
}

function CartaoUi({ c, onAbrir }: { c: Cartao; onAbrir: (id: number) => void }) {
  const { t } = useT()
  const bloqueado = c.titulo === 'Blocked'
  return (
    <div className={`cp-card ${bloqueado ? 'blk' : ''}`} data-cp-card={c.ferramenta}>
      <div className="cp-card-h">
        {bloqueado ? <ShieldAlert size={13} /> : <Check size={13} />}
        <b>{bloqueado ? t('cp.blocked') : c.titulo}</b>
        <span className="mono muted">{c.ferramenta}</span>
      </div>
      {c.itens.slice(0, 6).map((it) => (
        <Mini key={it.id} id={it.id} onAbrir={onAbrir} />
      ))}
      {c.itens.length > 6 && <div className="muted">+{c.itens.length - 6}</div>}
      {c.nota && <div className="cp-nota">{c.nota}</div>}
    </div>
  )
}

function ConfirmUi({ id, resumo, estado, onDecide }: { id: string; resumo: string; estado: string; onDecide: (id: string, aprovar: boolean) => void }) {
  const { t } = useT()
  const pend = estado === 'pending'
  return (
    <div className={`cp-conf ${pend ? 'pend' : ''}`} data-cp-confirm={id} data-estado={estado}>
      <div className="cp-card-h">
        <ShieldAlert size={13} />
        <b>{t('cp.confirmTitle')}</b>
      </div>
      <div className="cp-conf-b">{resumo}</div>
      {pend ? (
        <div className="cp-conf-a">
          <button type="button" className="btn pri sm" data-cp-ok={id} onClick={() => onDecide(id, true)}>{t('cp.approve')}</button>
          <button type="button" className="btn sm" data-cp-no={id} onClick={() => onDecide(id, false)}>{t('cp.decline')}</button>
        </div>
      ) : (
        <div className="muted">{t(`cp.st.${estado}`)}</div>
      )}
    </div>
  )
}

export function Copiloto({ aberto, onFechar, espacoId, espacoNome, tela, nomeTela, criativoAtual, onAbrirCriativo, onNavegar, onMudou }: {
  aberto: boolean
  onFechar: () => void
  espacoId: number
  espacoNome: string
  tela: string
  nomeTela: string
  criativoAtual: Criativo | null
  onAbrirCriativo: (id: number) => void
  onNavegar: (tela: string, id: number | null) => void
  onMudou: () => void
}) {
  const { t } = useT()
  const [modo, setModo] = useState<ModoCopiloto>('ask')
  const [msgs, setMsgs] = useState<MensagemCopiloto[]>([])
  const [vivo, setVivo] = useState<Vivo[]>([])
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const fim = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLTextAreaElement>(null)
  const espRef = useRef(espacoId)
  espRef.current = espacoId

  const recarregar = useCallback(async (): Promise<void> => {
    setMsgs(await window.api.copiloto.mensagens(espRef.current))
  }, [])
  useEffect(() => {
    window.api.copiloto.modo().then(setModo).catch(() => undefined)
  }, [])
  // conversa por espaco: trocar de espaco troca de conversa
  useEffect(() => {
    setVivo([])
    setMsgs([])
    recarregar().catch(() => undefined)
  }, [espacoId, recarregar])

  useEffect(() => {
    return window.api.copiloto.aoEvento((e: EventoCopiloto) => {
      if (e.tipo === 'texto') setVivo((v) => (v.at(-1)?.k === 'texto' ? [...v.slice(0, -1), { k: 'texto', texto: (v.at(-1) as { texto: string }).texto + e.texto }] : [...v, { k: 'texto', texto: e.texto }]))
      else if (e.tipo === 'cartao') {
        setVivo((v) => [...v, { k: 'cartao', cartao: e.cartao }])
        onMudou()
      } else if (e.tipo === 'confirmar') setVivo((v) => [...v, { k: 'confirmar', id: e.id, ferramenta: e.ferramenta, resumo: e.resumo }])
      else if (e.tipo === 'limite') setVivo((v) => [...v, { k: 'limite', gasto: e.gasto, limite: e.limite, texto: '' }])
      else if (e.tipo === 'confirmado') {
        setVivo((v) => v.filter((x) => x.k !== 'confirmar' || x.id !== e.id))
        recarregar().catch(() => undefined)
        onMudou()
      } else if (e.tipo === 'navegar') onNavegar(e.tela, e.id)
      else if (e.tipo === 'fim') {
        setOcupado(false)
        setVivo((v) => v.filter((x) => x.k === 'limite'))
        recarregar().catch(() => undefined)
        onMudou()
      }
    })
  }, [recarregar, onMudou, onNavegar])

  const girar = useCallback((): void => {
    setModo((m) => {
      const n = proximoModo(m)
      window.api.copiloto.definirModo(n).catch(() => undefined)
      return n
    })
  }, [])
  useEffect(() => {
    if (!aberto) return
    const h = (e: KeyboardEvent): void => {
      if (e.key === 'Tab' && e.shiftKey) {
        e.preventDefault()
        girar()
      }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [aberto, girar])
  useEffect(() => {
    if (aberto) entrada.current?.focus()
  }, [aberto])
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' })
  }, [msgs, vivo])

  const contexto = (): ContextoCopiloto => ({
    espacoId,
    espaco: espacoNome,
    tela,
    criativoId: criativoAtual?.id ?? null,
    criativoCodigo: criativoAtual?.codigo ?? null,
    modelo: criativoAtual?.modelo ?? null,
  })
  const enviar = async (pedido: string, aprovarLimite = false): Promise<void> => {
    const q = pedido.trim()
    if (!q || ocupado) return
    setOcupado(true)
    setTexto('')
    setVivo((v) => [...v.filter((x) => x.k !== 'limite'), { k: 'user', texto: q }])
    const r = await window.api.copiloto.enviar(q, contexto(), aprovarLimite)
    if (!r.ok && r.erro === 'limit') setVivo((v) => v.filter((x) => x.k !== 'user').map((x) => (x.k === 'limite' ? { ...x, texto: q } : x)))
    if (!r.ok) setOcupado(false)
  }
  const decidir = (id: string, aprovar: boolean): void => {
    window.api.copiloto.confirmar(id, aprovar).then(() => recarregar()).catch(() => undefined)
  }

  const sug = (SUG[tela] ?? SUG_OUTRO).map((k) => t(k))
  const linhaCusto = (m: MensagemCopiloto): string | null =>
    m.papel !== 'assistant' || (m.custoUsd === null && m.tokens === null) ? null : m.custoUsd === null ? t('cp.costNone') : t('cp.cost', { usd: m.custoUsd.toFixed(3), n: (m.tokens ?? 0).toLocaleString('en-GB') })

  if (!aberto) return null
  return (
    <aside className="chat" id="chat" aria-label={t('cp.title')}>
      <div className="ch">
        <span className="dot" style={{ background: 'var(--signal)' }} />
        <b>{t('cp.title')}</b>
        <span className="cp-sub">{t('cp.sub')}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn sm" data-cp-close aria-label={t('cp.close')} onClick={onFechar}><X size={14} /></button>
      </div>
      <div className="cp-mode" role="group" aria-label={t('cp.modeSwitch')}>
        {MODOS.map((m) => (
          <button key={m} type="button" className={`cp-m ${modo === m ? 'on' : ''} ${m}`} data-cp-mode={m} aria-pressed={modo === m} title={t(`cp.modeDesc.${m}`)} onClick={() => { setModo(m); window.api.copiloto.definirModo(m).catch(() => undefined) }}>
            {t(`cp.mode.${m}`)}
          </button>
        ))}
        <span className="kbd" title={t('cp.modeSwitch')}>Shift+Tab</span>
      </div>
      <div className="cp-moded" data-cp-modedesc>{t(`cp.modeDesc.${modo}`)}</div>
      <div className="ctx" aria-label={t('cp.ctxLabel')}>
        <span className="chip" data-cp-chip="space">{espacoNome}</span>
        <span className="chip" data-cp-chip="screen">{nomeTela}</span>
        <span className="chip" data-cp-chip="ad">{criativoAtual ? `${criativoAtual.codigo} · ${criativoAtual.modelo}` : t('cp.chipNone')}</span>
      </div>
      <div className="msgs">
        {msgs.length === 0 && vivo.length === 0 && <p className="muted cp-empty">{t('cp.empty')}</p>}
        {msgs.map((m) => {
          if (m.papel === 'user') return <div key={m.id} className="m-u">{m.conteudo}</div>
          if (m.papel === 'card' && m.extra) return <CartaoUi key={m.id} c={JSON.parse(m.extra) as Cartao} onAbrir={onAbrirCriativo} />
          if (m.papel === 'confirm' && m.extra) {
            const x = JSON.parse(m.extra) as { id: string; resumo: string; estado: string }
            return <ConfirmUi key={m.id} id={x.id} resumo={x.resumo} estado={x.estado} onDecide={decidir} />
          }
          const lc = linhaCusto(m)
          return (
            <div key={m.id} className="m-a">
              {m.conteudo && <div className="cp-txt"><Markdown texto={m.conteudo} /></div>}
              {lc && <div className="cp-cost mono" data-cp-cost>{lc}</div>}
            </div>
          )
        })}
        {vivo.map((v, i) =>
          v.k === 'user' ? <div key={i} className="m-u">{v.texto}</div>
          : v.k === 'texto' ? <div key={i} className="m-a"><div className="cp-txt"><Markdown texto={v.texto} /></div></div>
          : v.k === 'cartao' ? <CartaoUi key={i} c={v.cartao} onAbrir={onAbrirCriativo} />
          : v.k === 'confirmar' ? <ConfirmUi key={i} id={v.id} resumo={v.resumo} estado="pending" onDecide={decidir} />
          : (
            <div key={i} className="cp-conf pend" data-cp-limit>
              <div className="cp-card-h"><ShieldAlert size={13} /><b>{t('cp.limitTitle')}</b></div>
              <div className="cp-conf-b">{t('cp.limitBody', { gasto: v.gasto.toFixed(2), limite: v.limite.toFixed(2) })}</div>
              <div className="cp-conf-a">
                <button type="button" className="btn pri sm" onClick={() => void enviar(v.texto, true)}>{t('cp.limitGo')}</button>
                <button type="button" className="btn sm" onClick={() => setVivo((x) => x.filter((y) => y.k !== 'limite'))}>{t('cp.decline')}</button>
              </div>
            </div>
          ),
        )}
        {ocupado && vivo.at(-1)?.k !== 'texto' && <div className="muted cp-think">{t('cp.thinking')}</div>}
        <div ref={fim} />
      </div>
      <div className="sugg">
        {sug.map((s) => (
          <button key={s} type="button" className="chip" data-cp-sug onClick={() => void enviar(s)}>{s}</button>
        ))}
      </div>
      <form className="cp-inp" onSubmit={(e) => { e.preventDefault(); void enviar(texto) }}>
        <label htmlFor="cp-in" style={{ position: 'absolute', left: -9999 }}>{t('cp.title')}</label>
        <textarea
          id="cp-in"
          ref={entrada}
          value={texto}
          placeholder={t('cp.placeholder')}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void enviar(texto)
            }
          }}
        />
        <div className="row">
          <span>{t('cp.seesYou')}</span>
          <span style={{ flex: 1 }} />
          {ocupado ? (
            <button type="button" className="btn sm" data-cp-stop onClick={() => void window.api.copiloto.parar()}><Square size={12} />{t('cp.stop')}</button>
          ) : (
            <button type="submit" className="btn pri sm" data-cp-send disabled={!texto.trim()}><ArrowUp size={13} />{t('cp.send')}</button>
          )}
        </div>
      </form>
    </aside>
  )
}
