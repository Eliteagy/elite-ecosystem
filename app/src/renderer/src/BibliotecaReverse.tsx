import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, FileText, FolderOpen, Play, Sparkles, Trash2 } from 'lucide-react'
import { NOME_TIPO_ALVO, type ItemBiblioteca, type TipoAlvo } from '../../shared/pesquisa'
import { copiar, msgErro } from './ConteudoUI'
import { MarkdownSeguro } from './MarkdownSeguro'

/**
 * Engenharia reversa → Biblioteca: tudo o que já foi analisado (vídeos, sites, apps), incluindo as
 * análises antigas da pasta Analises do vault. Clica num cartão para ver o relatório e o vídeo.
 */

const COR: Record<TipoAlvo, string> = { video: 'b', site: 'g', app: 'p' }
const dur = (s: number | null): string => (s === null ? '' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`)
const data = (d: string): string => {
  const m = d.match(/^(\d{4})-(\d{2})-(\d{2})/)
  return m ? `${m[3]}/${m[2]}/${m[1]}` : d
}
const origem = (a: ItemBiblioteca): string => {
  if (/^https?:\/\//.test(a.alvo)) {
    try {
      return new URL(a.alvo).hostname.replace(/^www\./, '').replace(/\.com$/, '')
    } catch {
      return ''
    }
  }
  return ''
}
const iniciais = (a: ItemBiblioteca): string => {
  if (a.tipo === 'app') return (a.alvo.match(/\.(\w{2,4})$/)?.[1] ?? 'app').toLowerCase()
  const h = origem(a) || a.nome
  return h.replace(/[^a-zA-Z]/g, '').slice(0, 2).toUpperCase() || '·'
}

export function BibliotecaReverse({ onIrAnalisar }: { onIrAnalisar: () => void }) {
  const [itens, setItens] = useState<ItemBiblioteca[] | null>(null)
  const [tipo, setTipo] = useState<TipoAlvo | 'todos'>('todos')
  const [q, setQ] = useState('')
  const [recentes, setRecentes] = useState(true)
  const [aberto, setAberto] = useState<number | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  const ler = (): void => {
    window.api.reverse.biblioteca().then(setItens).catch((e) => setErro(msgErro(e)))
  }
  useEffect(() => {
    ler()
    // Uma análise acabou (ou foi gerado um relatório): a lista atualiza sozinha.
    return window.api.reverse.aoEvento((e) => {
      if (e.analise.estado === 'pronto' || e.analise.estado === 'erro') ler()
      else setItens((l) => l?.map((x) => (x.id === e.analise.id ? { ...x, ...e.analise } : x)) ?? l)
    })
  }, [])

  const visiveis = useMemo(() => {
    const t = q.trim().toLowerCase()
    const l = (itens ?? []).filter((a) => (tipo === 'todos' || a.tipo === tipo) && (!t || `${a.nome} ${a.alvo} ${a.resumo}`.toLowerCase().includes(t)))
    return recentes ? l : [...l].reverse()
  }, [itens, tipo, q, recentes])
  const conta = (t: TipoAlvo): number => (itens ?? []).filter((a) => a.tipo === t).length
  const atual = itens?.find((a) => a.id === aberto) ?? null

  if (atual) return <Detalhe a={atual} onVoltar={() => setAberto(null)} onApagado={() => { setAberto(null); ler() }} />

  return (
    <div className="pad wide cnt bib">
      <header className="tend-h">
        <div>
          <h1>Biblioteca</h1>
          <p className="mut">Tudo o que já passou pela engenharia reversa: vídeos, sites e apps. Clica para abrir o relatório e ver o vídeo.</p>
        </div>
        <button type="button" className="btn" onClick={onIrAnalisar}>Analisar novo</button>
      </header>

      <div className="tend-filtros">
        <input className="inp cnt-busca" placeholder="Pesquisar…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Pesquisar na biblioteca" />
        <div className="seg" role="radiogroup" aria-label="Tipo">
          <button type="button" role="radio" aria-checked={tipo === 'todos'} className={tipo === 'todos' ? 'on' : ''} onClick={() => setTipo('todos')}>Tudo {itens?.length ?? ''}</button>
          <button type="button" role="radio" aria-checked={tipo === 'video'} className={tipo === 'video' ? 'on' : ''} onClick={() => setTipo('video')}>Vídeos {conta('video')}</button>
          <button type="button" role="radio" aria-checked={tipo === 'site'} className={tipo === 'site' ? 'on' : ''} onClick={() => setTipo('site')}>Sites {conta('site')}</button>
          <button type="button" role="radio" aria-checked={tipo === 'app'} className={tipo === 'app' ? 'on' : ''} onClick={() => setTipo('app')}>Apps {conta('app')}</button>
        </div>
        <div className="seg" role="radiogroup" aria-label="Ordem">
          <button type="button" role="radio" aria-checked={recentes} className={recentes ? 'on' : ''} onClick={() => setRecentes(true)}>Mais recentes</button>
          <button type="button" role="radio" aria-checked={!recentes} className={!recentes ? 'on' : ''} onClick={() => setRecentes(false)}>Mais antigos</button>
        </div>
      </div>

      {erro && <p className="err" role="alert">{erro}</p>}
      {itens === null && <p className="mut">A ler a biblioteca…</p>}
      {itens !== null && visiveis.length === 0 && <p className="mut">Nada com estes filtros.</p>}

      <div className="bib-grid">
        {visiveis.map((a) => (
          <button key={a.id} type="button" className="bib-card" onClick={() => setAberto(a.id)}>
            <div className={`bib-th ${a.tipo}`} style={a.miniatura ? { backgroundImage: `url("${a.miniatura}")` } : undefined}>
              {!a.miniatura && <b>{iniciais(a)}</b>}
              {a.video && <span className="bib-play" aria-hidden><Play size={16} fill="currentColor" /></span>}
              {a.duracaoSeg !== null && <span className="bib-dur">{dur(a.duracaoSeg)}</span>}
            </div>
            <div className="bib-bd">
              <p className="bib-t">{a.nome}</p>
              <div className="cnt-meta">
                <span className={`chip ${COR[a.tipo]}`}>{NOME_TIPO_ALVO[a.tipo]}</span>
                {a.estado === 'erro' && <span className="chip err">Erro</span>}
                {a.origem === 'importada' && !a.relatorio && <span className="chip">Só ficha</span>}
                <span className="mut small">{[origem(a), data(a.criadoEm)].filter(Boolean).join(' · ')}</span>
              </div>
              {a.resumo && <p className="bib-res">{a.resumo}</p>}
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

function Detalhe({ a, onVoltar, onApagado }: { a: ItemBiblioteca; onVoltar: () => void; onApagado: () => void }) {
  const [info, setInfo] = useState<string | null>(null)
  const [aGerar, setAGerar] = useState(a.estado === 'fila' || a.estado === 'a-correr')
  const apagar = async (): Promise<void> => {
    await window.api.reverse.apagar(a.id).catch(() => {})
    onApagado()
  }
  const gerar = async (): Promise<void> => {
    setAGerar(true)
    try {
      await window.api.reverse.gerarRelatorio(a.id)
      setInfo('Em fila: o relatório aparece aqui quando o Claude acabar (1-3 min).')
    } catch (e) {
      setInfo(msgErro(e))
      setAGerar(false)
    }
  }
  return (
    <div className="pad wide cnt bib">
      <button type="button" className="linkbtn bib-voltar" onClick={onVoltar}><ArrowLeft size={15} /> Biblioteca</button>
      <header className="tend-h">
        <div>
          <h1>{a.nome}</h1>
          <p className="mut">{NOME_TIPO_ALVO[a.tipo]} · {data(a.criadoEm)} · {/^https?:\/\//.test(a.alvo) ? <a href={a.alvo} target="_blank" rel="noreferrer">{a.alvo.slice(0, 80)}</a> : a.alvo.slice(0, 80)}</p>
        </div>
        <div className="row bib-acoes">
          {a.relatorio && <button type="button" className="btn" onClick={() => void copiar(a.relatorio).then(() => setInfo('Relatório copiado.'))}><FileText size={15} /> Copiar</button>}
          {a.pasta && <button type="button" className="btn" onClick={() => void window.api.reverse.abrirPasta(a.id)}><FolderOpen size={15} /> Pasta</button>}
          <button type="button" className="icobtn" aria-label="Apagar da biblioteca" title="Apagar da biblioteca (os ficheiros ficam no vault)" onClick={() => void apagar()}><Trash2 size={15} /></button>
        </div>
      </header>
      {info && <p className="mut small" role="status">{info}</p>}
      <div className={`bib-det ${a.video ? 'com-video' : ''}`}>
        {a.video && (
          <div className="bib-video">
            <video src={a.video} controls preload="metadata" poster={a.miniatura || undefined} />
          </div>
        )}
        <section className="card rv-rel">
          {a.relatorio ? (
            <MarkdownSeguro texto={a.relatorio} />
          ) : a.estado === 'erro' ? (
            <p className="err">{a.erro}</p>
          ) : (
            <div className="empty">
              <h3>Só ficha técnica</h3>
              <p>Esta análise veio da biblioteca de referências: tem o vídeo, os planos e a transcrição, mas ainda não tem o relatório do Claude.</p>
              {a.resumo && <p className="mut">{a.resumo}</p>}
              <button type="button" className="btn pri big" disabled={aGerar} onClick={() => void gerar()}><Sparkles size={16} /> {aGerar ? 'A gerar…' : 'Gerar relatório'}</button>
            </div>
          )}
          {a.custoUsd !== null && <p className="mut small">Custo: {a.custoUsd.toFixed(3)} USD</p>}
        </section>
      </div>
    </div>
  )
}
