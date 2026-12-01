import { useEffect, useMemo, useState } from 'react'
import { Download, MailCheck, Square, Trash2 } from 'lucide-react'
import { extrairEmails, NOME_ESTADO_EMAIL, type EstadoEmail, type EstadoVerificador, type ResultadoEmail } from '../../shared/emails'
import { copiar, msgErro } from './ConteudoUI'

/**
 * Agência → Verificar emails: diz se um email existe sem enviar nada (Reacher no Docker deste PC).
 * Um a um, ou uma lista colada / CSV exportado do CRM.
 */

const COR: Record<EstadoEmail, string> = { safe: 'ok', risky: 'g', invalid: 'err', unknown: '' }
const EXPLICA: Record<EstadoEmail, string> = {
  safe: 'Existe e aceita email: podes enviar.',
  risky: 'Pode chegar, mas há um risco (domínio que aceita tudo, caixa cheia, email genérico ou descartável).',
  invalid: 'Não existe ou o domínio não recebe email: não envies.',
  unknown: 'O servidor do destinatário não respondeu de forma clara (comum em alguns domínios de empresa).',
}

export function VerificarEmails() {
  const [estado, setEstado] = useState<EstadoVerificador | null>(null)
  const [um, setUm] = useState('')
  const [texto, setTexto] = useState('')
  const [hist, setHist] = useState<ResultadoEmail[]>([])
  const [prog, setProg] = useState<{ feitos: number; total: number } | null>(null)
  const [aVerificar, setAVerificar] = useState(false)
  const [filtro, setFiltro] = useState<EstadoEmail | 'todos'>('todos')
  const [erro, setErro] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  const ler = (): void => void window.api.emails.historico().then(setHist).catch(() => {})
  useEffect(() => {
    window.api.emails.estado().then(setEstado).catch((e) => setErro(msgErro(e)))
    ler()
    return window.api.emails.aoEvento((e) => {
      if (e.tipo === 'progresso') {
        setProg({ feitos: e.feitos, total: e.total })
        if (e.ultimo) setHist((h) => [e.ultimo!, ...h.filter((x) => x.email !== e.ultimo!.email)])
      } else {
        setProg(null)
        setInfo(`${e.feitos} de ${e.total} verificados.${e.erro ? ` ${e.erro}` : ''}`)
        ler()
      }
    })
  }, [])

  const nLista = useMemo(() => extrairEmails(texto).length, [texto])
  const visiveis = hist.filter((r) => filtro === 'todos' || r.estado === filtro)
  const conta = (e: EstadoEmail): number => hist.filter((r) => r.estado === e).length

  const verificarUm = async (): Promise<void> => {
    setErro(null)
    setInfo(null)
    setAVerificar(true)
    try {
      const r = await window.api.emails.verificar(um)
      setHist((h) => [r, ...h.filter((x) => x.email !== r.email)])
      setUm('')
    } catch (e) {
      setErro(msgErro(e))
    } finally {
      setAVerificar(false)
    }
  }
  const verificarLista = async (): Promise<void> => {
    setErro(null)
    setInfo(null)
    try {
      const r = await window.api.emails.lista(texto)
      setProg({ feitos: 0, total: r.total })
      setTexto('')
    } catch (e) {
      setErro(msgErro(e))
    }
  }
  const carregarCsv = (f: File | undefined): void => {
    if (!f) return
    void f.text().then((t) => setTexto((x) => (x ? `${x}\n${t}` : t)))
  }
  const exportar = async (): Promise<void> => {
    const f = await window.api.emails.exportar().catch((e) => (setErro(msgErro(e)), null))
    if (f) setInfo(`Exportado para ${f}`)
  }
  const copiarSeguros = async (): Promise<void> => {
    const l = hist.filter((r) => r.estado === 'safe').map((r) => r.email)
    if (await copiar(l.join('\n'))) setInfo(`${l.length} emails seguros copiados.`)
  }

  return (
    <div className="pad wide cnt em">
      <header className="tend-h">
        <div>
          <h1>Verificar emails</h1>
          <p className="mut">Diz se um email existe sem enviar nada. Bom para limpar listas antes de uma campanha ou da newsletter, e não queimar o domínio.</p>
        </div>
        {estado && (
          <div className="row">
            <span className={`chip ${estado.docker ? 'ok' : 'err'}`}>{estado.docker ? 'Docker ligado' : 'Docker desligado'}</span>
            <span className={`chip ${estado.porta25 ? 'ok' : estado.porta25 === false ? 'err' : ''}`}>{estado.porta25 ? 'Porta 25 aberta' : 'Porta 25 fechada'}</span>
          </div>
        )}
      </header>

      {estado && !estado.docker && <div className="empty" style={{ marginBottom: 16 }}><h3>Abre o Docker Desktop</h3><p>O verificador corre no Docker deste PC. Abre o Docker Desktop e volta a esta página.</p></div>}
      {estado?.porta25 === false && <p className="err">A porta 25 está fechada nesta rede: os resultados vão vir quase todos "Desconhecido".</p>}

      <div className="cnt-grid2 em-grid">
        <section className="card em-entrada">
          <h3><MailCheck size={16} /> Um email</h3>
          <div className="cnt-linha">
            <input className="inp" type="email" placeholder="nome@empresa.pt" value={um} onChange={(e) => setUm(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && um.includes('@')) void verificarUm() }} aria-label="Email a verificar" />
            <button type="button" className="btn pri" disabled={!um.includes('@') || aVerificar} onClick={() => void verificarUm()}>{aVerificar ? 'A verificar…' : 'Verificar'}</button>
          </div>
          <span className="mut small">A primeira verificação arranca o verificador (pode levar 1 minuto na primeira vez).</span>

          <h3 style={{ marginTop: 14 }}>Uma lista</h3>
          <textarea className="inp" rows={6} placeholder={'Cola emails (um por linha, ou um texto/CSV qualquer: eu encontro os emails)…'} value={texto} onChange={(e) => setTexto(e.target.value)} />
          <div className="em-linha">
            <label className="btn sm em-ficheiro">CSV / TXT<input type="file" accept=".csv,.txt,text/csv,text/plain" onChange={(e) => carregarCsv(e.target.files?.[0])} /></label>
            <span className="mut small">{nLista ? `${nLista} emails encontrados (máx. 500)` : ''}</span>
            <span className="sp" />
            {prog
              ? <button type="button" className="btn" onClick={() => void window.api.emails.parar()}><Square size={13} /> Parar</button>
              : <button type="button" className="btn pri" disabled={!nLista} onClick={() => void verificarLista()}>Verificar {nLista || ''}</button>}
          </div>
          {prog && (
            <div className="em-prog">
              <div className="bar"><i style={{ width: `${Math.round((prog.feitos / Math.max(1, prog.total)) * 100)}%` }} /></div>
              <span className="mut small">{prog.feitos} de {prog.total} · devagar de propósito, para o IP não ir parar a listas negras (~{Math.ceil(((prog.total - prog.feitos) * 4) / 60)} min)</span>
            </div>
          )}
          {erro && <p className="err small" role="alert">{erro}</p>}
          {info && <p className="mut small" role="status">{info}</p>}
        </section>

        <aside className="card em-legenda">
          <h3>O que quer dizer</h3>
          {(['safe', 'risky', 'invalid', 'unknown'] as EstadoEmail[]).map((e) => (
            <p key={e}><span className={`chip ${COR[e]}`}>{NOME_ESTADO_EMAIL[e]}</span> {EXPLICA[e]}</p>
          ))}
        </aside>
      </div>

      <section className="card em-res">
        <div className="cnt-estr-h">
          <div className="seg" role="radiogroup" aria-label="Filtrar por estado">
            <button type="button" role="radio" aria-checked={filtro === 'todos'} className={filtro === 'todos' ? 'on' : ''} onClick={() => setFiltro('todos')}>Todos {hist.length}</button>
            {(['safe', 'risky', 'invalid', 'unknown'] as EstadoEmail[]).map((e) => (
              <button key={e} type="button" role="radio" aria-checked={filtro === e} className={filtro === e ? 'on' : ''} onClick={() => setFiltro(e)}>{NOME_ESTADO_EMAIL[e]} {conta(e)}</button>
            ))}
          </div>
          <div className="row">
            <button type="button" className="btn sm" disabled={!conta('safe')} onClick={() => void copiarSeguros()}>Copiar os seguros</button>
            <button type="button" className="btn sm" disabled={!hist.length} onClick={() => void exportar()}><Download size={13} /> CSV</button>
            <button type="button" className="icobtn" aria-label="Limpar histórico" title="Limpar histórico" disabled={!hist.length} onClick={() => void window.api.emails.limpar().then(() => setHist([]))}><Trash2 size={15} /></button>
          </div>
        </div>
        {visiveis.length === 0 ? <p className="mut">Ainda nada verificado.</p> : (
          <div className="md-tbl">
            <table className="em-tab">
              <thead><tr><th>Email</th><th>Estado</th><th>Porquê</th><th>Quando</th></tr></thead>
              <tbody>
                {visiveis.slice(0, 500).map((r) => (
                  <tr key={r.email}>
                    <td>{r.email}</td>
                    <td><span className={`chip ${COR[r.estado]}`}>{NOME_ESTADO_EMAIL[r.estado]}</span></td>
                    <td className="mut">{r.motivos.join(', ')}</td>
                    <td className="mut small">{new Date(r.verificadoEm).toLocaleString('pt-PT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
