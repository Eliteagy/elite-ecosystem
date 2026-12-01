import { useEffect, useState } from 'react'
import { FileDown, Sparkles, Trash2, X } from 'lucide-react'
import { MODELOS_ESTRATEGIA, NOME_TIPO_DIA, type Estrategia, type TipoDia } from '../../shared/conteudo'
import { AvisoChave, msgErro, SeletorCliente, useCliente } from './ConteudoUI'

/** Elite Ecosystem, Conteúdo → Estratégias: plano semanal de conteúdo para cada cliente. */

const COR_DIA: Record<TipoDia, string> = { mantra: 'g', interesse: 'p', 'ao-vivo': 'b', topo: 'b', meio: 'g', fundo: 'ok' }

function Etiquetas({ valores, onMudar, placeholder }: { valores: string[]; onMudar: (v: string[]) => void; placeholder: string }) {
  const [t, setT] = useState('')
  const juntar = (): void => {
    const v = t.trim()
    if (v && !valores.includes(v) && valores.length < 4) onMudar([...valores, v])
    setT('')
  }
  return (
    <div className="cnt-tags">
      {valores.map((v) => (
        <span key={v} className="chip">{v}<button type="button" className="linkbtn" aria-label={`Tirar ${v}`} onClick={() => onMudar(valores.filter((x) => x !== v))}><X size={12} /></button></span>
      ))}
      {valores.length < 4 && <input className="inp sm" maxLength={60} placeholder={placeholder} value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); juntar() } }} onBlur={juntar} />}
    </div>
  )
}

export function Estrategias({ onUsarEmGuiao, onLigacoes }: { onUsarEmGuiao: (texto: string) => void; onLigacoes: () => void }) {
  const [cliente, clientes, escolher] = useCliente()
  const [modelo, setModelo] = useState(MODELOS_ESTRATEGIA[0]!.id)
  const [mantra, setMantra] = useState('')
  const [sugestoes, setSugestoes] = useState<string[]>([])
  const [interesses, setInteresses] = useState<string[]>([])
  const [aoVivo, setAoVivo] = useState<string[]>([])
  const [lista, setLista] = useState<Estrategia[]>([])
  const [atual, setAtual] = useState<Estrategia | null>(null)
  const [aGerar, setAGerar] = useState<'semana' | 'mantra' | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const m = MODELOS_ESTRATEGIA.find((x) => x.id === modelo)!
  const usaMantra = m.semana.includes('mantra')

  useEffect(() => {
    window.api.estrategias.listar().then((l) => {
      setLista(l)
      setAtual(l[0] ?? null)
    }).catch((e) => setErro(msgErro(e)))
  }, [])

  const base = { cliente: cliente.nome, nicho: cliente.nicho, publico: cliente.publico, oferta: cliente.oferta }
  const pedirMantras = async (): Promise<void> => {
    setAGerar('mantra')
    setErro(null)
    try {
      setSugestoes(await window.api.estrategias.mantra(base))
    } catch (e) {
      setErro(msgErro(e))
    } finally {
      setAGerar(null)
    }
  }
  const gerar = async (): Promise<void> => {
    setAGerar('semana')
    setErro(null)
    setInfo(null)
    try {
      const e = await window.api.estrategias.gerar({ modelo, ...base, mantra: mantra.trim(), interesses, aoVivo })
      setLista((l) => [e, ...l])
      setAtual(e)
    } catch (x) {
      setErro(msgErro(x))
    } finally {
      setAGerar(null)
    }
  }
  const exportar = async (e: Estrategia): Promise<void> => {
    try {
      setInfo(`Guardado em ${await window.api.estrategias.exportar(e.id)}`)
    } catch (x) {
      setErro(msgErro(x))
    }
  }
  const apagar = async (e: Estrategia): Promise<void> => {
    await window.api.estrategias.apagar(e.id).catch(() => {})
    const l = lista.filter((x) => x.id !== e.id)
    setLista(l)
    setAtual(l[0] ?? null)
  }

  return (
    <div className="pad wide cnt">
      <header className="tend-h">
        <div>
          <h1>Estratégias de conteúdo</h1>
          <p className="mut">Plano semanal para cada cliente. Escolhe a estratégia, preenche o essencial e a IA monta a semana com ideias e hooks concretos.</p>
        </div>
        <SeletorCliente cliente={cliente} clientes={clientes} onEscolher={escolher} />
      </header>

      <AvisoChave onLigacoes={onLigacoes} />

      <div className="tend-filtros">
        <div className="seg" role="radiogroup" aria-label="Estratégia">
          {MODELOS_ESTRATEGIA.map((x) => <button key={x.id} type="button" role="radio" aria-checked={modelo === x.id} className={modelo === x.id ? 'on' : ''} onClick={() => setModelo(x.id)}>{x.nome}</button>)}
        </div>
        <span className="mut small cnt-resumo">{m.resumo}</span>
      </div>

      <section className="card cnt-passos3">
        {usaMantra && (
          <div className="fld cnt-mantra">
            <span className="lbl">1 · Mantra: a ideia que, se o público aceitar, torna inevitável comprar a {cliente.nome}</span>
            <div className="cnt-linha">
              <input className="inp" maxLength={300} placeholder="Ex.: Casas não se vendem por preço. Vendem-se pela história que o anúncio conta." value={mantra} onChange={(e) => setMantra(e.target.value)} />
              <button type="button" className="btn" disabled={aGerar !== null} onClick={() => void pedirMantras()}><Sparkles size={15} /> {aGerar === 'mantra' ? 'A pensar…' : 'Sugerir'}</button>
            </div>
            {sugestoes.length > 0 && (
              <div className="cnt-sug">
                {sugestoes.map((s) => <button key={s} type="button" className={`chip-btn ${s === mantra ? 'on' : ''}`} onClick={() => setMantra(s)}>{s}</button>)}
              </div>
            )}
          </div>
        )}
        {m.semana.includes('interesse') && (
          <div className="fld"><span className="lbl">2 · Interesses pessoais (ligação humana)</span><Etiquetas valores={interesses} onMudar={setInteresses} placeholder="Ex.: surf, arquitetura… (Enter)" /></div>
        )}
        {m.semana.includes('ao-vivo') && (
          <div className="fld"><span className="lbl">3 · Ao vivo: o ofício a acontecer</span><Etiquetas valores={aoVivo} onMudar={setAoVivo} placeholder="Ex.: visitas, fecho de negócio… (Enter)" /></div>
        )}
        <div className="cnt-fim">
          <button type="button" className="btn pri big" disabled={aGerar !== null || (usaMantra && mantra.trim().length < 5)} onClick={() => void gerar()}>{aGerar === 'semana' ? 'A montar a semana…' : 'Gerar semana'}</button>
        </div>
      </section>

      {erro && <p className="err" role="alert">{erro}</p>}
      {info && <p className="mut small" role="status">{info}</p>}

      {atual && (
        <section className="cnt-semana-wrap">
          <div className="cnt-estr-h">
            <h3>{atual.cliente} · {MODELOS_ESTRATEGIA.find((x) => x.id === atual.modelo)?.nome}</h3>
            <div className="row">
              {lista.length > 1 && (
                <select className="inp sm" value={atual.id} onChange={(e) => setAtual(lista.find((x) => x.id === Number(e.target.value)) ?? null)} aria-label="Estratégias guardadas">
                  {lista.map((x) => <option key={x.id} value={x.id}>{x.cliente} · {x.criadoEm.slice(0, 10)}</option>)}
                </select>
              )}
              <button type="button" className="btn sm" onClick={() => void exportar(atual)}><FileDown size={14} /> Exportar .md</button>
              <button type="button" className="icobtn" aria-label="Apagar estratégia" onClick={() => void apagar(atual)}><Trash2 size={15} /></button>
            </div>
          </div>
          {atual.mantra && <p className="cnt-q">“{atual.mantra}”</p>}
          <div className="cnt-cal">
            {atual.semana.map((d) => (
              <article key={d.dia} className="cnt-dia">
                <h4>{d.dia}</h4>
                <div className="cnt-meta"><span className={`chip ${COR_DIA[d.tipo]}`}>{NOME_TIPO_DIA[d.tipo]}</span><span className="mut small">{d.formato}</span></div>
                <p>{d.ideia}</p>
                {d.hook && <p className="cnt-dia-hook">“{d.hook}”</p>}
                <button type="button" className="linkbtn small" onClick={() => onUsarEmGuiao(d.hook || d.ideia)}>Fazer guião</button>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
