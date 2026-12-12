import { useEffect, useRef, useState } from 'react'
import { Brain, MessageCircle, RotateCcw, Send, Trash2 } from 'lucide-react'
import type { EstadoCerebroUI, MapaCerebro } from '../../shared/cerebro'
import { Cerebro3D } from './cerebro3d/Cerebro3D'

/**
 * IAs > Cérebro (12/12/2026): o Claude do plano Max com as skills e o MCP da Ecosystem.
 * Fala aqui e na conversa "Mensagem para mim" do WhatsApp; aprende instintos (memória ao estilo ECC).
 */

const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const hora = (ms: number): string => new Date(ms).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

export function IACerebro() {
  const [e, setE] = useState<EstadoCerebroUI | null>(null)
  const [texto, setTexto] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const fim = useRef<HTMLDivElement>(null)
  const [vista, setVista] = useState<'3d' | 'conversa'>('3d')
  const [mapa, setMapa] = useState<MapaCerebro | null>(null)
  const nInstintos = e?.instintos.length ?? -1
  // o mapa só muda quando o Cérebro aprende ou esquece um instinto
  useEffect(() => {
    if (nInstintos < 0) return
    window.api.cerebro.mapa().then(setMapa).catch((x) => setErro(msg(x)))
  }, [nInstintos])

  useEffect(() => {
    const ler = (): void => void window.api.cerebro.estado().then(setE).catch((x) => setErro(msg(x)))
    ler()
    return window.api.cerebro.aoEvento(ler)
  }, [])
  useEffect(() => fim.current?.scrollIntoView({ block: 'end' }), [e?.conversa.length, e?.aPensar])

  const enviar = (): void => {
    const t = texto.trim()
    if (!t) return
    setTexto('')
    setErro(null)
    window.api.cerebro.perguntar(t).catch((x) => setErro(msg(x)))
  }
  const acao = (p: Promise<EstadoCerebroUI>): void => void p.then(setE).catch((x) => setErro(msg(x)))

  if (!e) return <p className="mut pad"><span className="spin" /> A abrir o Cérebro…</p>
  const wa = !e.config.whatsapp ? { cls: '', txt: 'WhatsApp desligado' } : e.whatsapp.ligado ? { cls: 's-done', txt: 'WhatsApp ligado' } : { cls: 's-error', txt: e.whatsapp.erro ?? 'A ligar ao WhatsApp…' }

  const abas = (
    <div className="cb-vistas" role="tablist" aria-label="Vista">
      <button type="button" role="tab" aria-selected={vista === '3d'} onClick={() => setVista('3d')}>Cérebro 3D</button>
      <button type="button" role="tab" aria-selected={vista === 'conversa'} onClick={() => setVista('conversa')}>Conversa</button>
    </div>
  )

  if (vista === '3d') {
    const ult = [...e.conversa].reverse().find((m) => m.de !== 'gui')
    return (
      <div className="cb-palco">
        <Cerebro3D
          mapa={mapa}
          aPensar={e.aPensar}
          instintos={e.instintos}
          onApagarInstinto={(id) => acao(window.api.cerebro.apagarInstinto(id))}
          whatsapp={{ texto: wa.txt, ligado: wa.cls === 's-done' }}
          uso={{ hoje: e.usoHoje, teto: e.config.teto }}
          topo={abas}
        >
          {e.aPensar ? (
            <p className="cb-ultima"><span className="ia-dot s-working" /> A pensar…</p>
          ) : ult ? (
            <button type="button" className="cb-ultima" onClick={() => setVista('conversa')} title="Abrir a conversa">
              <b>Cérebro:</b> {ult.texto.length > 240 ? `${ult.texto.slice(0, 240)}…` : ult.texto}
              <span className="cb-abrir">Abrir conversa</span>
            </button>
          ) : null}
          {erro && <p className="err cb-err" role="alert">{erro}</p>}
          <form
            className="cb-barra"
            onSubmit={(ev) => {
              ev.preventDefault()
              enviar()
            }}
          >
            <MessageCircle size={16} aria-hidden />
            <input aria-label="Pergunta ao Cérebro" placeholder="Pergunta ao Cérebro…" maxLength={4000} value={texto} onChange={(ev) => setTexto(ev.target.value)} />
            <button type="submit" className="cb-enviar" disabled={!texto.trim()} aria-label="Enviar"><Send size={15} /></button>
          </form>
        </Cerebro3D>
      </div>
    )
  }

  return (
    <div className="ia-cmd cb">
      <section className="ia-main">
        <header className="ia-h">
          <h1><Brain size={18} /> Cérebro</h1>
          {abas}
          <span className="ia-est"><span className={`ia-dot ${wa.cls}`} />{wa.txt}</span>
        </header>
        <div className="ia-conversa" aria-live="polite">
          {e.conversa.length === 0 && (
            <div className="ia-vazio mut">
              <p>Pergunta o que quiseres: leads, Inbox, vídeos, ideias. Usa todas as skills e lembra-se do que aprende.</p>
              <p>No telemóvel: escreve na conversa <b>Mensagem para mim</b> do WhatsApp. Só essa conversa é lida.</p>
            </div>
          )}
          {e.conversa.map((m) => (
            <div key={m.id} className={`ia-msg ${m.de === 'gui' ? 'eu' : 'ia'} ${m.erro ? 'cb-erro' : ''}`}>
              <span className="ia-k">
                {m.de === 'gui' ? 'Tu' : 'Cérebro'}
                {m.origem === 'whatsapp' && <MessageCircle size={12} aria-label="WhatsApp" />}
                <span className="mut">{hora(m.em)}{m.ms ? ` · ${(m.ms / 1000).toFixed(0)} s` : ''}</span>
              </span>
              <p>{m.texto}</p>
            </div>
          ))}
          {e.aPensar && <p className="ia-est"><span className="ia-dot s-working" /> A pensar…</p>}
          <div ref={fim} />
        </div>
        <div className="ia-compor">
          {erro && <p className="err" role="alert">{erro}</p>}
          <div className="ia-caixa">
            <textarea
              aria-label="Pergunta ao Cérebro"
              placeholder="Pergunta ao Cérebro…"
              maxLength={4000}
              value={texto}
              onChange={(ev) => setTexto(ev.target.value)}
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && !ev.shiftKey) {
                  ev.preventDefault()
                  enviar()
                }
              }}
            />
            <button type="button" className="btn pri ia-enviar" onClick={enviar} disabled={!texto.trim()} aria-label="Enviar"><Send size={15} /></button>
          </div>
          <p className="mut small">Hoje: {e.usoHoje} de {e.config.teto} mensagens. Só leitura: não envia a clientes nem mexe em ficheiros.</p>
        </div>
      </section>

      <aside className="cb-lado">
        <section>
          <h2>Ligações</h2>
          <label className="cb-linha">
            <input type="checkbox" checked={e.config.whatsapp} onChange={(ev) => acao(window.api.cerebro.config({ whatsapp: ev.target.checked }))} />
            Responder no WhatsApp (Mensagem para mim)
          </label>
          <div className="cb-linha">
            <span>Modelo</span>
            <div className="seg" role="radiogroup" aria-label="Modelo">
              {(['sonnet', 'opus'] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={e.config.modelo === m} className={e.config.modelo === m ? 'on' : ''} onClick={() => acao(window.api.cerebro.config({ modelo: m }))}>
                  {m === 'sonnet' ? 'Sonnet' : 'Opus'}
                </button>
              ))}
            </div>
          </div>
          <label className="cb-linha">
            <span>Teto por dia</span>
            <input className="inp cb-num" type="number" min={5} max={500} value={e.config.teto} onChange={(ev) => acao(window.api.cerebro.config({ teto: Number(ev.target.value) }))} />
          </label>
          <button type="button" className="btn" onClick={() => acao(window.api.cerebro.novaConversa())}><RotateCcw size={14} /> Nova conversa</button>
        </section>
        <section>
          <h2>Memória <span className="mut">({e.instintos.length})</span></h2>
          {e.instintos.length === 0 && <p className="mut small">Ainda não aprendeu nada. Vai guardando preferências e decisões à medida que falas com ele.</p>}
          <ul className="cb-mem">
            {e.instintos.map((i) => (
              <li key={i.id}>
                <span className="cb-conf" title="Confiança">{Math.round(i.confianca * 100)}%</span>
                <span className="cb-mem-t">{i.texto}</span>
                <button type="button" className="btn ghost cb-x" aria-label={`Apagar: ${i.texto}`} onClick={() => acao(window.api.cerebro.apagarInstinto(i.id))}><Trash2 size={13} /></button>
              </li>
            ))}
          </ul>
        </section>
        {e.resumos.length > 0 && (
          <section>
            <h2>Dias anteriores</h2>
            {e.resumos.slice(0, 7).map((r) => (
              <details key={r.dia} className="cb-dia">
                <summary>{r.dia}</summary>
                <p>{r.texto}</p>
              </details>
            ))}
          </section>
        )}
      </aside>
    </div>
  )
}
