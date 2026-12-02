import { useEffect, useState } from 'react'
import { Sparkles, X } from 'lucide-react'
import { CONSCIENCIA, OBJETIVOS, PLATAFORMAS, type PedidoGuiao, type Tendencia } from '../../shared/elite'

/**
 * Elite Ecosystem — Gerador de guiões virais. O resultado (3 conceitos) entra no ecrã Guiões como matriz
 * G1-G3 × B1-B3 × C1-C3, por isso o editor, as variantes para a Meta e o teleprompter funcionam logo.
 */

export interface Cliente {
  id: string
  nome: string
  nicho: string
  publico: string
  oferta: string
  tom: string
}

const CLIENTES_BASE: Cliente[] = [
  { id: 'elite', nome: 'Elite Agency', nicho: 'marca pessoal para consultores imobiliários', publico: 'Consultores imobiliários em Portugal que querem mais angariações e notoriedade', oferta: 'Presença digital completa: vídeos, redes e sistema de leads', tom: 'Direto, premium, confiante, sem jargão' },
  { id: 'goncalo', nome: 'Gonçalo Ramos', nicho: 'vendas e negócio (cofundador da Elite Agency)', publico: 'Consultores imobiliários e empreendedores em Portugal que querem vender mais', oferta: 'Método de vendas e presença digital da Elite Agency', tom: 'Direto, prático, próximo, focado em resultados' },
  { id: 'goldrajch', nome: 'Goldrajch', nicho: 'marketing digital e marcas (marca pessoal do Gui, @goldrajch_)', publico: 'Jovens 18-30 em Portugal interessados em marcas, negócio e redes sociais, sobretudo não-seguidores', oferta: 'Análises de como as marcas cresceram no digital e aulas de marca e comunicação', tom: 'Leve, natural, a falar para a câmara, curioso e confiante' },
]
const LS_CLIENTES = 'elite-clientes'
const LS_CLIENTES_VERSAO = 'elite-clientes-v'
const VERSAO_CLIENTES = 2 // v2 (02/12/2026): sai o Vitor, entram o Gonçalo Ramos e o Goldrajch
export const lerClientes = (): Cliente[] => {
  try {
    const v = JSON.parse(localStorage.getItem(LS_CLIENTES) ?? 'null') as Cliente[] | null
    if (!Array.isArray(v) || !v.length) return CLIENTES_BASE
    if (Number(localStorage.getItem(LS_CLIENTES_VERSAO) ?? 1) >= VERSAO_CLIENTES) return v
    const semVitor = v.filter((c) => c.id !== 'vitor')
    const novos = CLIENTES_BASE.filter((b) => !semVitor.some((c) => c.id === b.id))
    const lista = [...semVitor, ...novos]
    localStorage.setItem(LS_CLIENTES, JSON.stringify(lista))
    localStorage.setItem(LS_CLIENTES_VERSAO, String(VERSAO_CLIENTES))
    return lista
  } catch {
    return CLIENTES_BASE
  }
}
const gravarClientes = (l: Cliente[]): void => {
  try {
    localStorage.setItem(LS_CLIENTES, JSON.stringify(l))
  } catch {
    // sem localStorage: fica só nesta sessão
  }
}

const NOME_OBJ: Record<(typeof OBJETIVOS)[number], string> = { 'angariar-leads': 'Angariar leads', vender: 'Vender' }
const NOME_CONSC: Record<(typeof CONSCIENCIA)[number], string> = {
  inconsciente: 'Inconsciente',
  'consciente-problema': 'Consciente do problema',
  'consciente-solucao': 'Consciente da solução',
  'consciente-produto': 'Consciente do produto',
  'muito-consciente': 'Muito consciente',
}
const DURACOES = [15, 30, 45, 60, 90]
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

export function Viral({ espacoId, tendencia, onLimparTendencia, onFeito, onLigacoes }: {
  espacoId: number
  tendencia: Tendencia | null
  onLimparTendencia: () => void
  onFeito: (scriptId: number) => void
  onLigacoes: () => void
}) {
  const [clientes, setClientes] = useState<Cliente[]>(lerClientes)
  const [clienteId, setClienteId] = useState(clientes[0]?.id ?? 'elite')
  const cliente = clientes.find((c) => c.id === clienteId) ?? clientes[0]!
  const [tema, setTema] = useState('')
  const [contexto, setContexto] = useState<string | undefined>()
  const [plataforma, setPlataforma] = useState<(typeof PLATAFORMAS)[number]>('Reels')
  const [duracao, setDuracao] = useState(30)
  const [objetivo, setObjetivo] = useState<(typeof OBJETIVOS)[number]>('angariar-leads')
  const [consciencia, setConsciencia] = useState<(typeof CONSCIENCIA)[number]>('consciente-problema')
  const [aGerar, setAGerar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [semChave, setSemChave] = useState(false)
  const [editar, setEditar] = useState(false)

  useEffect(() => {
    window.api.elite.chaves().then((c) => setSemChave(!c.gemini)).catch(() => {})
  }, [])

  // Tendência vinda do ecrã Tendências ("Fazer guião").
  useEffect(() => {
    if (!tendencia) return
    setTema(tendencia.titulo)
    setContexto([tendencia.fonte, tendencia.meta].filter(Boolean).join(' · '))
  }, [tendencia])

  const mudarCliente = (campo: keyof Omit<Cliente, 'id'>, valor: string): void => {
    const l = clientes.map((c) => (c.id === cliente.id ? { ...c, [campo]: valor } : c))
    setClientes(l)
    gravarClientes(l)
  }
  const novoCliente = (): void => {
    const c: Cliente = { id: `c${Date.now()}`, nome: 'Novo cliente', nicho: '', publico: '', oferta: '', tom: '' }
    const l = [...clientes, c]
    setClientes(l)
    gravarClientes(l)
    setClienteId(c.id)
    setEditar(true)
  }

  const gerar = async (): Promise<void> => {
    setAGerar(true)
    setErro(null)
    const pedido: PedidoGuiao = {
      espacoId,
      tema: tema.trim(),
      ...(contexto ? { contextoTendencia: contexto } : {}),
      cliente: cliente.nome,
      publico: cliente.publico,
      oferta: cliente.oferta,
      tom: cliente.tom,
      nicho: cliente.nicho || 'geral',
      plataforma,
      duracaoSeg: duracao,
      objetivo,
      consciencia,
    }
    try {
      const r = await window.api.elite.gerarGuiao(pedido)
      onLimparTendencia()
      onFeito(r.scriptId)
    } catch (x) {
      setErro(msg(x))
    } finally {
      setAGerar(false)
    }
  }

  return (
    <div className="pad wide viral">
      <header className="tend-h">
        <div>
          <h1>Guiões virais que vendem</h1>
          <p className="mut">Três conceitos com hook, retenção, payoff e um CTA que capta leads, na voz da Elite e em PT-PT. Entram no ecrã Guiões, prontos para o teleprompter.</p>
        </div>
      </header>

      {semChave && (
        <div className="empty" style={{ marginBottom: 16 }}>
          <h3>Falta a chave do Gemini</h3>
          <p>Põe a tua chave em Ligações. Fica cifrada neste PC e nunca sai da app.</p>
          <button type="button" className="btn pri" onClick={onLigacoes}>Abrir Ligações</button>
        </div>
      )}

      <section className="card stack">
        <div className="viral-topo">
          <label className="fld">
            <span className="lbl">Tema ou tendência</span>
            <textarea className="inp" rows={3} maxLength={400} placeholder="Ex.: taxas de juro descem em dezembro" value={tema} onChange={(e) => { setTema(e.target.value); setContexto(undefined) }} />
            {contexto && (
              <span className="mut small viral-ctx">
                Da tendência: {contexto}
                <button type="button" className="linkbtn" aria-label="Tirar contexto" onClick={() => { setContexto(undefined); onLimparTendencia() }}><X size={12} /></button>
              </span>
            )}
          </label>
          <div className="fld">
            <span className="lbl">Cliente</span>
            <select className="inp" value={cliente.id} onChange={(e) => setClienteId(e.target.value)}>
              {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
            <span className="mut small">{cliente.publico}</span>
            <span className="viral-links">
              <button type="button" className="linkbtn small" onClick={() => setEditar((v) => !v)}>{editar ? 'Fechar' : 'Editar cliente'}</button>
              <button type="button" className="linkbtn small" onClick={novoCliente}>Novo cliente</button>
            </span>
          </div>
        </div>

        {editar && (
          <div className="subcard viral-cliente">
            {(['nome', 'nicho', 'publico', 'oferta', 'tom'] as const).map((k) => (
              <label key={k} className="fld">
                <span className="lbl">{{ nome: 'Nome', nicho: 'Nicho', publico: 'Público-alvo', oferta: 'Oferta', tom: 'Tom de voz' }[k]}</span>
                <input className="inp" maxLength={k === 'nome' || k === 'nicho' ? 80 : 400} value={cliente[k]} onChange={(e) => mudarCliente(k, e.target.value)} />
              </label>
            ))}
          </div>
        )}

        <div className="viral-opcoes">
          <div className="fld">
            <span className="lbl">Plataforma</span>
            <div className="seg" role="radiogroup">
              {PLATAFORMAS.map((p) => <button key={p} type="button" role="radio" aria-checked={plataforma === p} className={plataforma === p ? 'on' : ''} onClick={() => setPlataforma(p)}>{p}</button>)}
            </div>
          </div>
          <div className="fld">
            <span className="lbl">Duração</span>
            <div className="seg" role="radiogroup">
              {DURACOES.map((d) => <button key={d} type="button" role="radio" aria-checked={duracao === d} className={duracao === d ? 'on' : ''} onClick={() => setDuracao(d)}>{d}s</button>)}
            </div>
          </div>
          <div className="fld">
            <span className="lbl">Objetivo</span>
            <div className="seg" role="radiogroup">
              {OBJETIVOS.map((o) => <button key={o} type="button" role="radio" aria-checked={objetivo === o} className={objetivo === o ? 'on' : ''} onClick={() => setObjetivo(o)}>{NOME_OBJ[o]}</button>)}
            </div>
          </div>
          <label className="fld">
            <span className="lbl">Consciência do público</span>
            <select className="inp" value={consciencia} onChange={(e) => setConsciencia(e.target.value as typeof consciencia)}>
              {CONSCIENCIA.map((c) => <option key={c} value={c}>{NOME_CONSC[c]}</option>)}
            </select>
          </label>
        </div>

        <div className="acts">
          <button type="button" className="btn pri" onClick={() => void gerar()} disabled={aGerar || tema.trim().length < 3}>
            {aGerar ? <span className="spin" /> : <Sparkles size={14} />}
            {aGerar ? 'A escrever 3 guiões (até 1-2 min)…' : 'Gerar 3 guiões'}
          </button>
          {erro && <span className="err" role="alert">{erro}</span>}
        </div>
      </section>
    </div>
  )
}
