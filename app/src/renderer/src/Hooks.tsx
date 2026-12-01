import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Plus, Sparkles, Star, Trash2 } from 'lucide-react'
import { NOME_TIPO_HOOK, TIPOS_HOOK, type AnuncioEstrutura, type EstruturaAnuncio, type Hook, type TipoHook } from '../../shared/conteudo'
import { AvisoChave, copiar, msgErro, SeletorCliente, useCliente } from './ConteudoUI'

/** Elite Ecosystem, Conteúdo → Hooks de anúncios: biblioteca de hooks e estruturas que já provaram resultado. */

const COR_TIPO: Record<TipoHook, string> = { resultado: 'g', curiosidade: 'b', dor: '', prova: 'ok', contraste: 'p', pergunta: 'b' }

export function Hooks({ onUsarEmGuiao, onLigacoes }: { onUsarEmGuiao: (texto: string) => void; onLigacoes: () => void }) {
  const [cliente, clientes, escolher] = useCliente()
  const [hooks, setHooks] = useState<Hook[]>([])
  const [estruturas, setEstruturas] = useState<EstruturaAnuncio[]>([])
  const [tipo, setTipo] = useState<TipoHook | 'todos'>('todos')
  const [soFuncionou, setSoFuncionou] = useState(false)
  const [q, setQ] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [aGerar, setAGerar] = useState<number | 'novo' | null>(null)
  const [tema, setTema] = useState('')
  const [copiado, setCopiado] = useState<number | null>(null)
  const [marcar, setMarcar] = useState<{ id: number; nota: string } | null>(null)
  const [novo, setNovo] = useState<{ texto: string; tipo: TipoHook } | null>(null)

  const recarregar = (): void => {
    window.api.hooks.listar().then(setHooks).catch((e) => setErro(msgErro(e)))
  }
  useEffect(() => {
    recarregar()
    window.api.hooks.estruturas().then(setEstruturas).catch(() => {})
  }, [])

  const visiveis = useMemo(() => {
    const t = q.trim().toLowerCase()
    return hooks.filter((h) => (tipo === 'todos' || h.tipo === tipo) && (!soFuncionou || h.funcionou) && (!t || h.texto.toLowerCase().includes(t) || h.nicho.toLowerCase().includes(t) || h.perfil.toLowerCase().includes(t)))
  }, [hooks, tipo, soFuncionou, q])
  const conta = (t: TipoHook): number => hooks.filter((h) => h.tipo === t).length

  const gerar = async (base?: Hook): Promise<void> => {
    setAGerar(base ? base.id : 'novo')
    setErro(null)
    try {
      await window.api.hooks.gerar({
        tema: base ? '' : tema.trim(),
        ...(base ? { base: base.texto, tipo: base.tipo } : tipo !== 'todos' ? { tipo } : {}),
        nicho: cliente.nicho || 'geral',
        perfil: cliente.nome,
        publico: cliente.publico,
        oferta: cliente.oferta,
        n: base ? 4 : 6,
      })
      recarregar()
    } catch (e) {
      setErro(msgErro(e))
    } finally {
      setAGerar(null)
    }
  }
  const doCopiar = async (h: Hook): Promise<void> => {
    if (await copiar(h.texto)) {
      setCopiado(h.id)
      setTimeout(() => setCopiado((v) => (v === h.id ? null : v)), 1500)
    }
  }
  const guardarMarca = async (): Promise<void> => {
    if (!marcar) return
    try {
      await window.api.hooks.marcar(marcar.id, true, marcar.nota)
      setMarcar(null)
      recarregar()
    } catch (e) {
      setErro(msgErro(e))
    }
  }
  const desmarcar = async (h: Hook): Promise<void> => {
    await window.api.hooks.marcar(h.id, false, '').catch(() => {})
    recarregar()
  }
  const apagar = async (h: Hook): Promise<void> => {
    await window.api.hooks.apagar(h.id).catch(() => {})
    recarregar()
  }
  const guardarNovo = async (): Promise<void> => {
    if (!novo) return
    try {
      await window.api.hooks.guardar({ texto: novo.texto, tipo: novo.tipo, perfil: cliente.nome, nicho: cliente.nicho, fonte: 'Escrito à mão' })
      setNovo(null)
      recarregar()
    } catch (e) {
      setErro(msgErro(e))
    }
  }

  return (
    <div className="pad wide cnt">
      <header className="tend-h">
        <div>
          <h1>Hooks de anúncios</h1>
          <p className="mut">Hooks e estruturas que já provaram resultado. Copia, adapta ao cliente ou gera mais. Os marcados com ★ entram primeiro nos exemplos da IA.</p>
        </div>
        <SeletorCliente cliente={cliente} clientes={clientes} onEscolher={escolher} />
      </header>

      <AvisoChave onLigacoes={onLigacoes} />

      <div className="cnt-gerar card">
        <input className="inp" maxLength={300} placeholder={`Tema para novos hooks (ex.: casa à venda há meses sem visitas) · ${cliente.nome}`} value={tema} onChange={(e) => setTema(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && tema.trim().length >= 3) void gerar() }} />
        <button type="button" className="btn" onClick={() => setNovo({ texto: '', tipo: 'curiosidade' })}><Plus size={16} /> Escrever</button>
        <button type="button" className="btn pri big" disabled={aGerar !== null || tema.trim().length < 3} onClick={() => void gerar()}><Sparkles size={16} /> {aGerar === 'novo' ? 'A gerar…' : 'Gerar hooks'}</button>
      </div>

      {novo && (
        <div className="card cnt-novo">
          <textarea className="inp" rows={2} maxLength={400} autoFocus placeholder="Escreve o hook…" value={novo.texto} onChange={(e) => setNovo({ ...novo, texto: e.target.value })} />
          <select className="inp" value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value as TipoHook })}>
            {TIPOS_HOOK.map((t) => <option key={t} value={t}>{NOME_TIPO_HOOK[t]}</option>)}
          </select>
          <button type="button" className="btn" onClick={() => setNovo(null)}>Cancelar</button>
          <button type="button" className="btn pri" disabled={novo.texto.trim().length < 5} onClick={() => void guardarNovo()}>Guardar</button>
        </div>
      )}

      {erro && <p className="err" role="alert">{erro}</p>}

      <div className="tend-filtros">
        <input className="inp cnt-busca" placeholder="Pesquisar hooks…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Pesquisar hooks" />
        <div className="seg" role="radiogroup" aria-label="Tipo de hook">
          <button type="button" role="radio" aria-checked={tipo === 'todos'} className={tipo === 'todos' ? 'on' : ''} onClick={() => setTipo('todos')}>Todos {hooks.length}</button>
          {TIPOS_HOOK.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tipo === t} className={tipo === t ? 'on' : ''} onClick={() => setTipo(t)}>{NOME_TIPO_HOOK[t]} {conta(t) || ''}</button>
          ))}
        </div>
        <button type="button" className={`chip-btn ${soFuncionou ? 'on' : ''}`} aria-pressed={soFuncionou} onClick={() => setSoFuncionou((v) => !v)}><Star size={14} /> Funcionou</button>
      </div>

      <div className="cnt-grid2">
        <section className="card cnt-lista" aria-label="Hooks">
          {visiveis.length === 0 && <p className="mut">Nada com estes filtros.</p>}
          {visiveis.map((h) => (
            <article key={h.id} className="cnt-hook">
              <div>
                <p className="cnt-q">“{h.texto}”</p>
                <div className="cnt-meta">
                  <span className={`chip ${COR_TIPO[h.tipo]}`}>{NOME_TIPO_HOOK[h.tipo]}</span>
                  {h.papel && <span className="chip">{h.papel}</span>}
                  {h.funcionou && <span className="chip ok" title="Marcado como funcionou">★ {h.nota || 'Funcionou'}</span>}
                  {h.perfil && <span className="mut small">{h.perfil}</span>}
                  {h.nicho && <span className="mut small">{h.nicho}</span>}
                  {h.fonte && <span className="mut small">{h.fonte}</span>}
                </div>
                {marcar?.id === h.id && (
                  <div className="cnt-marcar">
                    <input className="inp" autoFocus maxLength={300} placeholder="Prova: 182 mil views, 41 leads, link do post…" value={marcar.nota} onChange={(e) => setMarcar({ ...marcar, nota: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') void guardarMarca() }} />
                    <button type="button" className="btn sm" onClick={() => setMarcar(null)}>Cancelar</button>
                    <button type="button" className="btn sm pri" onClick={() => void guardarMarca()}>Marcar ★</button>
                  </div>
                )}
              </div>
              <div className="cnt-acoes">
                <button type="button" className="btn sm" onClick={() => void doCopiar(h)} aria-label="Copiar hook">{copiado === h.id ? <Check size={14} /> : <Copy size={14} />} {copiado === h.id ? 'Copiado' : 'Copiar'}</button>
                <button type="button" className="btn sm" onClick={() => onUsarEmGuiao(h.texto)}>Usar em guião</button>
                <button type="button" className="btn sm" disabled={aGerar !== null} onClick={() => void gerar(h)} title="Gera 4 variações com o mesmo mecanismo">{aGerar === h.id ? 'A gerar…' : 'Mais como este'}</button>
                {h.funcionou
                  ? <button type="button" className="icobtn" aria-label="Tirar ★" title="Tirar ★" onClick={() => void desmarcar(h)}><Star size={15} fill="currentColor" /></button>
                  : <button type="button" className="icobtn" aria-label="Marcar como funcionou" title="Marcar como funcionou" onClick={() => setMarcar({ id: h.id, nota: '' })}><Star size={15} /></button>}
                <button type="button" className="icobtn" aria-label="Apagar hook" title="Apagar" onClick={() => void apagar(h)}><Trash2 size={15} /></button>
              </div>
            </article>
          ))}
        </section>

        <aside className="stack">
          {estruturas.map((e) => <Estrutura key={e.id} e={e} cliente={cliente} />)}
        </aside>
      </div>
    </div>
  )
}

function Estrutura({ e, cliente }: { e: EstruturaAnuncio; cliente: ReturnType<typeof useCliente>[0] }) {
  const [tema, setTema] = useState('')
  const [aGerar, setAGerar] = useState(false)
  const [res, setRes] = useState<AnuncioEstrutura | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)

  const gerar = async (): Promise<void> => {
    setAGerar(true)
    setErro(null)
    try {
      setRes(await window.api.hooks.anuncio({ estruturaId: e.id, cliente: cliente.nome, nicho: cliente.nicho, publico: cliente.publico, oferta: cliente.oferta, tema: tema.trim(), duracaoSeg: 75 }))
    } catch (x) {
      setErro(msgErro(x))
    } finally {
      setAGerar(false)
    }
  }
  const texto = res ? `${res.titulo}\n\n${res.partes.map((p) => `[${p.passo}]\n${p.texto}${p.ecra ? `\n(ecrã: ${p.ecra})` : ''}`).join('\n\n')}` : ''

  return (
    <section className="card cnt-estr">
      <div className="cnt-estr-h"><h3>{e.nome}</h3><span className="chip g">{e.formato}</span></div>
      <p className="mut small">{e.resumo} · {e.fonte}</p>
      <ol className="cnt-passos">
        {e.passos.map((p, i) => (
          <li key={i} className={i < 2 ? 'g' : ''}><b>{i + 1}</b><div><p>{p.titulo}</p><small>{p.exemplo}</small></div></li>
        ))}
      </ol>
      <input className="inp" maxLength={300} placeholder="Tema do anúncio" value={tema} onChange={(x) => setTema(x.target.value)} />
      <button type="button" className="btn pri big cnt-full" disabled={aGerar || tema.trim().length < 3} onClick={() => void gerar()}>{aGerar ? 'A escrever…' : `Gerar anúncio para ${cliente.nome}`}</button>
      {erro && <p className="err small" role="alert">{erro}</p>}
      {res && (
        <div className="cnt-anuncio">
          <div className="cnt-estr-h"><b>{res.titulo}</b><button type="button" className="btn sm" onClick={() => void copiar(texto).then((ok) => ok && setCopiado(true))}>{copiado ? 'Copiado' : 'Copiar'}</button></div>
          {res.partes.map((p, i) => (
            <div key={i} className="cnt-parte"><span className="mut small">{p.passo}</span><p>{p.texto}</p>{p.ecra && <span className="chip">{p.ecra}</span>}</div>
          ))}
          <span className="mut small">{res.modelo}</span>
        </div>
      )}
    </section>
  )
}
