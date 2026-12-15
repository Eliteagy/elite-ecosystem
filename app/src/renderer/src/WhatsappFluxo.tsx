// IAs → WhatsApp: o bot do WhatsApp do Gui, agora dentro da Ecosystem (antes era a página do Agent Floor).
// Mock aprovado: app/design/mock-whatsapp.png. O ecrã só mostra e chama window.api.whatsapp; a lógica vive no main.
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ChatDiag, ConfigWhatsapp, SnapshotWhatsapp } from '../../shared/whatsapp'
import './whatsapp.css'

const msgDe = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
const hora = (t: number): string => new Date(t).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })
const quando = (t: number): string => {
  const d = new Date(t)
  const hoje = new Date()
  const amanha = new Date(hoje.getTime() + 86_400_000)
  if (d.toDateString() === hoje.toDateString()) return `hoje ${hora(t)}`
  if (d.toDateString() === amanha.toDateString()) return `amanhã ${hora(t)}`
  return `${d.toLocaleDateString('pt-PT', { weekday: 'short' })} ${hora(t)}`
}
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const diasTexto = (d: number[]): string => (d.join() === '1,2,3,4,5' ? 'Seg a sex' : d.map((x) => DIAS[x]).join(', ') || 'nenhum dia')
/** Mostra só os 2 últimos dígitos do número do Gui (o ecrã pode estar a ser partilhado). */
const esconder = (me: string): string => (me ? `+${me.slice(0, 3)} 9•• ••• •${me.slice(-2)}` : '')

const ETIQ: Record<string, { txt: string; cls: string }> = {
  in: { txt: 'recebida', cls: 'in' },
  out: { txt: 'enviada', cls: 'out' },
  ensaio: { txt: 'ensaio', cls: 'ens' },
  skip: { txt: 'saltada', cls: 'skip' },
  erro: { txt: 'erro', cls: 'err' },
  gui: { txt: 'tu', cls: 'skip' },
  info: { txt: 'info', cls: 'skip' },
}
type Filtro = 'tudo' | 'in' | 'out' | 'erro'

function Tog({ on, onChange, disabled }: { on: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} disabled={disabled} className={`wa-tog ${on ? 'on' : ''}`} onClick={() => onChange(!on)} />
}

function Agenda({ s, acao }: { s: SnapshotWhatsapp; acao: (f: () => Promise<unknown>) => void }) {
  const [form, setForm] = useState(false)
  const [id, setId] = useState('')
  const [seg, setSeg] = useState('')
  const a = s.agenda
  if (!a) return null
  return (
    <div className="wa-row">
      <div>Agenda Google<small>{a.ligado ? `Ligada: ${a.conta}` : a.erro || 'Confirma horas livres antes de marcar'}</small>
        {form && (
          <form className="wa-agf" onSubmit={(e) => { e.preventDefault(); acao(async () => { await window.api.whatsapp.agendaCliente({ clientId: id.trim(), clientSecret: seg.trim() }); setForm(false); setSeg('') }) }}>
            <input placeholder="Client ID (Google Cloud)" value={id} maxLength={200} onChange={(e) => setId(e.target.value)} />
            <input placeholder="Client secret" type="password" autoComplete="off" value={seg} maxLength={200} onChange={(e) => setSeg(e.target.value)} />
            <button type="submit" className="btn">Guardar</button>
          </form>
        )}
      </div>
      {a.ligado ? <button type="button" className="btn wa-mini" onClick={() => acao(() => window.api.whatsapp.agendaDesligar())}>Desligar</button>
        : !a.configurado ? <button type="button" className="btn wa-mini" onClick={() => setForm(!form)}>Configurar</button>
        : <button type="button" className="btn wa-mini" disabled={a.aLigar} onClick={() => acao(() => window.api.whatsapp.agendaLigar())}>{a.aLigar ? 'A ligar…' : 'Ligar'}</button>}
    </div>
  )
}

export function WhatsappFluxo() {
  const [s, setS] = useState<SnapshotWhatsapp | null>(null)
  const [erro, setErro] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('tudo')
  const [diag, setDiag] = useState<ChatDiag[] | null>(null)

  const ler = useCallback(async () => {
    try {
      setS(await window.api.whatsapp.estado())
    } catch (e) {
      setErro(msgDe(e))
    }
  }, [])
  useEffect(() => {
    void ler()
    const parar = window.api.whatsapp.aoEvento(() => void ler())
    // o relógio da ronda e as pausas mudam sem eventos: refresca de 20 em 20 s
    const t = setInterval(() => void ler(), 20_000)
    return () => {
      parar()
      clearInterval(t)
    }
  }, [ler])

  const acao = useCallback((f: () => Promise<unknown>) => {
    setErro('')
    void f()
      .then((r) => {
        if (r && typeof r === 'object' && 'wa' in r) setS(r as SnapshotWhatsapp)
        else void ler()
      })
      .catch((e: unknown) => setErro(msgDe(e)))
  }, [ler])
  const cfg = (c: Partial<ConfigWhatsapp>): void => acao(() => window.api.whatsapp.config(c))

  const log = useMemo(() => (s ? s.log.filter((e) => filtro === 'tudo' || e.dir === filtro || (filtro === 'out' && e.dir === 'ensaio')) : []), [s, filtro])
  if (!s) return <div className="pad">{erro ? <p className="err">{erro}</p> : <p className="mut"><span className="spin" /> A carregar…</p>}</div>

  const c = s.config
  const st = s.wa.status
  const ligado = st === 'ready'
  const r = s.round
  const desligarEnsaio = (v: boolean): void => {
    if (!v && !window.confirm('Sair do Ensaio: as mensagens passam a ser ENVIADAS a sério e o CRM é atualizado. Continuar?')) return
    cfg({ ensaio: v })
  }

  return (
    <div className="wa">
      <div className="wa-top">
        {ligado ? <span className="wa-pill ok"><span className="wa-dot" />Ligado · {esconder(s.wa.me)}</span>
          : st === 'qr' ? <span className="wa-pill ens">À espera do QR</span>
          : st === 'starting' ? <span className="wa-pill">A ligar…</span>
          : st === 'error' ? <span className="wa-pill err">Erro</span>
          : <span className="wa-pill">Desligado</span>}
        {c.ensaio && <span className="wa-pill ens">Ensaio: escreve, não envia</span>}
        <div className="wa-f" />
        <button type="button" className="btn" disabled={!ligado} title={ligado ? 'Conversas das últimas 8 h e o que o bot decide em cada uma' : 'Liga o WhatsApp primeiro'} onClick={() => (diag ? setDiag(null) : acao(async () => setDiag(await window.api.whatsapp.diag(8))))}>{diag ? 'Fechar diagnóstico' : 'Diagnóstico'}</button>
        <button type="button" className="btn wa-perigo" onClick={() => acao(() => window.api.whatsapp.pausarTudo())}>Pausar tudo</button>
        {c.ligado ? <button type="button" className="btn" onClick={() => acao(() => window.api.whatsapp.desligar(false))}>Desligar</button>
          : <button type="button" className="btn pri" onClick={() => acao(() => window.api.whatsapp.ligar())}>Ligar WhatsApp</button>}
      </div>
      {erro && <p className="err wa-erro">{erro}</p>}

      <div className="wa-grid">
        <div className="wa-col">
          <div className="wa-card">
            <h3>Ligação</h3>
            {ligado ? (
              <div className="wa-lig"><div className="wa-av">G</div><div><b>WhatsApp do Gui</b><span className="mut">Dispositivo ligado · {s.contactos} contactos no fluxo</span></div></div>
            ) : st === 'qr' && s.wa.qr ? (
              <div className="wa-qr"><img src={s.wa.qr} alt="Código QR do WhatsApp" /><div><b>Lê com o telemóvel</b><p className="mut">WhatsApp → ⋮ → Dispositivos ligados → Ligar dispositivo. O código muda a cada 20 s.</p></div></div>
            ) : (
              <div><p className="mut">{st === 'starting' ? 'A abrir o WhatsApp Web… (até 2 min)' : s.wa.error || 'Desligado. Carrega em "Ligar WhatsApp": na primeira vez aparece aqui o QR.'}</p></div>
            )}
          </div>
          <div className="wa-card">
            <h3>Interruptores</h3>
            <div className="wa-row"><div>Ensaio<small>Escreve e mostra, não envia nem mexe no CRM</small></div><Tog on={c.ensaio} onChange={desligarEnsaio} /></div>
            <div className="wa-row"><div>Respostas automáticas<small>Só a leads do CRM, das {c.horaInicio}h às {c.horaFim}h</small></div><Tog on={c.respostas} onChange={(v) => cfg({ respostas: v })} /></div>
            <div className="wa-row"><div>Ronda diária<small>{diasTexto(c.dias)}, {c.hora} · follow-ups dia 3, 7, 14</small></div><Tog on={c.ronda} onChange={(v) => cfg({ ronda: v })} /></div>
            <div className="wa-row"><div>Leads novas<small>Até {c.limite}/dia · {Math.round(c.intervaloMin / 60)}–{Math.round(c.intervaloMax / 60)} min entre envios</small></div><Tog on={c.novas} onChange={(v) => cfg({ novas: v })} /></div>
            <div className="wa-row"><div>Google Maps<small>{c.pesquisas.length ? `${c.pesquisas.length} pesquisas (cidade + categoria)` : 'Sem pesquisas definidas'}</small></div><Tog on={c.maps} onChange={(v) => cfg({ maps: v })} /></div>
            <Agenda s={s} acao={acao} />
          </div>
        </div>

        <div className="wa-col">
          <div className="wa-nums">
            {([['Recebidas', s.today.recebidas, ''], ['Respondidas', s.today.enviadas, ''], ['Ensaio', s.today.ensaio, ''], ['Para ti', s.today.passar, 'ouro'], ['Erros', s.today.erros, s.today.erros ? 'err' : '']] as const).map(([l, v, k]) => (
              <div key={l} className={`wa-num ${k}`}><small>{l}</small><b>{v}</b></div>
            ))}
          </div>
          <div className="wa-card">
            <h3>Ronda <span>{r.lastRunAt ? `última: ${quando(r.lastRunAt)} · ${r.lastStatus}` : 'ainda não correu'}</span></h3>
            <div className="wa-ronda">
              <div><b>{r.running ? `A correr: ${r.done} de ${r.total}` : c.ronda && r.nextAt ? `Próxima: ${quando(r.nextAt)}` : 'Ronda desligada'}</b><p className="mut">{c.ensaio ? 'Em Ensaio: só escreve' : 'Envia a sério'}</p></div>
              <div className="wa-bar"><i style={{ width: r.total ? `${Math.round((r.done / r.total) * 100)}%` : '0%' }} /></div>
              {r.running ? <button type="button" className="btn" onClick={() => acao(() => window.api.whatsapp.pararRonda())}>Parar</button>
                : <button type="button" className="btn wa-ouro" disabled={!c.ensaio && !ligado} onClick={() => { if (c.ensaio || window.confirm('Correr a ronda agora e ENVIAR as mensagens?')) acao(() => window.api.whatsapp.correrRonda()) }}>Correr agora</button>}
            </div>
          </div>
          <div className="wa-card wa-cresce">
            <h3>Passar ao Gui <span>{s.handoffs.length ? `${s.handoffs.length} por ver` : 'nada por ver'}</span></h3>
            {s.handoffs.map((h) => (
              <div key={h.id} className="wa-pass">
                <div><b>{h.nome || h.phone}</b> <span className="wa-tag">{h.motivo}</span><p>{h.text ? `"${h.text}"` : ''}</p><small className="mut">{quando(h.at)}</small></div>
                <a className="btn" href={`https://wa.me/${h.raw}`} target="_blank" rel="noreferrer">Abrir</a>
                <button type="button" className="btn" onClick={() => acao(() => window.api.whatsapp.passagemFeita(h.id))}>Feito</button>
              </div>
            ))}
            <h3 className="wa-sub">Em pausa <span>escreveste tu nestas conversas</span></h3>
            {s.paused.length ? s.paused.map((p) => (
              <div key={p.phone} className="wa-row"><div>{p.nome || p.phone}<small>até {quando(p.until)}</small></div><button type="button" className="btn wa-mini" onClick={() => acao(() => window.api.whatsapp.pausarConversa(p.phone, 0))}>Retomar bot</button></div>
            )) : <p className="mut">Nenhuma conversa em pausa.</p>}
          </div>
        </div>

        <div className="wa-col">
          <div className="wa-card wa-log">
            {diag ? (
              <>
                <h3>Diagnóstico <span>últimas 8 h</span></h3>
                {diag.length ? diag.map((d, i) => (
                  <div key={i} className="wa-li"><time>{hora(d.recebidaEm)}</time><div><b>{d.nome || d.phone}</b><span className={`wa-d ${d.decisao === 'ignore' ? 'skip' : 'in'}`}>{d.decisao}</span><p>{d.motivo}{d.crm ? ` · CRM: ${d.crm}` : ''}{d.respondida ? ' · respondida' : ''}</p></div></div>
                )) : <p className="mut">Sem conversas recentes.</p>}
              </>
            ) : (
              <>
                <h3>Registo
                  <span className="wa-filtros">{(['tudo', 'in', 'out', 'erro'] as const).map((f) => <button key={f} type="button" className={`wa-chip ${filtro === f ? 'on' : ''}`} onClick={() => setFiltro(f)}>{{ tudo: 'Tudo', in: 'Recebidas', out: 'Enviadas', erro: 'Erros' }[f]}</button>)}</span>
                </h3>
                {log.length ? log.map((e, i) => {
                  const et = e.action === 'optout' || /opt-out/.test(e.reason ?? '') ? { txt: 'opt-out', cls: 'err' } : (ETIQ[e.dir] ?? { txt: e.dir, cls: 'skip' })
                  return (
                    <div key={`${e.at}-${i}`} className="wa-li"><time>{hora(e.at)}</time><div><b>{e.nome || e.phone || 'Fluxo'}</b><span className={`wa-d ${et.cls}`}>{et.txt}</span><p title={e.text || e.reason}>{e.text || e.reason}</p></div></div>
                  )
                }) : <p className="mut">Ainda nada no registo.</p>}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
