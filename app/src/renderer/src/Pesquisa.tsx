import { useEffect, useRef, useState } from 'react'
import { BookmarkPlus, Plus, Square, Trash2, Zap } from 'lucide-react'
import type { Conversa, MensagemPesquisa } from '../../shared/pesquisa'
import { copiar, msgErro } from './ConteudoUI'
import { MarkdownSeguro as Markdown } from './MarkdownSeguro'

/** Elite Ecosystem, Conteúdo → Pesquisa: chat que pesquisa na web e lê qualquer site com o browser Obscura. */

const nomeFerr = (n: string): string => {
  const f = n.replace(/^mcp__obscura__browser_/, '').replace(/^mcp__\w+__/, '')
  return ({ WebSearch: 'Pesquisou na web', WebFetch: 'Leu uma página', navigate: 'Abriu uma página', markdown: 'Leu o conteúdo', snapshot: 'Viu a página', links: 'Leu os links', search: 'Procurou na página', click: 'Clicou', scroll: 'Desceu na página' } as Record<string, string>)[f] ?? f.replace(/_/g, ' ')
}
const resumoFerr = (fs: string[]): string => {
  const paginas = fs.filter((f) => /navigate|WebFetch/.test(f)).length
  const pesq = fs.filter((f) => f === 'WebSearch').length
  return [pesq ? `${pesq} pesquisa${pesq > 1 ? 's' : ''}` : '', paginas ? `${paginas} página${paginas > 1 ? 's' : ''} aberta${paginas > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')
}
const dominio = (u: string): string => {
  try {
    return new URL(u).hostname.replace(/^www\./, '')
  } catch {
    return u.slice(0, 40)
  }
}

const SUGESTOES = [
  'Que anúncios de imobiliário estão a correr agora em Portugal na Biblioteca de Anúncios da Meta e que hooks usam?',
  'Quais são os consultores imobiliários com mais seguidores no Instagram em Lisboa e que tipo de conteúdo publicam?',
  'Que tendências de reels estão a funcionar este mês para marcas pessoais?',
]

export function Pesquisa({ onMandarHooks }: { onMandarHooks: (texto: string) => void }) {
  const [conversas, setConversas] = useState<Conversa[]>([])
  const [conversa, setConversa] = useState<string>('')
  const [msgs, setMsgs] = useState<MensagemPesquisa[]>([])
  const [texto, setTexto] = useState('')
  const [aResponder, setAResponder] = useState(false)
  const [stream, setStream] = useState('')
  const [passos, setPassos] = useState<string[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [pronta, setPronta] = useState<{ claude: boolean; obscura: boolean } | null>(null)
  const fim = useRef<HTMLDivElement>(null)
  const conversaRef = useRef('')
  conversaRef.current = conversa

  const lerConversas = (): void => void window.api.pesquisa.conversas().then(setConversas).catch(() => {})
  useEffect(() => {
    lerConversas()
    window.api.pesquisa.pronta().then(setPronta).catch(() => {})
    return window.api.pesquisa.aoEvento((e) => {
      if (e.conversa !== conversaRef.current) return
      if (e.tipo === 'texto') setStream((s) => s + e.texto)
      else if (e.tipo === 'ferramenta') setPassos((p) => [...p, e.nome])
      else {
        setAResponder(false)
        setStream('')
        setPassos([])
        if (e.mensagem) setMsgs((m) => [...m, e.mensagem!])
        if (e.erro && !e.mensagem) setErro(e.erro)
        lerConversas()
      }
    })
  }, [])
  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' })
  }, [msgs, stream, passos])

  const abrir = async (id: string): Promise<void> => {
    setConversa(id)
    setErro(null)
    setMsgs(id ? await window.api.pesquisa.mensagens(id) : [])
  }
  const enviar = async (t = texto): Promise<void> => {
    const q = t.trim()
    if (q.length < 2 || aResponder) return
    setErro(null)
    setInfo(null)
    setTexto('')
    setAResponder(true)
    setStream('')
    setPassos([])
    const temp: MensagemPesquisa = { id: -Date.now(), conversa, papel: 'user', texto: q, ferramentas: [], fontes: [], custoUsd: null, criadoEm: '' }
    setMsgs((m) => [...m, temp])
    const r = await window.api.pesquisa.enviar(conversa, q).catch((e) => ({ ok: false, erro: msgErro(e), conversa: undefined }))
    if (!r.ok) {
      setAResponder(false)
      setErro(r.erro ?? 'Falhou.')
      setMsgs((m) => m.filter((x) => x.id !== temp.id))
      setTexto(q)
      return
    }
    if (r.conversa && r.conversa !== conversa) {
      conversaRef.current = r.conversa
      setConversa(r.conversa)
    }
  }
  const guardar = async (m: MensagemPesquisa): Promise<void> => {
    try {
      setInfo(`Guardado em ${await window.api.pesquisa.guardarNoVault(m.id)}`)
    } catch (e) {
      setErro(msgErro(e))
    }
  }
  const apagar = async (): Promise<void> => {
    if (!conversa) return
    await window.api.pesquisa.apagar(conversa).catch(() => {})
    void abrir('')
    lerConversas()
  }

  return (
    <div className="pad wide cnt pq">
      <header className="tend-h">
        <div>
          <h1>Pesquisa</h1>
          <p className="mut">Pergunta qualquer coisa. Pesquisa na web, lê sites e redes com o browser Obscura e mostra as fontes.</p>
        </div>
        <div className="row pq-topo">
          {pronta && <span className={`chip ${pronta.obscura ? 'ok' : ''}`}>{pronta.obscura ? 'Obscura ligado' : 'Obscura em falta'}</span>}
          {conversas.length > 0 && (
            <select className="inp sm" value={conversa} onChange={(e) => void abrir(e.target.value)} aria-label="Conversas">
              <option value="">Nova conversa</option>
              {conversas.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
            </select>
          )}
          <button type="button" className="btn" onClick={() => void abrir('')}><Plus size={15} /> Nova</button>
          {conversa && <button type="button" className="icobtn" aria-label="Apagar conversa" onClick={() => void apagar()}><Trash2 size={15} /></button>}
        </div>
      </header>

      {pronta && !pronta.claude && <p className="err">O Claude Code não foi encontrado neste PC: a Pesquisa precisa dele.</p>}

      <div className="pq-chat" aria-live="polite">
        {msgs.length === 0 && !aResponder && (
          <div className="pq-vazio">
            <p className="mut">Experimenta:</p>
            {SUGESTOES.map((s) => <button key={s} type="button" className="chip-btn" onClick={() => void enviar(s)}>{s}</button>)}
          </div>
        )}
        {msgs.map((m) =>
          m.papel === 'user' ? (
            <div key={m.id} className="pq-msg eu">{m.texto}</div>
          ) : (
            <article key={m.id} className="pq-msg ia">
              {m.ferramentas.length > 0 && <div className="pq-ferr">✓ {resumoFerr(m.ferramentas) || `${m.ferramentas.length} passos`}</div>}
              <Markdown texto={m.texto} />
              {m.fontes.length > 0 && (
                <div className="pq-fontes">
                  {m.fontes.slice(0, 8).map((f) => <a key={f} href={f} target="_blank" rel="noreferrer" className="chip">{dominio(f)}</a>)}
                  {m.fontes.length > 8 && <span className="chip">+{m.fontes.length - 8}</span>}
                </div>
              )}
              <div className="row pq-acoes">
                <button type="button" className="btn sm" onClick={() => void guardar(m)}><BookmarkPlus size={14} /> Guardar no vault</button>
                <button type="button" className="btn sm" onClick={() => onMandarHooks(m.texto)}><Zap size={14} /> Fazer guião disto</button>
                <button type="button" className="btn sm" onClick={() => void copiar(m.texto)}>Copiar</button>
                {m.custoUsd !== null && <span className="mut small">{m.custoUsd.toFixed(3)} USD</span>}
              </div>
            </article>
          ),
        )}
        {aResponder && (
          <article className="pq-msg ia">
            <div className="pq-ferr">{passos.length ? passos.slice(-4).map(nomeFerr).join(' · ') : 'A pensar…'}</div>
            {stream ? <Markdown texto={stream} /> : <div className="pq-pontos" aria-label="A responder"><i /><i /><i /></div>}
          </article>
        )}
        <div ref={fim} />
      </div>

      {erro && <p className="err" role="alert">{erro}</p>}
      {info && <p className="mut small" role="status">{info}</p>}

      <div className="pq-input">
        <textarea
          className="inp"
          rows={1}
          maxLength={4000}
          placeholder="Pergunta ou cola um link…"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              void enviar()
            }
          }}
        />
        {aResponder
          ? <button type="button" className="btn big" onClick={() => void window.api.pesquisa.parar()}><Square size={14} /> Parar</button>
          : <button type="button" className="btn pri big" disabled={texto.trim().length < 2} onClick={() => void enviar()}>Pesquisar</button>}
      </div>
    </div>
  )
}
