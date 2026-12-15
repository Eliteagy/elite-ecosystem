// Conta → Cofre: passwords e números dos clientes e do Gui. Fechado por defeito; abre com a password mestra.
// O ecrã nunca tem a lista de passwords: cada uma vem do main só quando se carrega em ver ou copiar.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, Eye, EyeOff, KeyRound, Lock, Plus, Search, ShieldCheck, Trash2, Wand2, X } from 'lucide-react'
import type { EntradaVisivel, EstadoCofre } from '../../shared/cofre'
import { LIM_COFRE } from '../../shared/cofre'
import { CLIENTE_EU, type ClientePub } from '../../shared/publicar'
import './cofre.css'

const msgDe = (e: unknown): string => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
const novoId = (): string => `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`

type Rasc = { id: string; cliente: number; titulo: string; url: string; utilizador: string; password: string; notas: string; extras: Array<{ nome: string; valor: string; secreto: boolean }>; google: boolean; nova: boolean }

function Entrar({ criar, espera, onFeito }: { criar: boolean; espera: number; onFeito: () => void }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [erro, setErro] = useState('')
  const [a, setA] = useState(false)
  const ir = async (): Promise<void> => {
    setErro('')
    if (criar && pw !== pw2) return setErro('As duas passwords não são iguais.')
    setA(true)
    try {
      await (criar ? window.api.cofre.criar(pw) : window.api.cofre.abrir(pw))
      setPw('')
      setPw2('')
      onFeito()
    } catch (e) {
      setErro(msgDe(e))
    } finally {
      setA(false)
    }
  }
  return (
    <div className="cf-entrar">
      <div className="cf-cad"><Lock size={22} /></div>
      <h2>{criar ? 'Criar o cofre' : 'Cofre fechado'}</h2>
      <p className="mut">{criar ? `Escolhe uma password mestra (mínimo ${LIM_COFRE.mestraMin} caracteres). Só ela abre o cofre.` : 'Escreve a password mestra para abrir.'}</p>
      {criar && <p className="cf-aviso">Se esqueceres a password mestra, o cofre não se recupera. Escreve-a num papel guardado em lugar seguro.</p>}
      <form onSubmit={(e) => { e.preventDefault(); void ir() }} className="cf-form">
        <input type="password" autoFocus autoComplete="off" placeholder="Password mestra" value={pw} maxLength={LIM_COFRE.mestraMax} onChange={(e) => setPw(e.target.value)} />
        {criar && <input type="password" autoComplete="off" placeholder="Repete a password mestra" value={pw2} maxLength={LIM_COFRE.mestraMax} onChange={(e) => setPw2(e.target.value)} />}
        <button type="submit" className="btn pri" disabled={a || !pw || espera > 0}>{a ? (criar ? 'A criar…' : 'A abrir…') : espera > 0 ? `Espera ${espera} s` : criar ? 'Criar cofre' : 'Abrir'}</button>
      </form>
      {erro && <p className="err">{erro}</p>}
    </div>
  )
}

function Segredo({ id, campo, rotulo }: { id: string; campo: string; rotulo: string }) {
  const [v, setV] = useState<string | null>(null)
  const [ok, setOk] = useState(false)
  useEffect(() => {
    // volta a esconder sozinho ao fim de 15 s
    if (v === null) return
    const t = setTimeout(() => setV(null), 15_000)
    return () => clearTimeout(t)
  }, [v])
  const copiar = async (): Promise<void> => {
    await window.api.cofre.copiar(id, campo)
    setOk(true)
    setTimeout(() => setOk(false), 1500)
  }
  return (
    <div className="cf-linha">
      <span className="cf-rot">{rotulo}</span>
      <code className="cf-val">{v ?? '••••••••••'}</code>
      <button type="button" className="cf-ib" title={v ? 'Esconder' : 'Ver (esconde aos 15 s)'} onClick={async () => setV(v ? null : await window.api.cofre.revelar(id, campo))}>{v ? <EyeOff size={14} /> : <Eye size={14} />}</button>
      <button type="button" className="cf-ib" title="Copiar (limpa aos 20 s)" onClick={() => void copiar()}>{ok ? <ShieldCheck size={14} /> : <Copy size={14} />}</button>
    </div>
  )
}

function Visivel({ rotulo, valor, id, campo, link }: { rotulo: string; valor: string; id?: string; campo?: string; link?: boolean }) {
  if (!valor) return null
  return (
    <div className="cf-linha">
      <span className="cf-rot">{rotulo}</span>
      <span className="cf-val">{link && /^https:\/\//i.test(valor) ? <a href={valor} target="_blank" rel="noreferrer">{valor}</a> : valor}</span>
      {id && campo && <button type="button" className="cf-ib" title="Copiar" onClick={() => void window.api.cofre.copiar(id, campo)}><Copy size={14} /></button>}
    </div>
  )
}

function Editar({ r, clientes, onCancelar, onGuardado }: { r: Rasc; clientes: ClientePub[]; onCancelar: () => void; onGuardado: (e: EntradaVisivel) => void }) {
  const [x, setX] = useState(r)
  const [ver, setVer] = useState(false)
  const [erro, setErro] = useState('')
  const set = (p: Partial<Rasc>): void => setX((a) => ({ ...a, ...p }))
  const guardar = async (): Promise<void> => {
    try {
      const { nova, ...resto } = x
      onGuardado(await window.api.cofre.guardar({ ...resto, password: !nova && !x.password ? null : x.password }))
    } catch (e) {
      setErro(msgDe(e))
    }
  }
  return (
    <form className="cf-ed" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
      <div className="cf-ed-g">
        <label>Nome<input autoFocus value={x.titulo} maxLength={LIM_COFRE.titulo} placeholder="ex.: Instagram da Marisa" onChange={(e) => set({ titulo: e.target.value })} /></label>
        <label>De quem<select value={x.cliente} onChange={(e) => set({ cliente: Number(e.target.value) })}>{clientes.map((c) => <option key={c.id} value={c.id}>{c.id === 0 ? 'Eu' : c.nome}</option>)}</select></label>
        <label>Site ou app<input value={x.url} maxLength={LIM_COFRE.url} placeholder="https://instagram.com" onChange={(e) => set({ url: e.target.value })} /></label>
        <label>Utilizador / email<input value={x.utilizador} maxLength={LIM_COFRE.utilizador} autoComplete="off" onChange={(e) => set({ utilizador: e.target.value })} /></label>
        <label className="cf-full">Password
          <div className="cf-pw">
            <input type={ver ? 'text' : 'password'} value={x.password} maxLength={LIM_COFRE.password} autoComplete="new-password" placeholder={x.nova ? '' : 'Deixa vazio para manter a atual'} onChange={(e) => set({ password: e.target.value })} />
            <button type="button" className="cf-ib" title={ver ? 'Esconder' : 'Ver'} onClick={() => setVer(!ver)}>{ver ? <EyeOff size={14} /> : <Eye size={14} />}</button>
            <button type="button" className="btn" onClick={async () => { set({ password: await window.api.cofre.gerar(20) }); setVer(true) }}><Wand2 size={13} /> Gerar</button>
          </div>
        </label>
      </div>
      <label className="cf-chk cf-google"><input type="checkbox" checked={x.google} onChange={(e) => set({ google: e.target.checked })} />Conta Google desta pessoa: ao ligar o Google na app (YouTube, Chamadas, Agenda), o login abre já neste email. Só funciona com o cofre aberto.</label>
      <div className="cf-extras">
        <span className="cf-rot">Números e outros campos (NIF, telefone, PIN, código 2FA de recuperação…)</span>
        {x.extras.map((c, i) => (
          <div key={i} className="cf-extra">
            <input value={c.nome} placeholder="Nome" maxLength={LIM_COFRE.extraNome} onChange={(e) => set({ extras: x.extras.map((y, k) => (k === i ? { ...y, nome: e.target.value } : y)) })} />
            <input value={c.valor} type={c.secreto ? 'password' : 'text'} placeholder={c.secreto && !x.nova ? 'Vazio = manter' : 'Valor'} maxLength={LIM_COFRE.extraValor} autoComplete="off" onChange={(e) => set({ extras: x.extras.map((y, k) => (k === i ? { ...y, valor: e.target.value } : y)) })} />
            <label className="cf-chk"><input type="checkbox" checked={c.secreto} onChange={(e) => set({ extras: x.extras.map((y, k) => (k === i ? { ...y, secreto: e.target.checked } : y)) })} />secreto</label>
            <button type="button" className="cf-ib" title="Tirar" onClick={() => set({ extras: x.extras.filter((_, k) => k !== i) })}><X size={14} /></button>
          </div>
        ))}
        {x.extras.length < LIM_COFRE.extras && <button type="button" className="btn" onClick={() => set({ extras: [...x.extras, { nome: '', valor: '', secreto: false }] })}><Plus size={13} /> Campo</button>}
      </div>
      <label className="cf-full">Notas<textarea rows={3} value={x.notas} maxLength={LIM_COFRE.notas} onChange={(e) => set({ notas: e.target.value })} /></label>
      {erro && <p className="err">{erro}</p>}
      <div className="cf-acts"><button type="button" className="btn" onClick={onCancelar}>Cancelar</button><button type="submit" className="btn pri">Guardar</button></div>
    </form>
  )
}

export function Cofre() {
  const [st, setSt] = useState<EstadoCofre | null>(null)
  const [erro, setErro] = useState('')
  const [clientes, setClientes] = useState<ClientePub[]>([CLIENTE_EU])
  const [filtro, setFiltro] = useState<number | 'todos'>('todos')
  const [q, setQ] = useState('')
  const [selId, setSelId] = useState<string | null>(null)
  const [rasc, setRasc] = useState<Rasc | null>(null)
  const vivo = useRef(true)

  const ler = useCallback(async () => {
    try {
      const s = await window.api.cofre.estado()
      if (vivo.current) setSt(s)
      setErro('')
    } catch (e) {
      setErro(msgDe(e))
    }
  }, [])
  useEffect(() => {
    vivo.current = true
    void ler()
    window.api.publicar.clientes().then((l) => setClientes([CLIENTE_EU, ...l.filter((c) => c.id !== 0)])).catch(() => undefined)
    // confere de 30 em 30 s se o cofre fechou sozinho (inatividade ou Windows bloqueado)
    const t = setInterval(() => void ler(), 30_000)
    return () => {
      vivo.current = false
      clearInterval(t)
    }
  }, [ler])

  const entradas = useMemo(() => (st?.estado === 'aberto' ? st.entradas : []), [st])
  const vis = useMemo(() => {
    const t = q.trim().toLowerCase()
    return entradas.filter((e) => (filtro === 'todos' || e.cliente === filtro) && (!t || `${e.titulo} ${e.url} ${e.utilizador}`.toLowerCase().includes(t)))
  }, [entradas, filtro, q])
  const sel = entradas.find((e) => e.id === selId) ?? null
  const nomeCli = (id: number): string => (id === 0 ? 'Eu' : (clientes.find((c) => c.id === id)?.nome ?? 'Cliente'))

  if (erro) return <div className="pad"><p className="err">{erro}</p></div>
  if (!st) return <div className="pad"><p className="mut"><span className="spin" /> A carregar…</p></div>
  if (st.estado !== 'aberto') return <Entrar criar={st.estado === 'sem_cofre'} espera={st.estado === 'bloqueado' ? st.esperaSeg : 0} onFeito={() => void ler()} />

  const acao = async (f: () => Promise<unknown>): Promise<void> => {
    try {
      await f()
    } catch (e) {
      setErro(msgDe(e))
    }
    await ler()
  }

  return (
    <div className="cf">
      <div className="cf-cab">
        <div><h1>Cofre</h1><p className="mut">{entradas.length} entrada{entradas.length === 1 ? '' : 's'} · fecha sozinho após {st.bloqueiaEmMin} min sem uso ou quando bloqueias o Windows.</p></div>
        <div className="cf-cab-a">
          <button type="button" className="btn" onClick={() => { setSelId(null); setRasc({ id: novoId(), cliente: filtro === 'todos' ? 0 : filtro, titulo: '', url: '', utilizador: '', password: '', notas: '', extras: [], google: false, nova: true }) }}><Plus size={14} /> Nova entrada</button>
          <button type="button" className="btn" title="Junta as passwords exportadas do Google Password Manager ou do Brave (ficheiro CSV)" onClick={() => void acao(async () => {
            const r = await window.api.cofre.importar()
            if (!r) return
            const apagar = window.confirm(`Importadas: ${r.novas} novas, ${r.atualizadas} atualizadas, ${r.ignoradas} iguais.\n\nO ficheiro CSV tem as passwords sem cifra. Mandá-lo para a Reciclagem agora? (Depois esvazia a Reciclagem.)`)
            if (apagar) await window.api.cofre.apagarCsv()
          })}><Download size={14} /> Importar</button>
          <button type="button" className="btn" onClick={() => void acao(() => window.api.cofre.bloquear())}><Lock size={14} /> Fechar cofre</button>
        </div>
      </div>
      <div className="cf-grid">
        <div className="cf-lst">
          <div className="cf-busca"><Search size={14} /><input placeholder="Procurar" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <div className="cf-fil">
            <button type="button" className={`cf-chip ${filtro === 'todos' ? 'on' : ''}`} onClick={() => setFiltro('todos')}>Todos</button>
            {clientes.map((c) => <button key={c.id} type="button" className={`cf-chip ${filtro === c.id ? 'on' : ''}`} onClick={() => setFiltro(c.id)}>{c.id === 0 ? 'Eu' : c.nome}</button>)}
          </div>
          <div className="cf-itens">
            {vis.map((e) => (
              <button key={e.id} type="button" className={`cf-it ${selId === e.id ? 'on' : ''}`} onClick={() => { setRasc(null); setSelId(e.id) }}>
                <KeyRound size={14} /><span><b>{e.titulo}{e.google && <span className="cf-tag">Google</span>}</b><small>{nomeCli(e.cliente)}{e.utilizador ? ` · ${e.utilizador}` : ''}</small></span>
              </button>
            ))}
            {!vis.length && <p className="mut cf-vazio">{entradas.length ? 'Nada encontrado.' : 'Ainda vazio. Carrega em "Nova entrada".'}</p>}
          </div>
        </div>
        <div className="cf-det">
          {rasc ? (
            <Editar key={rasc.id} r={rasc} clientes={clientes} onCancelar={() => setRasc(null)} onGuardado={(e) => { setRasc(null); setSelId(e.id); void ler() }} />
          ) : sel ? (
            <>
              <div className="cf-dh"><div><h2>{sel.titulo}</h2><p className="mut">{nomeCli(sel.cliente)} · atualizada {new Date(sel.atualizadaEm).toLocaleDateString('pt-PT')}</p></div>
                <div className="cf-cab-a">
                  <button type="button" className="btn" onClick={() => setRasc({ id: sel.id, cliente: sel.cliente, titulo: sel.titulo, url: sel.url, utilizador: sel.utilizador, password: '', notas: sel.notas, extras: sel.extras.map((x) => ({ nome: x.nome, valor: x.valor ?? '', secreto: x.secreto })), google: sel.google === true, nova: false })}>Editar</button>
                  <button type="button" className="btn ap-perigo" onClick={() => window.confirm(`Apagar "${sel.titulo}"? Não dá para desfazer.`) && void acao(async () => { await window.api.cofre.apagar(sel.id); setSelId(null) })}><Trash2 size={14} /></button>
                </div>
              </div>
              <Visivel rotulo="Site" valor={sel.url} link />
              <Visivel rotulo="Utilizador" valor={sel.utilizador} id={sel.id} campo="utilizador" />
              {sel.temPassword && <Segredo id={sel.id} campo="password" rotulo="Password" />}
              {sel.extras.map((x, i) => (x.secreto ? <Segredo key={i} id={sel.id} campo={`extra:${i}`} rotulo={x.nome} /> : <Visivel key={i} rotulo={x.nome} valor={x.valor ?? ''} id={sel.id} campo={`extra:${i}`} />))}
              {sel.notas && <div className="cf-notas">{sel.notas}</div>}
            </>
          ) : (
            <div className="cf-nada"><ShieldCheck size={26} /><p className="mut">Escolhe uma entrada. As passwords ficam escondidas até carregares no olho, e a cópia limpa-se aos 20 s.</p></div>
          )}
        </div>
      </div>
    </div>
  )
}
