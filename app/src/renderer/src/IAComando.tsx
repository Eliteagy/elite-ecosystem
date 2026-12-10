import { useCallback, useEffect, useRef, useState } from 'react'
import { Bot, Check, Columns3, Copy, FileText, Folder, Lock, LockOpen, Mic, Send, Square, X } from 'lucide-react'
import type { AgenteAtivo, EstadoComando, ModoIA, OrdemIA, PassoIA, TrabalhadorIA } from '../../shared/ia'
import { MarkdownSeguro } from './MarkdownSeguro'

/**
 * Elite Ecosystem, IA → Comando e 4 IAs (fase 2, 10/12/2026; mock A em design/ia/).
 * O Diretor IA do Agent Floor divide a ordem por GPT, Gemini, DeepSeek, Claude e os agentes;
 * em "4 IAs" as quatro respondem à mesma ordem, lado a lado. Tudo passa pelo main (window.api.ia).
 * O texto das IAs é não confiável: só é mostrado como texto (MarkdownSeguro, sem innerHTML).
 */

const ATIVA = new Set<OrdemIA['phase']>(['planning', 'working', 'synth'])
const QUATRO = ['gpt', 'gemini', 'deepseek', 'claude']
const ESTADO_PASSO: Record<PassoIA['status'], string> = { queued: 'na fila', working: 'a trabalhar', done: 'feito', error: 'falhou', cancelled: 'cancelado' }
const ESTADO_AGENTE: Record<string, string> = { working: 'a trabalhar', waiting: 'à espera', idle: 'parado', done: 'feito' }
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const nomeBase = (p: string): string => p.split(/[\\/]/).filter(Boolean).pop() ?? p

function duracao(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`
}

function fase(r: OrdemIA, agora: number): string {
  const t = duracao((r.endedAt ?? agora) - r.startedAt)
  switch (r.phase) {
    case 'planning': return `O Diretor está a dividir a ordem… ${t}`
    case 'working': return `A equipa está a trabalhar… ${t}`
    case 'synth': return `O Diretor está a juntar as respostas… ${t}`
    case 'done': return `Feito em ${t}`
    case 'cancelled': return 'Cancelado'
    default: return r.error || 'Falhou'
  }
}

function Ponto({ estado }: { estado: string }) {
  return <span className={`ia-dot s-${estado}`} aria-hidden="true" />
}

function Copiar({ texto }: { texto: string }) {
  const [ok, setOk] = useState(false)
  return (
    <button type="button" className="icobtn" aria-label="Copiar" title="Copiar" onClick={() => void navigator.clipboard.writeText(texto).then(() => { setOk(true); setTimeout(() => setOk(false), 1500) })}>
      {ok ? <Check size={14} /> : <Copy size={14} />}
    </button>
  )
}

/** Microfone: grava aqui, transcreve no PC (Whisper do Agent Floor) e junta o texto à caixa. */
function useMicrofone(onTexto: (t: string) => void, onAviso: (t: string, erro?: boolean) => void) {
  const rec = useRef<MediaRecorder | null>(null)
  const [aGravar, setAGravar] = useState(false)
  const [aTranscrever, setATranscrever] = useState(false)
  const alternar = async (): Promise<void> => {
    if (rec.current) return rec.current.stop()
    if (aTranscrever) return
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch {
      return onAviso('Sem acesso ao microfone. Verifica as permissões do Windows.', true)
    }
    const tipo = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : ''
    const r = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined)
    const partes: Blob[] = []
    const limite = setTimeout(() => r.state === 'recording' && r.stop(), 180_000)
    r.ondataavailable = (e) => e.data.size && partes.push(e.data)
    r.onstop = async () => {
      clearTimeout(limite)
      stream.getTracks().forEach((t) => t.stop())
      rec.current = null
      setAGravar(false)
      const blob = new Blob(partes, { type: r.mimeType || 'audio/webm' })
      if (blob.size < 2000) return onAviso('Não apanhei nada. Tenta outra vez.')
      setATranscrever(true)
      onAviso('A transcrever no teu PC…')
      try {
        const b = new Uint8Array(await blob.arrayBuffer())
        let bin = ''
        for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000))
        const { text } = await window.api.ia.transcrever(btoa(bin))
        const t = String(text ?? '').trim()
        if (!t) throw new Error('Não percebi nada. Tenta outra vez, mais perto do microfone.')
        onTexto(t)
        onAviso('Revê o texto e carrega Enter para enviar.')
      } catch (x) {
        onAviso(msg(x), true)
      } finally {
        setATranscrever(false)
      }
    }
    rec.current = r
    r.start(250)
    setAGravar(true)
    onAviso('A ouvir… carrega outra vez no microfone para terminar.')
  }
  return { aGravar, aTranscrever, alternar }
}

export function IAComando({ modoInicial }: { modoInicial: ModoIA }) {
  const [estado, setEstado] = useState<EstadoComando | null>(null)
  const [semLigacao, setSemLigacao] = useState(false)
  const [modo, setModo] = useState<ModoIA>(modoInicial)
  const [escolhidos, setEscolhidos] = useState<Set<string>>(new Set())
  const [verAgentes, setVerAgentes] = useState(false)
  const [texto, setTexto] = useState('')
  const [anexos, setAnexos] = useState<string[]>([])
  const [total, setTotal] = useState(false)
  const [aEnviar, setAEnviar] = useState(false)
  const [aviso, setAviso] = useState<{ t: string; erro?: boolean } | null>(null)
  const [agentes, setAgentes] = useState<AgenteAtivo[]>([])
  const [abertos, setAbertos] = useState<Set<number>>(new Set())
  const [agora, setAgora] = useState(Date.now())
  const caixa = useRef<HTMLTextAreaElement>(null)

  const run = estado?.run ?? null
  const trabalhadores = estado?.workers ?? []
  const aCorrer = !!run && ATIVA.has(run.phase)
  const modelos = trabalhadores.filter((w) => w.kind !== 'agent')
  const agentesClaude = trabalhadores.filter((w) => w.kind === 'agent')

  const atualizar = useCallback(async () => {
    try {
      setEstado(await window.api.ia.comando())
      setSemLigacao(false)
    } catch {
      setSemLigacao(true)
    }
    window.api.ia.agentes().then(setAgentes).catch(() => {})
  }, [])

  useEffect(() => {
    void atualizar()
    void window.api.ia.comandoAquecer()
    caixa.current?.focus()
  }, [atualizar])
  // Com uma ordem a correr: a cada 1,2 s; parado: a cada 15 s (como no Agent Floor).
  useEffect(() => {
    const id = setInterval(() => void atualizar(), aCorrer ? 1200 : 15000)
    return () => clearInterval(id)
  }, [aCorrer, atualizar])
  useEffect(() => {
    if (!aCorrer) return
    const id = setInterval(() => setAgora(Date.now()), 1000)
    return () => clearInterval(id)
  }, [aCorrer])

  // Mudar de modo: em "4 IAs" ficam escolhidas as quatro por defeito; no Diretor, ninguém (o Diretor escolhe).
  useEffect(() => setModo(modoInicial), [modoInicial])
  useEffect(() => {
    setEscolhidos(modo === 'comparar' ? new Set(QUATRO.filter((id) => !modelos.length || modelos.some((w) => w.id === id))) : new Set())
    setVerAgentes(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, modelos.length])

  const alternar = (id: string): void =>
    setEscolhidos((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const mic = useMicrofone(
    (t) => setTexto((x) => (x.trim() ? `${x.trim()} ${t}` : t)),
    (t, erro) => setAviso({ t, ...(erro ? { erro } : {}) }),
  )

  const enviar = async (): Promise<void> => {
    const t = texto.trim()
    if (!t || aCorrer || aEnviar) return
    setAEnviar(true)
    setAviso(null)
    try {
      const r = await window.api.ia.comandoEnviar({ text: t, workers: [...escolhidos], paths: anexos, mode: modo, full: total })
      setTexto('')
      setAbertos(new Set())
      setEstado((e) => ({ run: r.run, workers: e?.workers ?? [] }))
    } catch (x) {
      setAviso({ t: msg(x), erro: true })
    } finally {
      setAEnviar(false)
    }
  }
  const anexar = async (tipo: 'pasta' | 'ficheiro'): Promise<void> => {
    const l = await window.api.ia.escolherAnexos(tipo).catch(() => [])
    setAnexos((a) => [...new Set([...a, ...l])].slice(0, 20))
  }

  const chip = (w: TrabalhadorIA) => (
    <button key={w.id} type="button" className={`ia-chip k-${w.kind} ${escolhidos.has(w.id) ? 'on' : ''}`} aria-pressed={escolhidos.has(w.id)} title={w.description || w.label} onClick={() => alternar(w.id)}>
      {w.label}
    </button>
  )
  const nAgentes = agentesClaude.filter((w) => escolhidos.has(w.id)).length

  return (
    <div className="ia-cmd">
      <section className="ia-main">
        <header className="ia-h">
          <h1>{modo === 'comparar' ? '4 IAs' : 'Comando'}</h1>
          <div className="seg" role="radiogroup" aria-label="Modo">
            <button type="button" role="radio" aria-checked={modo === 'diretor'} className={modo === 'diretor' ? 'on' : ''} onClick={() => setModo('diretor')}><Bot size={13} /> Diretor</button>
            <button type="button" role="radio" aria-checked={modo === 'comparar'} className={modo === 'comparar' ? 'on' : ''} onClick={() => setModo('comparar')}><Columns3 size={13} /> 4 IAs ao mesmo tempo</button>
          </div>
        </header>

        <div className="ia-conversa" aria-live="polite">
          {semLigacao && <p className="err">Sem ligação ao servidor do Agent Floor.</p>}
          {!run && !semLigacao && (
            <p className="mut ia-vazio">
              {modo === 'comparar' ? 'A mesma ordem vai para o GPT, o Gemini, o DeepSeek e o Claude, e as respostas aparecem lado a lado.' : 'Dá uma ordem. O Diretor IA divide-a pela equipa (GPT, Gemini, DeepSeek, Claude e os agentes) e devolve uma resposta só.'}
            </p>
          )}
          {run && (
            <>
              <div className="ia-msg eu">
                <span className="ia-k">{run.mode === 'comparar' ? 'Ordem · 4 IAs' : 'Ordem'}{run.full ? ' · acesso total' : ''}</span>
                <p>{run.text}</p>
                {!!run.attachments?.length && <p className="mut small">{run.attachments.map((a) => nomeBase(a.path)).join(' · ')}</p>}
              </div>
              <div className="ia-msg ia">
                <span className="ia-k"><Bot size={13} /> Diretor IA</span>
                <p className={run.phase === 'error' ? 'err' : 'mut'}>{fase(run, agora)}</p>
                {run.plan && run.mode !== 'comparar' && <p>{run.plan}</p>}
              </div>
              {run.mode === 'comparar' ? (
                <div className="ia-cols">
                  {run.steps.map((p) => (
                    <article key={p.n} className={`ia-col k-${p.kind}`}>
                      <header><b>{p.label}</b><span className="ia-est"><Ponto estado={p.status} /> {ESTADO_PASSO[p.status]}</span>{p.output && <Copiar texto={p.output} />}</header>
                      <div className="ia-txt">{p.output ? <MarkdownSeguro texto={p.output} /> : p.error ? <p className="err">{p.error}</p> : <p className="mut">…</p>}</div>
                    </article>
                  ))}
                </div>
              ) : (
                <ul className="ia-passos">
                  {run.steps.map((p) => {
                    const aberto = abertos.has(p.n)
                    return (
                      <li key={p.n} className={`ia-passo ${aberto ? 'open' : ''}`}>
                        <button type="button" className="ia-passo-h" aria-expanded={aberto} disabled={!p.output && !p.error} onClick={() => setAbertos((s) => { const n = new Set(s); if (n.has(p.n)) n.delete(p.n); else n.add(p.n); return n })}>
                          <Bot size={15} /><b>{p.label}</b><span className="ia-tarefa">{p.task}</span>
                          <span className="ia-est"><Ponto estado={p.status} /> {ESTADO_PASSO[p.status]}</span>
                        </button>
                        {aberto && <div className="ia-txt">{p.output ? <MarkdownSeguro texto={p.output} /> : <p className="err">{p.error}</p>}</div>}
                      </li>
                    )
                  })}
                </ul>
              )}
              {run.final && (
                <article className="ia-final">
                  <header><b>Resposta final</b><Copiar texto={run.final} /></header>
                  <div className="ia-txt"><MarkdownSeguro texto={run.final} /></div>
                </article>
              )}
            </>
          )}
        </div>

        <div className="ia-compor">
          <div className="ia-caixa">
            <textarea
              ref={caixa}
              className="inp"
              rows={2}
              maxLength={8000}
              placeholder="Dá uma ordem ao Diretor IA…"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void enviar() } }}
              aria-label="Ordem"
            />
            <button type="button" className={`icobtn ia-mic ${mic.aGravar ? 'rec' : ''}`} aria-pressed={mic.aGravar} aria-label={mic.aGravar ? 'Parar e transcrever' : 'Falar'} title={mic.aGravar ? 'Parar e transcrever' : 'Falar (o texto aparece na caixa)'} disabled={mic.aTranscrever} onClick={() => void mic.alternar()}><Mic size={16} /></button>
            {aCorrer ? (
              <button type="button" className="btn ia-enviar" onClick={() => void window.api.ia.comandoCancelar().finally(() => void atualizar())}><Square size={14} /> Parar</button>
            ) : (
              <button type="button" className="btn pri ia-enviar" aria-label="Enviar" disabled={!texto.trim() || aEnviar} onClick={() => void enviar()}><Send size={15} /></button>
            )}
          </div>
          <div className="ia-linha">
            {modo === 'diretor' && <button type="button" className={`ia-chip ${escolhidos.size === 0 ? 'on' : ''}`} aria-pressed={escolhidos.size === 0} onClick={() => setEscolhidos(new Set())}>Diretor escolhe</button>}
            {modelos.map(chip)}
            {modo === 'diretor' && agentesClaude.length > 0 && (
              <button type="button" className={`ia-chip ${nAgentes ? 'on' : ''}`} aria-expanded={verAgentes} onClick={() => setVerAgentes((v) => !v)}>Agentes{nAgentes ? ` · ${nAgentes}` : ''} {verAgentes ? '▴' : '▾'}</button>
            )}
            <span className="sp" />
            <button type="button" className="ia-chip" onClick={() => void anexar('pasta')}><Folder size={13} /> Pasta</button>
            <button type="button" className="ia-chip" onClick={() => void anexar('ficheiro')}><FileText size={13} /> Ficheiro</button>
            <button type="button" className={`ia-chip ${total ? 'on warn' : ''}`} aria-pressed={total} title="Ligado: os funcionários podem editar ficheiros e correr comandos (só nesta ordem)" onClick={() => setTotal((v) => !v)}>{total ? <LockOpen size={13} /> : <Lock size={13} />} Acesso total</button>
          </div>
          {verAgentes && <div className="ia-linha ia-agentes-esc">{agentesClaude.map(chip)}</div>}
          {anexos.length > 0 && (
            <div className="ia-linha">
              {anexos.map((a) => <span key={a} className="ia-anexo" title={a}>{nomeBase(a)}<button type="button" aria-label={`Tirar ${nomeBase(a)}`} onClick={() => setAnexos((l) => l.filter((x) => x !== a))}><X size={12} /></button></span>)}
            </div>
          )}
          {aviso ? <p className={aviso.erro ? 'err small' : 'mut small'} role="status">{aviso.t}</p> : total ? <p className="ia-aviso-total small">Acesso total ligado: os funcionários podem editar ficheiros e correr comandos.</p> : <p className="mut small">Enter envia, Shift+Enter muda de linha. Os funcionários só leem.</p>}
        </div>
      </section>

      <aside className="ia-lado" aria-label="Agentes ativos">
        <h2>Agentes ativos</h2>
        {agentes.length === 0 && <p className="mut small">Ninguém a trabalhar agora.</p>}
        <ul>
          {agentes.map((a) => (
            <li key={a.id} className="ia-ag" title={a.atividade}>
              <Bot size={15} />
              <span className="ia-ag-n"><b>{a.nome}</b>{a.atividade && <span className="mut small">{a.atividade}</span>}</span>
              <span className="ia-est"><Ponto estado={a.estado} /><span className="sr">{ESTADO_AGENTE[a.estado] ?? a.estado}</span></span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  )
}
