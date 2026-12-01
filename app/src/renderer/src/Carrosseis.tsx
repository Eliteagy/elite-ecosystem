import { useEffect, useMemo, useState } from 'react'
import { FolderOpen, ImagePlus, Sparkles, Trash2 } from 'lucide-react'
import { FUNIS, TEMPLATES_CARROSSEL, type Carrossel, type Funil, type Slide } from '../../shared/conteudo'
import { htmlSlide } from '../../shared/carrossel-html'
import { AvisoChave, msgErro, SeletorCliente, useCliente } from './ConteudoUI'

/** Elite Ecosystem, Conteúdo → Carrosséis: template → a IA escreve → fotos com licença aberta → PNG 1080×1350. */

const NOME_FUNIL: Record<Funil, string> = { topo: 'Topo de funil', meio: 'Meio de funil', fundo: 'Fundo de funil' }

/** Um slide em tamanho real (1080×1350) reduzido a 216×270 por CSS: o que se vê é o que sai no PNG. */
function MiniSlide({ c, i, imgs, sel, onClick }: { c: Carrossel; i: number; imgs: Record<string, string>; sel: boolean; onClick: () => void }) {
  const html = useMemo(() => htmlSlide(c, i, imgs[c.slides[i]!.imagem] ?? ''), [c, i, imgs])
  return (
    <button type="button" className={`cnt-mini ${sel ? 'on' : ''}`} onClick={onClick} aria-label={`Slide ${i + 1}`}>
      <iframe title={`Slide ${i + 1}`} srcDoc={html} sandbox="" tabIndex={-1} />
    </button>
  )
}

export function Carrosseis({ onLigacoes }: { onLigacoes: () => void }) {
  const [cliente, clientes, escolher] = useCliente()
  const [funil, setFunil] = useState<Funil>('topo')
  const [template, setTemplate] = useState('lista')
  const [tema, setTema] = useState('')
  const [handle, setHandle] = useState('@eliteagency')
  const [lista, setLista] = useState<Carrossel[]>([])
  const [atual, setAtual] = useState<Carrossel | null>(null)
  const [sel, setSel] = useState(0)
  const [imgs, setImgs] = useState<Record<string, string>>({})
  const [aFazer, setAFazer] = useState<'escrever' | 'imagens' | 'exportar' | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  useEffect(() => {
    window.api.carrosseis.listar().then((l) => {
      setLista(l)
      setAtual(l[0] ?? null)
    }).catch((e) => setErro(msgErro(e)))
    window.api.carrosseis.imagens().then(setImgs).catch(() => {})
  }, [])

  const correr = async (o: 'escrever' | 'imagens' | 'exportar', f: () => Promise<void>): Promise<void> => {
    setAFazer(o)
    setErro(null)
    setInfo(null)
    try {
      await f()
    } catch (e) {
      setErro(msgErro(e))
    } finally {
      setAFazer(null)
    }
  }
  const mostrar = (c: Carrossel): void => {
    setAtual(c)
    setLista((l) => [c, ...l.filter((x) => x.id !== c.id)])
  }
  const escrever = (): Promise<void> =>
    correr('escrever', async () => {
      const c = await window.api.carrosseis.escrever({ template, cliente: cliente.nome, nicho: cliente.nicho, publico: cliente.publico, oferta: cliente.oferta, tema: tema.trim(), handle })
      mostrar(c)
      setSel(0)
    })
  const preencher = (): Promise<void> =>
    correr('imagens', async () => {
      if (!atual) return
      const c = await window.api.carrosseis.preencherImagens(atual.id)
      setImgs(await window.api.carrosseis.imagens())
      mostrar(c)
      if (!c.slides.some((s) => s.imagem)) setInfo('Não encontrei fotos para estes slides. Ficam com fundo liso.')
    })
  const exportar = (): Promise<void> =>
    correr('exportar', async () => {
      if (!atual) return
      const r = await window.api.carrosseis.exportar(atual.id)
      setInfo(`${r.ficheiros.length} PNG exportados para ${r.pasta}`)
      mostrar({ ...atual, pasta: r.pasta, exportadoEm: new Date().toISOString() })
    })
  const editar = (campo: keyof Slide, v: string): void => {
    if (!atual) return
    const slides = atual.slides.map((s, i) => (i === sel ? { ...s, [campo]: v } : s))
    setAtual({ ...atual, slides })
  }
  const gravar = async (c: Carrossel): Promise<void> => {
    try {
      mostrar(await window.api.carrosseis.guardar(c.id, c.slides, c.handle))
    } catch (e) {
      setErro(msgErro(e))
    }
  }
  const apagar = async (): Promise<void> => {
    if (!atual) return
    await window.api.carrosseis.apagar(atual.id).catch(() => {})
    const l = lista.filter((x) => x.id !== atual.id)
    setLista(l)
    setAtual(l[0] ?? null)
  }
  const slide = atual?.slides[sel]

  return (
    <div className="pad wide cnt">
      <header className="tend-h">
        <div>
          <h1>Carrosséis</h1>
          <p className="mut">Escolhe o template, a IA escreve os slides e preenche as fotos. Exporta PNG 1080×1350 pronto a publicar, sem Canva.</p>
        </div>
        <SeletorCliente cliente={cliente} clientes={clientes} onEscolher={escolher} />
      </header>

      <AvisoChave onLigacoes={onLigacoes} />

      <div className="tend-filtros">
        <div className="seg" role="radiogroup" aria-label="Funil">
          {FUNIS.map((f) => <button key={f} type="button" role="radio" aria-checked={funil === f} className={funil === f ? 'on' : ''} onClick={() => { setFunil(f); setTemplate(TEMPLATES_CARROSSEL.find((t) => t.funil === f)!.id) }}>{NOME_FUNIL[f]}</button>)}
        </div>
      </div>
      <div className="cnt-tpls" role="radiogroup" aria-label="Template">
        {TEMPLATES_CARROSSEL.filter((t) => t.funil === funil).map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={template === t.id} className={`cnt-tpl ${template === t.id ? 'on' : ''}`} onClick={() => setTemplate(t.id)}>
            <b>{t.nome}</b><span className="mut small">{t.resumo}</span>
          </button>
        ))}
      </div>

      <section className="card cnt-gerar">
        <input className="inp" maxLength={300} placeholder="Tema: ex. 5 erros que fazem uma casa ficar meses à venda" value={tema} onChange={(e) => setTema(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && tema.trim().length >= 3) void escrever() }} />
        <input className="inp cnt-handle" maxLength={40} aria-label="@ da conta" value={handle} onChange={(e) => setHandle(e.target.value)} />
        <button type="button" className="btn pri big" disabled={aFazer !== null || tema.trim().length < 3} onClick={() => void escrever()}><Sparkles size={16} /> {aFazer === 'escrever' ? 'A escrever…' : 'Escrever com IA'}</button>
      </section>

      {erro && <p className="err" role="alert">{erro}</p>}
      {info && <p className="mut small" role="status">{info}</p>}

      {atual && (
        <section className="card">
          <div className="cnt-estr-h">
            <div>
              <h3>{atual.tema}</h3>
              <span className="mut small">{TEMPLATES_CARROSSEL.find((t) => t.id === atual.template)?.nome} · {atual.cliente} · {atual.slides.length} slides{atual.exportadoEm ? ' · exportado' : ''}</span>
            </div>
            <div className="row">
              {lista.length > 1 && (
                <select className="inp sm" value={atual.id} onChange={(e) => { setAtual(lista.find((x) => x.id === Number(e.target.value)) ?? null); setSel(0) }} aria-label="Carrosséis guardados">
                  {lista.map((x) => <option key={x.id} value={x.id}>{x.tema.slice(0, 40)}</option>)}
                </select>
              )}
              <button type="button" className="btn" disabled={aFazer !== null} onClick={() => void preencher()}><ImagePlus size={15} /> {aFazer === 'imagens' ? 'A procurar fotos…' : 'Preencher imagens'}</button>
              {atual.pasta && <button type="button" className="btn" onClick={() => void window.api.carrosseis.abrirPasta(atual.id)}><FolderOpen size={15} /> Pasta</button>}
              <button type="button" className="btn pri big" disabled={aFazer !== null} onClick={() => void exportar()}>{aFazer === 'exportar' ? 'A exportar…' : `Exportar ${atual.slides.length} PNG`}</button>
              <button type="button" className="icobtn" aria-label="Apagar carrossel" onClick={() => void apagar()}><Trash2 size={15} /></button>
            </div>
          </div>
          <div className="cnt-slides">
            {atual.slides.map((_, i) => <MiniSlide key={i} c={atual} i={i} imgs={imgs} sel={i === sel} onClick={() => setSel(i)} />)}
          </div>
          {slide && (
            <div className="cnt-editar">
              <label className="fld"><span className="lbl">Título do slide {sel + 1}</span><input className="inp" maxLength={160} value={slide.titulo} onChange={(e) => editar('titulo', e.target.value)} onBlur={() => void gravar(atual)} /></label>
              <label className="fld"><span className="lbl">Texto</span><textarea className="inp" rows={2} maxLength={400} value={slide.texto} onChange={(e) => editar('texto', e.target.value)} onBlur={() => void gravar(atual)} /></label>
              {slide.imagem && <button type="button" className="linkbtn small" onClick={() => { const c = { ...atual, slides: atual.slides.map((s, i) => (i === sel ? { ...s, imagem: '' } : s)) }; setAtual(c); void gravar(c) }}>Tirar a foto deste slide</button>}
            </div>
          )}
          <p className="mut small">Fotos do Openverse com licença aberta para uso comercial; os créditos vão no ficheiro creditos-fotos.txt da exportação.</p>
        </section>
      )}
    </div>
  )
}
