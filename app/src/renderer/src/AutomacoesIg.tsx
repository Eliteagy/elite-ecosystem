// Conteúdo → Automações: respostas automáticas no Instagram, tipo ManyChat (mock design/mock-automacoes-B.png).
// As regras ficam no PC. A ligação à conta (webhook no agendador) vem depois: até lá os números ficam vazios.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { History, Plus } from 'lucide-react'
import type { ClientePub } from '../../shared/publicar'
import { CLIENTE_EU } from '../../shared/publicar'
import { LIMITES, regraNova, type EstadoAutomacoes, type IdCartao, type PassoFluxo, type RegraIg, type RegraLocal } from '../../shared/ig-automacoes'
import { AutomacoesQuadro } from './AutomacoesQuadro'
import { AutomacoesPainel } from './AutomacoesPainel'
import './automacoes.css'

const novoId = (): string => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`

export function AutomacoesIg() {
  const [estado, setEstado] = useState<EstadoAutomacoes | null>(null)
  const [erroCarregar, setErroCarregar] = useState('')
  const [clientes, setClientes] = useState<ClientePub[]>([CLIENTE_EU])
  const [cliente, setCliente] = useState(0)
  const [atual, setAtual] = useState<RegraLocal | null>(null)
  const [sujo, setSujo] = useState(false)
  const [sel, setSel] = useState<IdCartao>('gatilho')
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'err'; texto: string } | null>(null)
  const [aGuardar, setAGuardar] = useState(false)

  const carregar = useCallback(async () => {
    try {
      setEstado(await window.api.automacoes.estado())
      setErroCarregar('')
    } catch (e) {
      setErroCarregar(e instanceof Error ? e.message : String(e))
    }
  }, [])
  useEffect(() => {
    void carregar()
    window.api.publicar.clientes().then((l) => setClientes([CLIENTE_EU, ...l.filter((c) => c.id !== 0)])).catch(() => undefined)
  }, [carregar])

  const daConta = useMemo(() => (estado?.regras ?? []).filter((r) => r.cliente === cliente), [estado, cliente])
  // ao mudar de conta (ou ao carregar), abre a primeira regra dessa conta
  useEffect(() => {
    if (!estado) return
    if (atual && atual.cliente === cliente) return
    setAtual(daConta[0] ?? null)
    setSujo(false)
    setSel('gatilho')
  }, [estado, cliente, daConta, atual])

  const abrir = (r: RegraLocal): void => {
    if (sujo && !window.confirm('Há alterações por guardar nesta regra. Sair sem guardar?')) return
    setAtual(r)
    setSujo(false)
    setSel('gatilho')
    setMsg(null)
  }
  const muda = (f: (r: RegraIg) => RegraIg): void => {
    setAtual((a) => (a ? { ...a, regra: f(a.regra) } : a))
    setSujo(true)
    setMsg(null)
  }
  const mover = (id: IdCartao, x: number, y: number): void => {
    setAtual((a) => (a ? { ...a, posicoes: { ...a.posicoes, [id]: { x, y } } } : a))
    setSujo(true)
  }
  const nova = (): void => {
    const r = regraNova(novoId(), cliente)
    abrir(r)
    setSujo(true)
  }
  const guardar = async (): Promise<void> => {
    if (!atual) return
    setAGuardar(true)
    try {
      const r = await window.api.automacoes.guardar(atual)
      if (!r.ok) return setMsg({ tipo: 'err', texto: r.erro })
      setAtual(r.regra)
      setSujo(false)
      setMsg(r.aviso ? { tipo: 'err', texto: r.aviso } : { tipo: 'ok', texto: estado?.contas[cliente] ? 'Guardada e enviada para o agendador.' : 'Guardada no PC. Liga a conta para começar a responder.' })
      await carregar()
    } catch (e) {
      setMsg({ tipo: 'err', texto: e instanceof Error ? e.message : String(e) })
    } finally {
      setAGuardar(false)
    }
  }
  const [aLigar, setALigar] = useState(false)
  const ligar = async (): Promise<void> => {
    setALigar(true)
    try {
      const l = await window.api.automacoes.ligar(cliente)
      setMsg(l.aviso ? { tipo: 'err', texto: l.aviso } : { tipo: 'ok', texto: `Ligada a ${l.conta.nome}. As regras desta conta foram enviadas para o agendador.` })
      await carregar()
    } catch (e) {
      setMsg({ tipo: 'err', texto: (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') })
    } finally {
      setALigar(false)
    }
  }
  const apagar = async (): Promise<void> => {
    if (!atual || !window.confirm(`Apagar a regra "${atual.regra.nome}"?`)) return
    const guardada = estado?.regras.some((r) => r.regra.id === atual.regra.id)
    if (guardada) await window.api.automacoes.apagar(atual.regra.id)
    setAtual(null)
    setSujo(false)
    await carregar()
  }
  const juntarPasso = (p: PassoFluxo): void => {
    if (!atual || atual.regra.passos.length >= LIMITES.passos) return
    const i = atual.regra.passos.length
    muda((r) => ({ ...r, passos: [...r.passos, p] }))
    setSel(`passo-${i}`)
  }

  if (erroCarregar) return <div className="pad"><p className="err">Não consegui ler as automações: {erroCarregar}. Reinicia a app e tenta outra vez.</p></div>
  if (!estado) return <div className="pad"><p className="mut"><span className="spin" /> A carregar…</p></div>

  const r = atual?.regra
  const num = r ? estado.numeros[r.id] : undefined
  const listaPills = atual && !daConta.some((x) => x.regra.id === atual.regra.id) ? [...daConta, atual] : daConta
  const cheio = !!r && r.passos.length >= LIMITES.passos

  return (
    <div className="aut">
      <div className="aut-top">
        <label className="aut-conta">
          Conta:
          <select value={cliente} onChange={(e) => { if (!sujo || window.confirm('Há alterações por guardar. Mudar de conta sem guardar?')) { setAtual(null); setSujo(false); setCliente(Number(e.target.value)) } }}>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.id === 0 ? 'Eu' : c.nome}</option>)}
          </select>
        </label>
        {estado.contas[cliente] ? (
          <span className="aut-estado ok" title="As regras desta conta respondem a partir do agendador na nuvem.">Ligada · {estado.contas[cliente]!.nome}</span>
        ) : (
          <button type="button" className="aut-estado" disabled={aLigar} title="Usa o Instagram já ligado no Publicar e envia as regras para o agendador." onClick={() => void ligar()}>{aLigar ? 'A ligar…' : 'Ligar conta'}</button>
        )}
        <div className="aut-esp" />
        <div className="aut-regras">
          {listaPills.map((x) => (
            <button key={x.regra.id} type="button" className={`aut-pill ${atual?.regra.id === x.regra.id ? 'on' : ''}`} onClick={() => atual?.regra.id !== x.regra.id && abrir(x)}>
              <span className={`aut-dot ${x.regra.ativa ? '' : 'off'}`} />{x.regra.nome}
            </button>
          ))}
        </div>
        <button type="button" className="btn" onClick={nova}><Plus size={14} /> Nova regra</button>
        {r && (
          <label className="aut-tog">
            <input type="checkbox" checked={r.ativa} onChange={(e) => muda((x) => ({ ...x, ativa: e.target.checked }))} />
            <span />Ativa
          </label>
        )}
        {r && <button type="button" className="btn pri" disabled={aGuardar || !sujo} onClick={() => void guardar()}>{aGuardar ? 'A guardar…' : sujo ? 'Guardar' : 'Guardado'}</button>}
      </div>
      {msg && <p className={`aut-msg ${msg.tipo}`}>{msg.texto}</p>}

      {!r || !atual ? (
        <div className="aut-vazio">
          <h2>Responde sozinho a quem comenta</h2>
          <p className="mut">Alguém comenta uma palavra (ex.: "arroz") num post e recebe logo uma DM com um botão, o link e, se quiseres, o pedido de email.</p>
          <button type="button" className="btn pri" onClick={nova}><Plus size={14} /> Criar a primeira regra</button>
        </div>
      ) : (
        <div className="aut-corpo">
          <AutomacoesQuadro
            regra={r}
            posicoes={atual.posicoes}
            sel={sel}
            onSel={(id) => id && setSel(id)}
            onMover={mover}
            onAjustar={() => { setAtual((a) => (a ? { ...a, posicoes: {} } : a)); setSujo(true) }}
            extra={
              <>
                <div className="aut-nums">
                  {([['Comentários', num?.comentarios], ['DMs enviadas', num?.dms], ['Clicaram', num?.cliques], ['Emails', num?.emails], ['Na fila', num?.fila]] as const).map(([l, v]) => (
                    <div key={l} className="aut-num"><small>{l}</small><b>{estado.contas[cliente] && v !== undefined ? v : '—'}</b></div>
                  ))}
                  <button type="button" className="btn aut-hist" disabled title="Fica disponível quando a conta estiver ligada."><History size={13} /> Histórico</button>
                  {!estado.contas[cliente] && <span className="aut-nota">Os números aparecem depois de ligar a conta.</span>}
                  {estado.aviso && <span className="aut-nota">{estado.aviso}</span>}
                </div>
                <div className="aut-paleta">
                  <button type="button" disabled={cheio} onClick={() => juntarPasso({ tipo: 'texto', texto: 'Mensagem nova' })}>+ Mensagem</button>
                  <button type="button" disabled={cheio} onClick={() => juntarPasso({ tipo: 'botao', texto: 'Pronto para o próximo passo?', botao: 'Continuar' })}>+ Botão</button>
                  <button type="button" disabled={cheio} onClick={() => juntarPasso({ tipo: 'link', texto: 'Aqui está 👇', botao: 'Abrir', url: 'https://' })}>+ Link</button>
                  <button type="button" disabled={r.seguirObrigatorio} onClick={() => { muda((x) => ({ ...x, seguirObrigatorio: true })); setSel('seguir') }}>+ Seguir</button>
                  <button type="button" disabled={r.pedirEmail} onClick={() => { muda((x) => ({ ...x, pedirEmail: true })); setSel('email') }}>+ Email</button>
                  <button type="button" disabled={r.respostaPublica.length > 0} onClick={() => { muda((x) => ({ ...x, respostaPublica: ['Enviei-te DM {nome} 👀'] })); setSel('publica') }}>+ Resposta pública</button>
                </div>
              </>
            }
          />
          <AutomacoesPainel sel={sel} regra={r} muda={muda} onSel={(id) => id && setSel(id)} onApagar={() => void apagar()} />
        </div>
      )}
    </div>
  )
}
