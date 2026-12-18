import { useCallback, useEffect, useMemo, useState } from 'react'
import { Copy, ExternalLink, LogIn, RefreshCw, Search, Sparkles, X } from 'lucide-react'
import type { Chamada, ContactoCrm, EstadoChamadas, FechoChamada } from '../../shared/chamadas'
import type { SessaoGravacao } from '../../shared/gravador'
import { BotaoGravar, NovaGravacao, PlayerGravacao } from './GravarChamada'
import './chamadas.css'
import './gravador.css'

/** Agência → Chamadas (mock design/mock-chamadas.png): lista à esquerda, chamada aberta à direita. */

const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const dd = (n: number): string => String(n).padStart(2, '0')
const curta = (iso: string): string => {
  const d = new Date(iso)
  return `${DIAS[d.getDay()]} ${dd(d.getDate())}/${dd(d.getMonth() + 1)}`
}
const longa = (iso: string): string => {
  const d = new Date(iso)
  const dia = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][d.getDay()]
  return `${dia}, ${dd(d.getDate())}/${dd(d.getMonth() + 1)}/${d.getFullYear()} · ${dd(d.getHours())}:${dd(d.getMinutes())}`
}
const nomeDe = (c: Chamada): string => c.contacto?.nome ?? c.convidado?.nome ?? (c.titulo === 'Reunião' ? 'Sem lead' : c.titulo)
const corNota = (n: number | undefined): string => (n === undefined ? '' : n >= 7 ? 's8' : n >= 4 ? 's5' : 's3')
const estaSemana = (iso: string): boolean => {
  const h = new Date()
  const seg = new Date(h.getFullYear(), h.getMonth(), h.getDate() - ((h.getDay() + 6) % 7))
  return new Date(iso) >= seg
}

type Filtro = 'todas' | 'sem' | 'semana' | FechoChamada

const NOME_FECHO: Record<FechoChamada, string> = { fechado: 'Fechado', nao_fechado: 'Não fechado', por_fechar: 'Por fechar' }
const ORDEM_FECHO: FechoChamada[] = ['por_fechar', 'fechado', 'nao_fechado']

export function Chamadas({ onAbrirCrm }: { onAbrirCrm: (caminho: string) => void }) {
  const [estado, setEstado] = useState<EstadoChamadas | null>(null)
  const [lista, setLista] = useState<Chamada[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [erro, setErro] = useState<string | null>(null)
  const [aLigar, setALigar] = useState(false)
  const [progresso, setProgresso] = useState<string | null>(null)
  const [aGravar, setAGravar] = useState<SessaoGravacao | null>(null)
  const [nova, setNova] = useState(false)

  const carregar = useCallback(async () => {
    const [e, l, g] = await Promise.all([window.api.chamadas.estado(), window.api.chamadas.listar(), window.api.gravador.atual()])
    setEstado(e)
    setLista(l)
    setAGravar(g)
    setSel((s) => (s !== null && l.some((x) => x.id === s) ? s : (l[0]?.id ?? null)))
  }, [])

  useEffect(() => {
    carregar().catch((x) => setErro(msg(x)))
    return window.api.chamadas.aoEvento((e) => {
      if (e.tipo === 'gravacao') {
        void carregar()
        if (e.id) setSel((s) => s ?? e.id)
      } else if (e.tipo === 'progresso') {
        setProgresso(`A importar ${e.feitas} de ${e.total}…`)
        if (e.feitas % 5 === 0) void carregar()
      } else {
        setProgresso(null)
        if (e.erro) setErro(e.erro)
        void carregar()
      }
    })
  }, [carregar])

  const atualizar = (): void => {
    setErro(null)
    setProgresso('A procurar notas novas…')
    window.api.chamadas.atualizar().catch((x) => (setErro(msg(x)), setProgresso(null)))
  }
  const ligar = (): void => {
    setErro(null)
    setALigar(true)
    window.api.chamadas
      .ligar()
      .then((e) => (setEstado(e), setProgresso('A importar as chamadas…')))
      .catch((x) => setErro(msg(x)))
      .finally(() => setALigar(false))
  }
  // Trocar de conta Google: as chamadas já importadas ficam; a seguir importa as da conta nova.
  const trocarConta = (): void => {
    setErro(null)
    setALigar(true)
    window.api.chamadas
      .desligar()
      .then(() => window.api.chamadas.ligar())
      .then((e) => (setEstado(e), setProgresso('A importar as chamadas…')))
      .catch((x) => (setErro(msg(x)), void window.api.chamadas.estado().then(setEstado)))
      .finally(() => setALigar(false))
  }
  const trocar = (c: Chamada): void => setLista((l) => l.map((x) => (x.id === c.id ? c : x)))

  const semLead = lista.filter((c) => !c.contacto).length
  const visiveis = useMemo(
    () => lista.filter((c) => (filtro === 'sem' ? !c.contacto : filtro === 'semana' ? estaSemana(c.inicio) : filtro === 'todas' ? true : c.fecho === filtro)),
    [lista, filtro],
  )
  const contaFecho = (f: FechoChamada): number => lista.filter((c) => c.fecho === f).length
  const aberta = lista.find((c) => c.id === sel) ?? null

  const semGoogle = !!estado && !estado.ligada
  const gravadas = lista.filter((c) => c.origem === 'gravador').length

  return (
    <div className="cham">
      <Cabecalho>
        <span className="mut small">
          {progresso ??
            `${semGoogle ? 'Google por ligar' : estado?.ultimaVez ? `Atualizado ${curta(estado.ultimaVez)} ${new Date(estado.ultimaVez).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}` : 'Ainda não atualizado'} · ${lista.length} chamadas${gravadas ? ` · ${gravadas} gravadas` : ''}`}
        </span>
        {!semGoogle && estado?.conta && <span className="mut small" title="Conta Google de onde vêm as Notas do Gemini">{estado.conta}</span>}
        {!semGoogle && (
          <button type="button" className="btn sm" disabled={!!progresso || aLigar} onClick={trocarConta}>
            {aLigar ? <span className="spin" /> : <LogIn size={13} />} {aLigar ? 'À espera do login…' : 'Trocar conta'}
          </button>
        )}
        {!semGoogle && (
          <button type="button" className="btn sm" disabled={!!progresso} onClick={atualizar}>
            <RefreshCw size={13} /> Atualizar
          </button>
        )}
        <BotaoGravar atual={aGravar} onNova={() => setNova(true)} />
      </Cabecalho>
      {nova && <NovaGravacao onFechar={() => (setNova(false), void carregar())} />}
      {semGoogle && (
        <div className="cham-google">
          <span className="mut small">Liga a conta Google para importar também as Notas do Gemini de cada Meet (só leitura: Drive e Calendar).</span>
          {!estado?.configurada && <span className="err small">Primeiro guarda o Client ID e o Client Secret da app Google em Conta → Ligações → YouTube.</span>}
          <button type="button" className="btn sm" disabled={aLigar || !estado?.configurada} onClick={ligar}>
            {aLigar ? <span className="spin" /> : <LogIn size={13} />} {aLigar ? 'À espera do login no browser…' : 'Ligar Google'}
          </button>
        </div>
      )}
      {erro && <p className="err cham-erro">{erro}</p>}
      <div className="cham-grid">
        <div className="cham-lst">
          <div className="cham-fil">
            {(['todas', 'sem', 'semana'] as Filtro[]).map((f) => (
              <button key={f} type="button" className={`cham-chip${filtro === f ? ' on' : ''}`} onClick={() => setFiltro(f)}>
                {f === 'todas' ? 'Todas' : f === 'sem' ? `Sem lead · ${semLead}` : 'Esta semana'}
              </button>
            ))}
            {ORDEM_FECHO.map((f) => (
              <button key={f} type="button" className={`cham-chip f-${f}${filtro === f ? ' on' : ''}`} onClick={() => setFiltro(f)}>
                {NOME_FECHO[f]} · {contaFecho(f)}
              </button>
            ))}
          </div>
          <div className="cham-itens">
            {!visiveis.length && <p className="mut pad">{progresso ? 'A importar…' : 'Nenhuma chamada aqui. Carrega em "Gravar chamada" na próxima.'}</p>}
            {visiveis.map((c) => (
              <button key={c.id} type="button" className={`cham-it${c.id === sel ? ' on' : ''}`} onClick={() => setSel(c.id)}>
                <b>{nomeDe(c)}</b>
                <span className={`cham-sc ${corNota(c.analise?.nota)}`}>{c.analise ? c.analise.nota : '–'}</span>
                <small>
                  <span className={`grav-o ${c.origem === 'gravador' ? 'g' : 'n'}`}>{c.origem === 'gravador' ? 'Gravada' : 'Gemini'}</span>
                  {c.gravacao && c.gravacao.estado !== 'pronta'
                    ? c.gravacao.estado === 'a transcrever'
                      ? `A transcrever… ${c.gravacao.progresso ?? 0} %`
                      : c.gravacao.estado === 'a gravar'
                        ? 'A gravar…'
                        : 'Falhou'
                    : [c.contacto?.empresa, curta(c.inicio), c.duracaoMin ? `${c.duracaoMin} min` : null].filter(Boolean).join(' · ')}
                </small>
                {!c.contacto && <span className="cham-sem">● escolher lead</span>}
                <span className={`cham-fe f-${c.fecho}`}>{NOME_FECHO[c.fecho]}</span>
              </button>
            ))}
          </div>
        </div>
        {aberta ? <Detalhe key={aberta.id} c={aberta} onMudou={trocar} onAbrirCrm={onAbrirCrm} /> : <div className="cham-det mut pad">Escolhe uma chamada.</div>}
      </div>
    </div>
  )
}

function Cabecalho({ children }: { children?: React.ReactNode }) {
  return (
    <div className="cham-cab">
      <div>
        <h1>Chamadas</h1>
        <p className="mut">Chamadas gravadas aqui e Notas do Gemini de cada Meet, analisadas e ligadas ao lead certo.</p>
      </div>
      <div className="cham-acts">{children}</div>
    </div>
  )
}

function Detalhe({ c, onMudou, onAbrirCrm }: { c: Chamada; onMudou: (c: Chamada) => void; onAbrirCrm: (caminho: string) => void }) {
  const [erro, setErro] = useState<string | null>(null)
  const [aTrabalhar, setATrabalhar] = useState<string | null>(null)
  const [verNotas, setVerNotas] = useState(false)
  const [copiado, setCopiado] = useState(false)
  const a = c.analise

  const correr = (nome: string, p: Promise<Chamada>): void => {
    setErro(null)
    setATrabalhar(nome)
    p.then(onMudou)
      .catch((x) => setErro(msg(x)))
      .finally(() => setATrabalhar(null))
  }
  const copiar = (): void => {
    if (!a?.mensagem) return
    void navigator.clipboard.writeText(a.mensagem).then(() => {
      setCopiado(true)
      setTimeout(() => setCopiado(false), 1500)
    })
  }
  const caminhoCrm = c.contacto ? (c.contacto.tipo === 'cliente' ? `/fichas/${c.contacto.id}` : '/leads') : null

  return (
    <div className="cham-det">
      <div className="cham-dh">
        <div>
          <h2>{nomeDe(c)}{c.contacto?.empresa ? ` · ${c.contacto.empresa}` : ''}</h2>
          <div className="mut small">
            {[longa(c.inicio), c.duracaoMin ? `${c.duracaoMin} min` : null, c.meet ? `Meet ${c.meet}` : null, c.contacto ? (c.contacto.tipo === 'cliente' ? 'cliente do CRM' : 'lead do CRM') : null].filter(Boolean).join(' · ')}
          </div>
        </div>
        <div className="cham-dh-a">
          <div className="cham-fecho" role="group" aria-label="Estado do negócio">
            {ORDEM_FECHO.map((f) => (
              <button key={f} type="button" className={`f-${f}${c.fecho === f ? ' on' : ''}`} aria-pressed={c.fecho === f} disabled={!!aTrabalhar} onClick={() => c.fecho !== f && correr('fecho', window.api.chamadas.definirFecho(c.id, f))}>
                {NOME_FECHO[f]}
              </button>
            ))}
          </div>
          {caminhoCrm && (
            <button type="button" className="btn sm" onClick={() => onAbrirCrm(caminhoCrm)}>
              <ExternalLink size={13} /> Abrir no CRM
            </button>
          )}
          {a && <div className={`cham-big ${corNota(a.nota)}`}>{a.nota}</div>}
        </div>
      </div>

      <Contacto c={c} onMudou={onMudou} />
      {erro && <p className="err">{erro}</p>}
      {c.gravacao && <PlayerGravacao c={c} />}

      {!a && (!c.gravacao || c.gravacao.estado === 'pronta') && (
        <div className="cham-msg">
          {c.erroAnalise ? <span className="err">{c.erroAnalise}</span> : <span className="mut">Ainda sem análise.</span>}{' '}
          <button type="button" className="btn sm" disabled={!!aTrabalhar} onClick={() => correr('analisar', window.api.chamadas.analisar(c.id))}>
            {aTrabalhar === 'analisar' ? <span className="spin" /> : <Sparkles size={13} />} Analisar agora
          </button>
        </div>
      )}

      {a && (
        <>
          <div className="cham-msg">
            <b>Resumo.</b> {a.resumo}
          </div>
          <div className="cham-g3">
            <Caixa titulo="Objeções" itens={a.objecoes} />
            <Caixa titulo="Sinais de compra" itens={a.sinais} />
            <Caixa titulo="A melhorar" itens={a.melhorar} />
          </div>
          <div className="cham-prox">
            <div>
              <div className="cham-lab">Próximo passo</div>
              <div className="cham-forte">{a.proximoPasso || 'Nada combinado nas notas.'}</div>
            </div>
            {a.mensagem && (
              <button type="button" className="btn sm ouro" onClick={copiar}>
                <Copy size={13} /> {copiado ? 'Copiado' : 'Copiar mensagem'}
              </button>
            )}
          </div>
          {a.mensagem && (
            <div className="cham-msg">
              <span className="mut">Mensagem sugerida · </span>
              {a.mensagem}
            </div>
          )}
          <div className="cham-crm">
            {c.noCrm ? (
              <span className="mut small">✓ Guardada no histórico do CRM.</span>
            ) : (
              <button type="button" className="btn sm" disabled={!c.contacto || !!aTrabalhar} title={c.contacto ? '' : 'Escolhe primeiro o contacto'} onClick={() => correr('crm', window.api.chamadas.guardarNoCrm(c.id))}>
                {aTrabalhar === 'crm' ? <span className="spin" /> : null} Guardar no CRM
              </button>
            )}
            <button type="button" className="btn sm" disabled={!!aTrabalhar} onClick={() => correr('analisar', window.api.chamadas.analisar(c.id))}>
              {aTrabalhar === 'analisar' ? <span className="spin" /> : <Sparkles size={13} />} Voltar a analisar
            </button>
          </div>
        </>
      )}

      {!c.gravacao && <div className={`cham-gem${verNotas ? ' aberta' : ''}`}>
        <button type="button" className="cham-lab cham-lab-btn" onClick={() => setVerNotas((v) => !v)}>
          Notas do Gemini · {verNotas ? '▴ encolher' : '▾ ver tudo'}
        </button>
        <div className="cham-gem-txt">{c.notas}</div>
      </div>}
    </div>
  )
}

function Caixa({ titulo, itens }: { titulo: string; itens: string[] }) {
  return (
    <div className="cham-bx">
      <h4>{titulo}</h4>
      {itens.length ? (
        <ul>
          {itens.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
      ) : (
        <p className="mut small">Nada nas notas.</p>
      )}
    </div>
  )
}

/** Contacto do CRM: mostra o atual e deixa trocar (pesquisa por nome, email ou empresa). */
function Contacto({ c, onMudou }: { c: Chamada; onMudou: (c: Chamada) => void }) {
  const [aEscolher, setAEscolher] = useState(!c.contacto)
  const [texto, setTexto] = useState(c.convidado?.nome ?? '')
  const [res, setRes] = useState<ContactoCrm[]>([])
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    if (!aEscolher || texto.trim().length < 2) return setRes([])
    const t = setTimeout(() => {
      window.api.chamadas.procurarContactos(texto).then(setRes).catch((x) => setErro(msg(x)))
    }, 300)
    return () => clearTimeout(t)
  }, [texto, aEscolher])

  const definir = (ct: ContactoCrm | null): void => {
    window.api.chamadas
      .definirContacto(c.id, ct)
      .then((n) => (onMudou(n), setAEscolher(!ct)))
      .catch((x) => setErro(msg(x)))
  }

  if (!aEscolher && c.contacto) {
    return (
      <div className="cham-ct mut small">
        Ligada a <b>{c.contacto.nome}</b> ({c.contacto.tipo}){' '}
        <button type="button" className="cham-link" onClick={() => setAEscolher(true)}>trocar</button>
      </div>
    )
  }
  return (
    <div className="cham-ct cham-esc">
      <div className="cham-pesq">
        <Search size={13} />
        <input className="inp sm" placeholder="Procurar no CRM: nome, email ou empresa" value={texto} maxLength={100} onChange={(e) => setTexto(e.target.value)} />
        {c.contacto && (
          <button type="button" className="cham-link" onClick={() => setAEscolher(false)}>
            <X size={13} />
          </button>
        )}
      </div>
      {c.convidado?.email && <span className="mut small">Convidado no Calendar: {c.convidado.nome ?? ''} {c.convidado.email}</span>}
      {res.length > 0 && (
        <div className="cham-res">
          {res.map((r) => (
            <button key={`${r.tipo}-${r.id}`} type="button" onClick={() => definir(r)}>
              <b>{r.nome}</b> <span className="mut small">{[r.tipo, r.empresa, r.email].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      )}
      {erro && <span className="err small">{erro}</span>}
    </div>
  )
}
