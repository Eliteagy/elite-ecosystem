// Publicar para clientes: seletor de cliente (Conteúdo → Publicar) e grelha cliente × rede (Conta → Ligações).
// Instagram, Facebook e YouTube: o cliente dá acesso ao Gui e o Gui liga aqui. TikTok, LinkedIn e Pinterest:
// o Gui envia um link e o cliente liga no telemóvel dele (chega pelo agendador na nuvem).
import { useCallback, useEffect, useState } from 'react'
import { Copy, Link2, Plus, X } from 'lucide-react'
import { CLIENTE_EU, INFO_REDES, REDES, type ClientePub, type EstadoRede, type PaginaMeta, type Rede } from '../../shared/publicar'
import { Icone, msg } from './publicarUi'
import './publicar.css'

const POR_LINK: readonly Rede[] = ['tiktok', 'linkedin', 'pinterest']
const CORES = ['#7fb3ff', '#e7a6c4', '#8fd6a8', '#c9a7ff', '#ffb37f', '#7fe0e0']
const iniciais = (c: ClientePub): string => (c.id === 0 ? 'EU' : c.nome.trim().charAt(0).toUpperCase())

export function Bola({ c }: { c: ClientePub }) {
  return <i className="pub-bola" style={{ background: c.cor }} aria-hidden>{iniciais(c)}</i>
}

export function useClientes(): { clientes: ClientePub[]; recarregar: () => Promise<void>; erro: string | null } {
  const [clientes, setClientes] = useState<ClientePub[]>([CLIENTE_EU])
  const [erro, setErro] = useState<string | null>(null)
  const recarregar = useCallback(async () => {
    try {
      setClientes(await window.api.publicar.clientes())
    } catch (e) {
      setErro(msg(e))
    }
  }, [])
  useEffect(() => {
    void recarregar()
  }, [recarregar])
  return { clientes, recarregar, erro }
}

/** Campo para criar um cliente sem diálogos do sistema. */
function NovoCliente({ n, onCriado, onFechar }: { n: number; onCriado: (c: ClientePub) => void; onFechar: () => void }) {
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const criar = async (): Promise<void> => {
    try {
      onCriado(await window.api.publicar.criarCliente(nome, CORES[n % CORES.length]))
    } catch (e) {
      setErro(msg(e))
    }
  }
  return (
    <span className="pub-novo">
      <input className="inp sm" autoFocus maxLength={80} placeholder="Nome do cliente" aria-label="Nome do cliente" value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && nome.trim().length >= 2) void criar(); if (e.key === 'Escape') onFechar() }} />
      <button type="button" className="btn pri sm" disabled={nome.trim().length < 2} onClick={() => void criar()}>Criar</button>
      <button type="button" className="btn sm" aria-label="Cancelar" onClick={onFechar}><X size={12} /></button>
      {erro && <span className="err small">{erro}</span>}
    </span>
  )
}

/** Conteúdo → Publicar: "Publicar para  Eu · Cliente A · Cliente B · + Cliente". */
export function SeletorCliente({ clientes, atual, onEscolher, onCriado }: { clientes: ClientePub[]; atual: number; onEscolher: (id: number) => void; onCriado: (c: ClientePub) => void }) {
  const [novo, setNovo] = useState(false)
  return (
    <div className="pub-clis" role="radiogroup" aria-label="Publicar para">
      <span className="mut small">Publicar para</span>
      {clientes.map((c) => (
        <button key={c.id} type="button" role="radio" aria-checked={c.id === atual} className={`pub-cli ${c.id === atual ? 'on' : ''}`} onClick={() => onEscolher(c.id)}>
          <Bola c={c} />
          {c.nome}
        </button>
      ))}
      {novo ? (
        <NovoCliente n={clientes.length} onFechar={() => setNovo(false)} onCriado={(c) => { setNovo(false); onCriado(c) }} />
      ) : (
        <button type="button" className="pub-cli add" onClick={() => setNovo(true)}><Plus size={12} /> Cliente</button>
      )}
    </div>
  )
}

type Linha = { cliente: ClientePub; redes: EstadoRede[] }

/** Conta → Ligações → Redes dos clientes. A linha "Eu" mostra as tuas contas (liga-se em "Redes para publicar"). */
export function RedesClientes() {
  const { clientes, recarregar } = useClientes()
  const [linhas, setLinhas] = useState<Linha[]>([])
  const [aLigar, setALigar] = useState<string | null>(null)
  const [paginas, setPaginas] = useState<{ cliente: ClientePub; lista: PaginaMeta[] } | null>(null)
  const [link, setLink] = useState<{ cliente: ClientePub; url: string; expira: string; redes: Rede[] } | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [novo, setNovo] = useState(false)
  const [arquivar, setArquivar] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setLinhas(await Promise.all(clientes.map(async (c) => ({ cliente: c, redes: await window.api.publicar.redes(c.id) }))))
  }, [clientes])
  useEffect(() => {
    carregar().catch((e) => setErro(msg(e)))
    // um cliente ligou pelo link: atualiza já
    return window.api.publicar.aoEvento((e) => {
      if (e.tipo === 'ligacao') void carregar()
    })
  }, [carregar])

  const correr = async (f: () => Promise<unknown>): Promise<void> => {
    setErro(null)
    try {
      await f()
      await carregar()
    } catch (e) {
      setErro(msg(e))
    }
  }
  const ligar = (c: ClientePub, r: Rede): Promise<void> =>
    correr(async () => {
      setALigar(`${c.id}-${r}`)
      try {
        const out = await window.api.publicar.ligar(r, c.id)
        if (out.paginas) setPaginas({ cliente: c, lista: out.paginas })
      } finally {
        setALigar(null)
      }
    })
  const enviarLink = (c: ClientePub, redes: EstadoRede[]): Promise<void> =>
    correr(async () => {
      const faltam = POR_LINK.filter((r) => !redes.find((x) => x.rede === r)?.ligada)
      const alvo = faltam.length ? faltam : [...POR_LINK]
      const l = await window.api.publicar.linkCliente(c.id, alvo)
      setLink({ cliente: c, ...l, redes: alvo })
      setCopiado(false)
    })
  const copiar = async (): Promise<void> => {
    if (!link) return
    await navigator.clipboard.writeText(link.url)
    setCopiado(true)
  }

  return (
    <section className="card stack pub-cg" style={{ marginBottom: 16 }}>
      <div className="card-h" style={{ marginBottom: 0 }}>
        <h3>Redes dos clientes</h3>
        {novo ? (
          <NovoCliente n={clientes.length} onFechar={() => setNovo(false)} onCriado={() => { setNovo(false); void recarregar() }} />
        ) : (
          <button type="button" className="btn pri sm" onClick={() => setNovo(true)}><Plus size={14} /> Novo cliente</button>
        )}
      </div>
      <p className="mut" style={{ margin: 0 }}>
        Instagram, Facebook e YouTube: o cliente dá-te acesso (Página partilhada com o teu Business, ou tu como gestor do canal) e ligas tu aqui com o teu login.
        TikTok, LinkedIn e Pinterest: envias um link e ele liga no telemóvel dele; a conta aparece aqui sozinha.
      </p>
      <div className="pub-cg-tab" role="table" aria-label="Redes dos clientes">
        <div className="pub-cg-l cab" role="row">
          <span role="columnheader">Cliente</span>
          {REDES.map((r) => <span key={r} role="columnheader"><Icone r={r} /> {INFO_REDES[r].nome}</span>)}
          <span />
        </div>
        {linhas.map(({ cliente: c, redes }) => (
          <div key={c.id} className="pub-cg-l" role="row">
            <span className="pub-cg-n" role="cell"><Bola c={c} /> {c.nome}</span>
            {REDES.map((r) => {
              const e = redes.find((x) => x.rede === r)
              const porLink = POR_LINK.includes(r) && c.id !== 0
              return (
                <span key={r} className="pub-cg-c" role="cell">
                  {e?.ligada ? (
                    <>
                      <span className="pub-st ok" title={e.conta ?? ''}>● {e.conta}</span>
                      {c.id !== 0 && <button type="button" className="pub-link mut" onClick={() => void correr(() => window.api.publicar.desligar(r, c.id))}>Desligar</button>}
                    </>
                  ) : c.id === 0 ? (
                    <span className="pub-st mut">{e?.configurada ? 'Por ligar' : 'Sem app'}</span>
                  ) : porLink ? (
                    <span className="pub-st warn">○ Por link</span>
                  ) : (
                    <>
                      <span className="pub-st warn">○ Não ligado</span>
                      {aLigar === `${c.id}-${r}` ? (
                        <button type="button" className="btn sm" title="Fecha o login no browser e cancela" onClick={() => void window.api.publicar.cancelarLogin()}>A aguardar… Cancelar</button>
                      ) : (
                        <button type="button" className="btn sm" disabled={!e?.configurada || aLigar !== null} title={e?.configurada ? '' : 'Configura primeiro a app em Redes para publicar'} onClick={() => void ligar(c, r)}>Ligar</button>
                      )}
                    </>
                  )}
                </span>
              )
            })}
            <span className="pub-cg-a" role="cell">
              {c.id !== 0 && (
                <>
                  <button type="button" className="btn sm pub-ouro" onClick={() => void enviarLink(c, redes)}><Link2 size={12} /> Enviar link</button>
                  {arquivar === c.id ? (
                    <span className="small">Arquivar e apagar as contas? <button type="button" className="pub-link" onClick={() => void correr(async () => { await window.api.publicar.arquivarCliente(c.id); setArquivar(null); await recarregar() })}>Sim</button> · <button type="button" className="pub-link" onClick={() => setArquivar(null)}>Não</button></span>
                  ) : (
                    <button type="button" className="pub-link mut" onClick={() => setArquivar(c.id)}>Arquivar</button>
                  )}
                </>
              )}
            </span>
          </div>
        ))}
      </div>

      {link && (
        <div className="pub-aviso pub-cg-link">
          <b>Link para {link.cliente.nome}</b>
          <code className="pub-cg-url">{link.url}</code>
          <button type="button" className="btn sm" onClick={() => void copiar()}><Copy size={12} /> {copiado ? 'Copiado' : 'Copiar'}</button>
          <span className="mut small">válido até {new Date(link.expira).toLocaleDateString('pt-PT')} · {link.redes.map((r) => INFO_REDES[r].nome).join(', ')}</span>
          <button type="button" className="btn sm" aria-label="Fechar" onClick={() => setLink(null)}><X size={12} /></button>
        </div>
      )}
      {paginas && (
        <div className="pub-aviso pub-cg-link">
          <b>Página do Facebook de {paginas.cliente.nome}</b>
          {paginas.lista.map((p) => (
            <button key={p.id} type="button" className="pub-cli" onClick={() => void correr(async () => { await window.api.publicar.escolherPagina(paginas.cliente.id, p.id); setPaginas(null) })}>
              {p.nome}{p.instagram ? ` · ${p.instagram}` : ' · sem Instagram'}
            </button>
          ))}
          <button type="button" className="btn sm" aria-label="Fechar" onClick={() => setPaginas(null)}><X size={12} /></button>
        </div>
      )}
      {erro && <p className="err" role="alert">{erro}</p>}
    </section>
  )
}
