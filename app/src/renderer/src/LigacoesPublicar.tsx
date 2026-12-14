// Conta → Ligações: apps de programador e contas do Gui, redes dos clientes e agendamento do Publicar.
import { useCallback, useEffect, useState } from 'react'
import { CalendarClock, X } from 'lucide-react'
import { AGENDA_NA_REDE, INFO_REDES, REDES, REDIRECT_PUBLICAR, REDIRECT_TIKTOK, type EstadoRede, type Publicacao, type Rede } from '../../shared/publicar'
import { dataCurta, msg } from './publicarUi'
import './publicar.css'

/** Ligações → Agendamento: o que está marcado, onde agenda cada rede, e o arranque com o Windows. */
export function AgendamentoPublicar() {
  const [lista, setLista] = useState<Publicacao[]>([])
  const [arranque, setArranque] = useState<boolean | null>(null)
  const [nuvem, setNuvem] = useState<{ ligado: boolean; ok: boolean; erro?: string } | null>(null)
  useEffect(() => {
    window.api.publicar.nuvem().then(setNuvem).catch(() => setNuvem(null))
  }, [])
  const [aMudar, setAMudar] = useState<number | null>(null)
  const [nova, setNova] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(() => {
    window.api.publicar.agendadas().then(setLista).catch((e) => setErro(msg(e)))
  }, [])
  useEffect(() => {
    carregar()
    window.api.publicar.arranque().then(setArranque).catch(() => setArranque(null))
    const off = window.api.publicar.aoEvento(() => carregar())
    const t = setInterval(carregar, 60_000)
    return () => {
      off()
      clearInterval(t)
    }
  }, [carregar])
  const acao = async (f: () => Promise<unknown>): Promise<void> => {
    setErro(null)
    try {
      await f()
      setAMudar(null)
      carregar()
    } catch (e) {
      setErro(msg(e))
    }
  }

  return (
    <section className="card stack" style={{ marginBottom: 16 }}>
      <div className="card-h" style={{ marginBottom: 0 }}>
        <h3><CalendarClock size={16} /> Agendamento</h3>
      </div>
      <p className="mut" style={{ margin: 0 }}>
        Agenda em Conteúdo → Publicar (botão "Agendar"). <b>YouTube</b> e <b>Facebook</b> agendam do lado deles: saem à hora mesmo com o PC desligado.
        Instagram, TikTok, LinkedIn e Pinterest não deixam agendar pela API: saem deste PC à hora marcada, por isso o PC tem de estar ligado.
        {nuvem?.ligado && <> Com o agendador na nuvem, <b>Instagram</b> e <b>LinkedIn</b> também saem com o PC desligado.</>}
      </p>
      {nuvem && (
        <p className="small" style={{ margin: 0 }}>
          Agendador na nuvem: {!nuvem.ligado ? <span className="mut">não configurado</span> : nuvem.ok ? <span className="pub-st ok">● ligado</span> : <span className="err">○ sem resposta{nuvem.erro ? ` (${nuvem.erro})` : ''}</span>}
        </p>
      )}
      <div className="pub-agenda-redes">
        {REDES.map((r) => (
          <span key={r} className={`pill ${AGENDA_NA_REDE.includes(r) ? 'ok' : 'mute'}`} title={AGENDA_NA_REDE.includes(r) ? 'Agenda na rede' : 'Agenda neste PC'}>
            {INFO_REDES[r].nome} · {AGENDA_NA_REDE.includes(r) ? 'na rede' : nuvem?.ok && (r === 'instagram' || r === 'linkedin') ? 'na nuvem' : 'no PC'}
          </span>
        ))}
      </div>
      <label className="pub-opc">
        <input type="checkbox" checked={arranque === true} disabled={arranque === null} onChange={(e) => void acao(async () => setArranque(await window.api.publicar.definirArranque(e.target.checked)))} />
        Arrancar com o Windows (escondida, ícone junto ao relógio) para os agendamentos saírem a horas
      </label>

      {!lista.length && <p className="mut small" style={{ margin: 0 }}>Nada agendado.</p>}
      {lista.map((p) => {
        const naFila = p.envios.some((e) => e.estado === 'agendado' || e.estado === 'na_nuvem')
        const naRede = p.envios.filter((e) => e.estado === 'na_rede')
        return (
          <div key={p.id} className="chave-linha pub-lk">
            <div>
              <b>{p.agendadoPara ? dataCurta(p.agendadoPara) : '—'}</b> <span className="mut small">{p.ficheiro}</span>
              <div className="pub-pills">
                {p.envios.filter((e) => e.estado === 'agendado' || e.estado === 'na_rede' || e.estado === 'na_nuvem').map((e) => (
                  <span key={e.rede} className={`pub-pill ${e.estado}`}>{INFO_REDES[e.rede].nome} · {e.estado === 'na_rede' ? 'na rede' : e.estado === 'na_nuvem' ? 'na nuvem' : 'no PC'}</span>
                ))}
              </div>
              {naRede.length > 0 && <div className="mut small">Para mudar ou cancelar {naRede.map((e) => INFO_REDES[e.rede].nome).join(' e ')}, faz na própria rede (YouTube Studio / Meta Business Suite).</div>}
              {aMudar === p.id && (
                <div className="pub-lk-form">
                  <input className="inp" type="datetime-local" aria-label="Nova data e hora" value={nova} onChange={(e) => setNova(e.target.value)} />
                  <button type="button" className="btn pri sm" disabled={!nova} onClick={() => void acao(() => window.api.publicar.reagendar(p.id, new Date(nova).toISOString()))}>Guardar</button>
                  <button type="button" className="btn sm" onClick={() => setAMudar(null)}>Cancelar</button>
                </div>
              )}
            </div>
            <span />
            {naFila ? (
              <>
                <button type="button" className="btn sm" onClick={() => { setAMudar(aMudar === p.id ? null : p.id); setNova('') }}>Mudar hora</button>
                <button type="button" className="btn sm" onClick={() => void acao(() => window.api.publicar.publicarJa(p.id))}>Publicar já</button>
                <button type="button" className="btn sm" onClick={() => void acao(() => window.api.publicar.cancelarAgendada(p.id))}><X size={12} /> Cancelar</button>
              </>
            ) : (
              <span />
            )}
          </div>
        )
      })}
      {erro && <p className="err" role="alert">{erro}</p>}
    </section>
  )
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
    await correr(() => window.api.publicar.ligar(r).then((x) => x.estados))
    setALigar(null)
  }
  const meta = (r: Rede): boolean => r === 'instagram' || r === 'facebook'

  return (
    <section className="card stack" style={{ marginBottom: 16 }}>
      <div className="card-h" style={{ marginBottom: 0 }}>
        <h3>Redes para publicar</h3>
      </div>
      <p className="mut" style={{ margin: 0 }}>
        Cada rede precisa de uma app de programador tua. Em todas, regista este endereço de retorno: <code>{REDIRECT_PUBLICAR}</code> (no TikTok, separador Desktop: <code>{REDIRECT_TIKTOK}</code>). Instagram e Facebook usam a mesma app Meta. Os segredos ficam cifrados neste PC.
      </p>
      {REDES.map((r) => {
        const e = redes.find((x) => x.rede === r)
        return (
          <div key={r} className="chave-linha pub-lk">
            <div>
              <b>{INFO_REDES[r].nome}</b>{' '}
              {e?.ligada ? <span className="pill ok">Ligado · {e.conta}</span> : e?.configurada ? <span className="pill mute">App guardada</span> : <span className="pill mute">Sem app</span>}{' '}
              <span className="pill mute" title="Onde fica o agendamento">{AGENDA_NA_REDE.includes(r) ? 'agenda na rede' : 'agenda no PC'}</span>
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
              aLigar === r ? (
                <button type="button" className="btn sm" title="Fecha o login no browser e cancela" onClick={() => void window.api.publicar.cancelarLogin()}>A aguardar o browser… Cancelar</button>
              ) : (
                <button type="button" className="btn pri sm" disabled={!e?.configurada || aLigar !== null} onClick={() => void ligar(r)}>Ligar</button>
              )
            )}
          </div>
        )
      })}
      {erro && <p className="err" role="alert">{erro}</p>}
    </section>
  )
}
