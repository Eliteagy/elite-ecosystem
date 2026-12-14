// Ecra Ligacoes. Referencias: o ecra "Connections" do prototipo aprovado (prototipo/v2/adscaleai-v2.html, vLinks:
// tabela por espaco + fases + regras fixas) e o fluxo de Triple Whale (estado "Connected" visivel por conta antes de seguir).
// A chave so entra pelo campo password e nunca volta do processo principal.
import { useCallback, useEffect, useState } from 'react'
import type { IdsLigacao, LigacaoMeta, ResultadoLeitura, ResultadoLogin, ResultadoTeste } from '../../shared/meta'
import type { ChaveElite, EstadoChaves } from '../../shared/elite'
import { useT } from './i18n'
import { AgendamentoPublicar, RedesPublicar } from './LigacoesPublicar'
import { RedesClientes } from './ClientesPublicar'
import { LigacaoNotion } from './Semana'

const COR: Record<string, string> = { sem_conta: 'var(--faint)', sem_chave: 'var(--warn)', guardada: 'var(--warn)', ligada: 'var(--ok)', erro: 'var(--no)' }
const CAMPOS: Array<[keyof IdsLigacao, string]> = [['businessId', 'lk.col.bm'], ['contaId', 'lk.col.act'], ['paginaId', 'lk.col.page'], ['instagramId', 'lk.col.ig'], ['pixelId', 'lk.col.pix']]
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

function Estado({ l }: { l: LigacaoMeta }) {
  const { t } = useT()
  return (
    <span className="lk-st" data-lk-state={l.estado}>
      <span className="dot" style={{ background: COR[l.estado] }} />
      {t(`lk.state.${l.estado}`)}
    </span>
  )
}

export function Ligacoes({ espacoId }: { espacoId: number }) {
  const { t, lang } = useT()
  const [lista, setLista] = useState<LigacaoMeta[] | null>(null)
  const [sel, setSel] = useState<number>(espacoId)
  const [demo, setDemo] = useState(false)
  const [ids, setIds] = useState<Record<keyof IdsLigacao, string>>({ businessId: '', contaId: '', paginaId: '', instagramId: '', pixelId: '' })
  const [token, setToken] = useState('')
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState<'teste' | 'leitura' | null>(null)
  const [teste, setTeste] = useState<ResultadoTeste | null>(null)
  const [leitura, setLeitura] = useState<ResultadoLeitura | null>(null)
  const [login, setLogin] = useState<ResultadoLogin | null>(null)
  const [aLigar, setALigar] = useState(false)

  const carregar = useCallback(() => window.api.meta.ligacoes().then(setLista).catch((x: unknown) => setAviso({ erro: true, texto: msg(x) })), [])
  useEffect(() => {
    void carregar()
    window.api.meta.modo().then((m) => setDemo(m === 'fixture')).catch(() => undefined)
  }, [carregar])
  useEffect(() => {
    setSel(espacoId)
  }, [espacoId])

  const atual = lista?.find((l) => l.espacoId === sel) ?? null
  const atualId = atual?.espacoId
  useEffect(() => {
    if (!atual) return
    setIds({ businessId: atual.businessId ?? '', contaId: atual.contaId ?? '', paginaId: atual.paginaId ?? '', instagramId: atual.instagramId ?? '', pixelId: atual.pixelId ?? '' })
    setToken('')
    setAviso(null)
    setTeste(null)
    setLeitura(null)
    // so quando muda de espaco: editar os campos nao os pode reescrever
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atualId])

  const poe = (n: LigacaoMeta): void => setLista((o) => (o ? o.map((x) => (x.espacoId === n.espacoId ? n : x)) : o))
  const falha = (x: unknown): void => setAviso({ erro: true, texto: msg(x) })

  const guardarIds = (): void => {
    window.api.meta.guardarIds(sel, ids).then((n) => { poe(n); setAviso({ erro: false, texto: t('lk.idsSaved') }) }).catch(falha)
  }
  const guardarToken = (): void => {
    const v = token
    setToken('')
    window.api.meta.guardarToken(sel, v).then((n) => { poe(n); setAviso({ erro: false, texto: t('lk.tokenOk') }) }).catch(falha)
  }
  const remover = (): void => {
    window.api.meta.removerToken(sel).then((n) => { poe(n); setTeste(null); setAviso({ erro: false, texto: t('lk.tokenGone') }) }).catch(falha)
  }
  const testar = (): void => {
    setOcupado('teste')
    setAviso(null)
    window.api.meta.testar(sel).then((r) => { setTeste(r); if (r.ligacao) poe(r.ligacao) }).catch(falha).finally(() => setOcupado(null))
  }
  const ler = (): void => {
    setOcupado('leitura')
    setAviso(null)
    window.api.meta.lerAgora(sel).then((r) => { setLeitura(r); if (r.ligacao) poe(r.ligacao); else void carregar() }).catch(falha).finally(() => setOcupado(null))
  }

  const entrar = (renovar: boolean): void => {
    setALigar(true)
    setAviso(null)
    setLogin(null)
    const p = renovar ? window.api.meta.renovar() : window.api.meta.entrarComFacebook()
    p.then((r) => { setLogin(r); void carregar() }).catch(falha).finally(() => setALigar(false))
  }
  const expirada = [teste?.erro, leitura?.erro].some((e) => !!e && /expired|access token|session/i.test(e))

  const quando = (iso: string | null): string => (iso ? new Date(iso).toLocaleString(lang === 'pt' ? 'pt-PT' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' }) : t('lk.never'))
  if (!lista) return <div className="pad"><p className="muted">…</p></div>
  const algumaLigada = lista.some((l) => l.estado === 'ligada')
  const fases = [
    { n: 1, k: 'lk.p1', s: algumaLigada ? 'now' : 'ready' },
    { n: 2, k: 'lk.p2', s: 'next' },
    { n: 3, k: 'lk.p3', s: 'next' },
    { n: 4, k: 'lk.p4', s: 'next' },
  ] as const

  return (
    <div className="pad lk">
      <h2 className="co-h">{t('lk.title')}</h2>
      <p className="muted co-sub">{t('lk.sub')}</p>
      {demo && <p className="lk-demo" data-lk-demo>{t('lk.demo')}</p>}

      <ChavesElite />
      <LigacaoNotion />
      <RedesPublicar />
      <RedesClientes />
      <AgendamentoPublicar />

      <section className="card lk-fb" data-lk-fb>
        <div className="lk-bar">
          <button type="button" className="btn pri" data-lk-fb-btn disabled={aLigar} onClick={() => entrar(false)}>{aLigar ? t('lk.fb.busy') : t('lk.fb.btn')}</button>
          {expirada && <button type="button" className="btn" data-lk-fb-renew disabled={aLigar} onClick={() => entrar(true)}>{t('lk.fb.renew')}</button>}
        </div>
        <p className="muted lk-note">{t('lk.fb.help')}</p>
        {login && (
          <div className={`lk-res ${login.ok ? 'ok' : 'no'}`} data-lk-fb-res={login.ok ? 'ok' : 'erro'}>
            <b>{login.ok ? t('lk.fb.as', { n: login.utilizador ?? '' }) : t('lk.res.fail', { e: login.erro ?? '' })}</b>
            {login.expiraEm != null && <div className="muted">{t('lk.fb.exp', { d: Math.round(login.expiraEm / 86400) })}</div>}
            {login.espacos.map((e) => (
              <div key={e.espacoId} data-lk-fb-space={e.espaco}>
                <span className="muted">{e.espaco}</span> · {e.estado === 'ignorado' ? t('lk.fb.skip') : t(`lk.state.${e.estado}`)}{e.contaNome ? ` · ${e.contaNome}` : ''}{e.erro && e.estado !== 'ligada' ? ` · ${e.erro}` : ''}
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="tbl lk-tbl">
        <table>
          <thead>
            <tr>
              <th>{t('lk.col.space')}</th><th>{t('lk.col.bm')}</th><th>{t('lk.col.act')}</th><th>{t('lk.col.page')}</th><th>{t('lk.col.ig')}</th><th>{t('lk.col.pix')}</th><th>{t('lk.col.state')}</th><th>{t('lk.col.read')}</th><th />
            </tr>
          </thead>
          <tbody>
            {lista.map((l) => (
              <tr key={l.espacoId} data-lk-row={l.espaco} className={l.espacoId === sel ? 'on' : ''}>
                <td><b>{l.espaco}</b></td>
                <td className="mono">{l.businessId ?? t('lk.none')}</td>
                <td className="mono">{l.contaId ?? t('lk.none')}</td>
                <td className="mono">{l.paginaId ?? t('lk.none')}</td>
                <td className="mono">{l.instagramId ?? t('lk.none')}</td>
                <td className="mono">{l.pixelId ?? t('lk.none')}</td>
                <td><Estado l={l} /></td>
                <td className="mut">{quando(l.ultimaLeitura)}</td>
                <td className="r"><button type="button" className={`btn sm ${l.estado === 'sem_chave' ? 'pri' : ''}`} data-lk-open={l.espaco} onClick={() => setSel(l.espacoId)}>{l.estado === 'sem_chave' ? t('lk.connect') : t('lk.manage')}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {atual && (
        <section className="card lk-panel" data-lk-panel={atual.espaco}>
          <h3>{t('lk.panel', { espaco: atual.espaco })}</h3>
          {!atual.contaId && <p className="muted lk-note">{t('lk.noAccount', { espaco: atual.espaco })}</p>}
          <h4 className="lk-h4">{t('lk.ids')}</h4>
          <p className="muted lk-note">{t('lk.idsHelp')}</p>
          <div className="lk-ids">
            {CAMPOS.map(([k, rot]) => (
              <label key={k} className="lk-f">
                <span className="muted">{t(rot)}</span>
                <input className="inp mono" data-lk-id={k} inputMode="numeric" value={ids[k]} onChange={(e) => setIds((o) => ({ ...o, [k]: e.target.value }))} />
              </label>
            ))}
          </div>
          <div className="lk-bar"><button type="button" className="btn sm" data-lk-save-ids onClick={guardarIds}>{t('lk.saveIds')}</button></div>

          <details className="lk-adv" data-lk-adv>
          <summary>{t('lk.adv')}</summary>
          <h4 className="lk-h4">{t('lk.token')}</h4>
          <p className="muted lk-note">{atual.temChave ? t('lk.tokenSaved') : t('lk.tokenHelp')}</p>
          <div className="lk-bar">
            <input className="inp mono lk-tok" type="password" autoComplete="off" spellCheck={false} data-lk-token placeholder={atual.temChave ? '••••••••••••••••••••' : 'token…'} value={token} onChange={(e) => setToken(e.target.value)} />
            <button type="button" className="btn pri sm" data-lk-save disabled={!token.trim()} onClick={guardarToken}>{t('lk.saveToken')}</button>
            {atual.temChave && <button type="button" className="btn sm" data-lk-remove onClick={remover}>{t('lk.removeToken')}</button>}
          </div>
          </details>
          <div className="lk-bar">
            <button type="button" className="btn sm" data-lk-test disabled={ocupado !== null || !atual.temChave || !atual.contaId} onClick={testar}>{ocupado === 'teste' ? t('lk.testing') : t('lk.test')}</button>
            <button type="button" className="btn sm" data-lk-read disabled={ocupado !== null || atual.estado !== 'ligada'} onClick={ler}>{ocupado === 'leitura' ? t('lk.reading') : t('lk.read')}</button>
          </div>
          {aviso && <p className={aviso.erro ? 'err' : 'muted'} role="status" data-lk-aviso>{aviso.texto}</p>}

          {teste && (
            <div className={`lk-res ${teste.ok ? 'ok' : 'no'}`} data-lk-result={teste.ok ? 'ok' : 'erro'}>
              <b>{teste.ok ? t('lk.res.ok') : t('lk.res.fail', { e: teste.erro ?? '' })}</b>
              {teste.utilizador && <div><span className="muted">{t('lk.res.user')}</span> {teste.utilizador}</div>}
              {teste.conta && <div><span className="muted">{t('lk.res.account')}</span> {teste.conta.nome} · {teste.conta.estado} · {teste.conta.moeda}</div>}
              <div>
                <span className="muted">{t('lk.res.scopes')}</span>{' '}
                {teste.scopesLidos ? teste.scopes.map((s) => <span key={s} className="pill ok lk-sc">{s}</span>) : t('lk.res.scopesUnknown')}
              </div>
              {teste.faltam.length > 0 && teste.scopesLidos && <div className="err">{t('lk.res.missing', { p: teste.faltam.join(', ') })}</div>}
            </div>
          )}
          {leitura && (
            <div className={`lk-res ${leitura.ok ? 'ok' : 'no'}`} data-lk-readres={leitura.ok ? 'ok' : 'erro'}>
              {leitura.ok ? t('lk.res.read', { n: leitura.anuncios, k: leitura.ligados, s: leitura.semCodigo }) : t('lk.res.fail', { e: leitura.erro ?? '' })}
            </div>
          )}
        </section>
      )}

      <section className="card lk-ph">
        <h3>{t('lk.phases')}</h3>
        {fases.map((f) => (
          <div key={f.n} className="lk-rule" data-lk-phase={f.n} data-lk-phase-state={f.s}>
            <b>{f.n}</b>
            <span className="lk-rt">{t(f.k)}</span>
            <span className={`pill ${f.s === 'now' ? 'ok' : f.s === 'ready' ? 'warn' : 'mute'}`}>{t(`lk.phase.${f.s}`)}</span>
          </div>
        ))}
      </section>
      <section className="card lk-ph">
        <h3>{t('lk.rules')}</h3>
        {(['lk.r1', 'lk.r2', 'lk.r3'] as const).map((k) => <div key={k} className="lk-rule"><span className="lk-rt">{t(k)}</span></div>)}
      </section>
    </div>
  )
}

/** Elite Ecosystem: chaves do Gemini (guiões, TikTok, toda a internet) e do YouTube. Só entram; ficam cifradas no main. */
function ChavesElite() {
  const [estado, setEstado] = useState<EstadoChaves | null>(null)
  const [valores, setValores] = useState<Record<ChaveElite, string>>({ gemini: '', youtube: '' })
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    window.api.elite.chaves().then(setEstado).catch((x: unknown) => setErro(x instanceof Error ? x.message : String(x)))
  }, [])

  const guardar = async (nome: ChaveElite): Promise<void> => {
    setErro(null)
    try {
      setEstado(await window.api.elite.guardarChave(nome, valores[nome]))
      setValores((v) => ({ ...v, [nome]: '' }))
    } catch (x) {
      setErro(x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
    }
  }
  const remover = async (nome: ChaveElite): Promise<void> => setEstado(await window.api.elite.removerChave(nome))

  const linhas: Array<{ nome: ChaveElite; titulo: string; ajuda: string; url: string }> = [
    { nome: 'gemini', titulo: 'Gemini', ajuda: 'Guiões virais, TikTok e "toda a internet" nas Tendências.', url: 'https://aistudio.google.com/apikey' },
    { nome: 'youtube', titulo: 'YouTube', ajuda: 'Vídeos em alta nas Tendências (YouTube Data API v3).', url: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com' },
  ]

  return (
    <section className="card stack" style={{ marginBottom: 16 }}>
      <div className="card-h" style={{ marginBottom: 0 }}>
        <h3>Chaves do Elite Ecosystem</h3>
        {estado && !estado.cifraDisponivel && <span className="pill stop">Sem cifra do sistema</span>}
      </div>
      <p className="mut" style={{ margin: 0 }}>Ficam cifradas neste PC e nunca voltam a aparecer.</p>
      {linhas.map((l) => (
        <div key={l.nome} className="chave-linha">
          <div>
            <b>{l.titulo}</b> {estado?.[l.nome] ? <span className="pill ok">Ligada</span> : <span className="pill mute">Sem chave</span>}
            <div className="mut small">{l.ajuda} <a href={l.url} target="_blank" rel="noopener noreferrer">Criar chave</a></div>
          </div>
          <input className="inp" type="password" autoComplete="off" placeholder={estado?.[l.nome] ? 'Trocar chave…' : 'Colar chave…'} value={valores[l.nome]} onChange={(e) => setValores((v) => ({ ...v, [l.nome]: e.target.value }))} />
          <button type="button" className="btn pri sm" disabled={valores[l.nome].trim().length < 10} onClick={() => void guardar(l.nome)}>Guardar</button>
          {estado?.[l.nome] && <button type="button" className="btn sm" onClick={() => void remover(l.nome)}>Remover</button>}
        </div>
      ))}
      {erro && <p className="err" role="alert">{erro}</p>}
    </section>
  )
}
