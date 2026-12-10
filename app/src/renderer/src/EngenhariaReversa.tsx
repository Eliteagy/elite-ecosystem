import { useEffect, useState } from 'react'
import { Download, Film, FolderOpen, Hammer, Paperclip, Square, Trash2 } from 'lucide-react'
import { NOME_TIPO_ALVO, TIPOS_ENTRADA, type Analise, type Ferramenta, type TipoAlvo } from '../../shared/pesquisa'
import { copiar, msgErro } from './ConteudoUI'
import { MarkdownSeguro } from './MarkdownSeguro'
import { VigiarSites } from './VigiarSites'
import { AcompanharContas } from './AcompanharContas'

/** O que se escreve na caixa, conforme o tipo escolhido. */
const DICA: Partial<Record<TipoAlvo, string>> = {
  anuncios: 'Nome da marca (ex.: KW Portugal) ou link da página / da Biblioteca de Anúncios',
  funil: 'Link do anúncio ou da landing page onde o funil começa',
  app: 'Escolhe o ficheiro (.exe, .apk, app Electron…)',
  perfil: 'Link do perfil (instagram.com/conta, tiktok.com/@conta, youtube.com/@canal) ou @conta',
  tiktokAds: 'Nome da marca (ex.: RE/MAX Portugal)',
  landing: 'Link da landing page que converte',
  thumbnails: 'Link do canal do YouTube (ex.: youtube.com/@canal)',
  audios: 'Nicho e país (ex.: imobiliário Portugal)',
}
const FOCO: Partial<Record<TipoAlvo, string>> = {
  anuncios: 'Foco (opcional): ex. só anúncios de angariação, só vídeo, país Brasil',
  funil: 'Foco (opcional): ex. onde perdem leads, que dados pedem, que tracking usam',
  perfil: 'Foco (opcional): ex. só reels, só os hooks, como vendem nos posts',
  tiktokAds: 'Foco (opcional): ex. só anúncios de recrutamento, só vídeo',
  landing: 'Foco (opcional): ex. para a página de angariação da Marisa',
  thumbnails: 'Foco (opcional): ex. texto na imagem, uso da cara',
  audios: 'Foco (opcional): ex. para tours de casas, só sons sem letra',
}

/**
 * Elite Ecosystem → Engenharia reversa. Cola um link (site, reel, TikTok, YouTube) ou escolhe um ficheiro
 * (.exe, .apk, vídeo): as ferramentas de engenharia reversa analisam sozinhas e entregam um relatório.
 */

const ESTADO: Record<Analise['estado'], { t: string; c: string }> = {
  fila: { t: 'Em fila', c: '' },
  'a-correr': { t: 'A analisar', c: 'g' },
  pronto: { t: 'Pronto', c: 'ok' },
  erro: { t: 'Erro', c: 'err' },
}

export function EngenhariaReversa({ onBiblioteca, onStoryboard }: { onBiblioteca: () => void; onStoryboard: (analiseId: number) => void }) {
  const [alvo, setAlvo] = useState('')
  const [foco, setFoco] = useState('')
  const [tipo, setTipo] = useState<TipoAlvo | null>(null)
  const [tipoManual, setTipoManual] = useState<TipoAlvo | null>(null)
  const [lista, setLista] = useState<Analise[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [ferr, setFerr] = useState<Ferramenta[]>([])
  const [erro, setErro] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [recriar, setRecriar] = useState('')

  useEffect(() => {
    window.api.reverse.listar().then((l) => {
      setLista(l)
      setSel(l.find((a) => a.origem === 'app')?.id ?? null)
    }).catch((e) => setErro(msgErro(e)))
    window.api.reverse.ferramentas().then(setFerr).catch(() => {})
    return window.api.reverse.aoEvento((e) => setLista((l) => (l.some((x) => x.id === e.analise.id) ? l.map((x) => (x.id === e.analise.id ? e.analise : x)) : [e.analise, ...l])))
  }, [])
  useEffect(() => {
    const a = alvo.trim()
    if (!a) return setTipo(null)
    const t = setTimeout(() => void window.api.reverse.detetar(a).then(setTipo).catch(() => setTipo(null)), 250)
    return () => clearTimeout(t)
  }, [alvo])

  const tipoFinal = tipoManual ?? tipo
  const analisar = async (): Promise<void> => {
    setErro(null)
    setInfo(null)
    try {
      const a = await window.api.reverse.analisar(alvo.trim(), foco.trim(), tipoFinal ?? undefined)
      setLista((l) => [a, ...l.filter((x) => x.id !== a.id)])
      setSel(a.id)
      setAlvo('')
      setFoco('')
      setTipoManual(null)
    } catch (e) {
      setErro(msgErro(e))
    }
  }
  const escolher = async (): Promise<void> => {
    const f = await window.api.reverse.escolherFicheiro().catch(() => null)
    if (f) setAlvo(f)
  }
  const apagar = async (a: Analise): Promise<void> => {
    await window.api.reverse.apagar(a.id).catch(() => {})
    const l = lista.filter((x) => x.id !== a.id)
    setLista(l)
    setSel(l[0]?.id ?? null)
  }
  const importar = async (): Promise<void> => {
    setErro(null)
    setInfo(null)
    try {
      const r = await window.api.reverse.importarGuardados()
      if (!r) return
      setInfo(r.encontrados ? `${r.encontrados} guardados encontrados (${r.fonte}), ${r.novos} novos na Biblioteca. As fichas (miniatura, legenda, duração) vão chegando em segundo plano.` : 'Não encontrei guardados neste ficheiro. Escolhe o .zip da exportação (ou o saved_posts.json).')
    } catch (e) {
      setErro(msgErro(e))
    }
  }
  const fazerRecriar = async (a: Analise): Promise<void> => {
    const r = await window.api.reverse.recriar(a.id, recriar).catch((e) => ({ ok: false, mensagem: msgErro(e) }))
    if (r.ok) setInfo(r.mensagem)
    else setErro(r.mensagem)
  }
  const atual = lista.find((x) => x.id === sel) ?? null
  // Aqui só o que está a correr e as 3 últimas; o resto vive na Biblioteca.
  const daqui = lista.filter((a) => a.origem === 'app')
  const recentes = [...daqui.filter((a) => a.estado === 'fila' || a.estado === 'a-correr'), ...daqui.filter((a) => a.estado === 'pronto' || a.estado === 'erro').slice(0, 3)]
  const usadas = new Set(tipoFinal ? ferr.filter((f) => f.tipos.includes(tipoFinal)).map((f) => f.id) : [])

  return (
    <div className="pad wide cnt rv">
      <header className="tend-h">
        <div>
          <h1>Engenharia reversa</h1>
          <p className="mut">Cola um link de site, vídeo, funil ou o nome de uma marca, ou escolhe um ficheiro. As ferramentas analisam tudo sozinhas e entregam um relatório detalhado, guardado no vault.</p>
        </div>
        <button type="button" className="btn" title="Exportação do Instagram (Centro de Contas → Transferir as tuas informações → Guardados, formato JSON) ou do TikTok" onClick={() => void importar()}><Download size={15} /> Importar guardados</button>
      </header>

      <section className="card rv-entrada" onDragOver={(e) => e.preventDefault()}>
        <div className="rv-linha">
          <input className="inp" placeholder={(tipoFinal && DICA[tipoFinal]) || 'https://… (site, reel, TikTok, YouTube, anúncio) ou caminho de um ficheiro'} value={alvo} onChange={(e) => { setAlvo(e.target.value); setTipoManual(null) }} onKeyDown={(e) => { if (e.key === 'Enter' && alvo.trim()) void analisar() }} aria-label="Link ou ficheiro" />
          <button type="button" className="btn" onClick={() => void escolher()}><Paperclip size={15} /> Ficheiro</button>
          <button type="button" className="btn pri big" disabled={!alvo.trim()} onClick={() => void analisar()}>Analisar</button>
        </div>
        <div className="rv-linha">
          <div className="seg" role="radiogroup" aria-label="Tipo">
            {TIPOS_ENTRADA.map((t) => (
              <button key={t} type="button" role="radio" aria-checked={tipoFinal === t} className={tipoFinal === t ? 'on' : ''} onClick={() => setTipoManual(t)}>{NOME_TIPO_ALVO[t]}{tipo === t && !tipoManual ? ' · detetado' : ''}</button>
            ))}
          </div>
          <input className="inp rv-foco" maxLength={500} placeholder={(tipoFinal && FOCO[tipoFinal]) || 'Foco (opcional): ex. como captam leads, que stack usam, porque é que o hook prende'} value={foco} onChange={(e) => setFoco(e.target.value)} />
        </div>
        <div className="rv-ferr">
          <span className="mut small">A trabalhar para ti:</span>
          {ferr.map((f) => (
            <span key={f.id} className={`chip ${!f.instalada ? 'off' : usadas.has(f.id) ? 'g' : ''}`} title={`${f.faz}${f.instalada ? '' : ' · não instalada'}`}>{f.nome}</span>
          ))}
        </div>
      </section>

      {erro && <p className="err" role="alert">{erro}</p>}
      {info && <p className="mut small" role="status">{info}</p>}

      <VigiarSites />
      <AcompanharContas />

      <div className="cnt-grid2 rv-grid">
        <section className="card rv-rel">
          {!atual && <p className="mut">Ainda não há análises. Cola um link em cima.</p>}
          {atual && (
            <>
              <div className="cnt-estr-h">
                <div>
                  <h3>{atual.nome}</h3>
                  <span className="mut small">{NOME_TIPO_ALVO[atual.tipo]} · {atual.alvo.length > 80 ? `${atual.alvo.slice(0, 80)}…` : atual.alvo}</span>
                </div>
                <div className="row">
                  {atual.tipo === 'video' && atual.pastaVideo && atual.estado !== 'fila' && <button type="button" className="btn sm" onClick={() => onStoryboard(atual.id)}><Film size={14} /> Storyboard</button>}
                  {atual.estado === 'pronto' && <button type="button" className="btn sm" onClick={() => void copiar(atual.relatorio)}>Copiar</button>}
                  {atual.pasta && <button type="button" className="btn sm" onClick={() => void window.api.reverse.abrirPasta(atual.id)}><FolderOpen size={14} /> Pasta</button>}
                  {(atual.estado === 'a-correr' || atual.estado === 'fila') && <button type="button" className="btn sm" onClick={() => void window.api.reverse.parar(atual.id)}><Square size={13} /> Parar</button>}
                  <button type="button" className="icobtn" aria-label="Apagar análise" onClick={() => void apagar(atual)}><Trash2 size={15} /></button>
                </div>
              </div>
              {atual.foco && <p className="mut small">Foco: {atual.foco}</p>}
              {atual.estado === 'a-correr' && <div className="rv-passo"><span className="pq-pontos"><i /><i /><i /></span>{atual.passo || 'A trabalhar…'}</div>}
              {atual.estado === 'fila' && <p className="mut">Em fila: começa quando a análise atual acabar.</p>}
              {atual.estado === 'erro' && <p className="err">{atual.erro}</p>}
              {atual.relatorio && <MarkdownSeguro texto={atual.relatorio} />}
              {atual.estado === 'pronto' && atual.tipo !== 'video' && (
                <div className="rv-recriar">
                  <input className="inp" maxLength={600} placeholder="Recriar com o Craft Anything: o que queres? (ex.: site igual para a Marisa, Next.js)" value={recriar} onChange={(e) => setRecriar(e.target.value)} />
                  <button type="button" className="btn" onClick={() => void fazerRecriar(atual)}><Hammer size={15} /> Recriar</button>
                </div>
              )}
              {atual.custoUsd !== null && <p className="mut small">Custo: {atual.custoUsd.toFixed(3)} USD</p>}
            </>
          )}
        </section>

        <aside className="card rv-fila" aria-label="Análises">
          <h3>Agora</h3>
          {recentes.length === 0 && <p className="mut small">Nada a correr.</p>}
          {recentes.map((a) => (
            <button key={a.id} type="button" className={`rv-item ${a.id === sel ? 'on' : ''}`} onClick={() => setSel(a.id)}>
              <span className="rv-item-t">{a.nome}</span>
              <span className="mut small">{NOME_TIPO_ALVO[a.tipo]}{a.estado === 'a-correr' && a.passo ? ` · ${a.passo}` : ''}</span>
              <span className={`chip ${ESTADO[a.estado].c}`}>{ESTADO[a.estado].t}</span>
            </button>
          ))}
          <button type="button" className="btn sm rv-vertudo" onClick={onBiblioteca}>Ver tudo na Biblioteca ({lista.filter((a) => a.estado === 'pronto' || a.estado === 'erro').length})</button>
        </aside>
      </div>
    </div>
  )
}
