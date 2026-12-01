import { useEffect, useState } from 'react'
import { Eye, RefreshCw, Trash2 } from 'lucide-react'
import type { Vigia } from '../../shared/pesquisa'
import { msgErro } from './ConteudoUI'

/** Engenharia reversa → Vigiar sites: concorrentes lidos de X em X dias; mudanças entram na Biblioteca. */

const quando = (d: string | null): string => {
  if (!d) return 'ainda não lido'
  const m = d.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/)
  return m ? `${m[3]}/${m[2]} ${m[4]}:${m[5]}` : d
}

export function VigiarSites() {
  const [lista, setLista] = useState<Vigia[]>([])
  const [url, setUrl] = useState('')
  const [dias, setDias] = useState(7)
  const [aFazer, setAFazer] = useState<number | 'novo' | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    window.api.reverse.vigias().then(setLista).catch((e) => setErro(msgErro(e)))
  }, [])
  const correr = async (k: number | 'novo', f: () => Promise<Vigia[]>): Promise<void> => {
    setAFazer(k)
    setErro(null)
    try {
      setLista(await f())
    } catch (e) {
      setErro(msgErro(e))
    } finally {
      setAFazer(null)
    }
  }

  return (
    <section className="card vg">
      <div className="cnt-estr-h">
        <div>
          <h3><Eye size={16} /> Vigiar sites</h3>
          <span className="mut small">Lê o site de concorrentes de X em X dias. Se mudar (ofertas, preços, páginas), aparece na Biblioteca e recebes um aviso.</span>
        </div>
      </div>
      <div className="vg-novo">
        <input className="inp" placeholder="https://site-do-concorrente.pt" value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && url.trim()) void correr('novo', () => window.api.reverse.vigiar(url.trim(), dias).then((l) => (setUrl(''), l))) }} aria-label="Site a vigiar" />
        <select className="inp" value={dias} onChange={(e) => setDias(Number(e.target.value))} aria-label="De quantos em quantos dias">
          <option value={1}>Todos os dias</option>
          <option value={3}>De 3 em 3 dias</option>
          <option value={7}>Todas as semanas</option>
          <option value={14}>De 2 em 2 semanas</option>
          <option value={30}>Todos os meses</option>
        </select>
        <button type="button" className="btn pri" disabled={!url.trim() || aFazer !== null} onClick={() => void correr('novo', () => window.api.reverse.vigiar(url.trim(), dias).then((l) => (setUrl(''), l)))}>{aFazer === 'novo' ? 'A ler…' : 'Vigiar'}</button>
      </div>
      {erro && <p className="err small" role="alert">{erro}</p>}
      {lista.length > 0 && (
        <ul className="vg-lista">
          {lista.map((v) => (
            <li key={v.id}>
              <div>
                <b>{v.nome || v.url}</b>
                <span className="mut small">
                  {v.intervaloDias === 1 ? 'diário' : `de ${v.intervaloDias} em ${v.intervaloDias} dias`} · lido {quando(v.ultimoEm)}
                  {v.ultimaMudancaEm ? ` · mudou ${quando(v.ultimaMudancaEm)}` : ''}
                </span>
                {v.erro && <span className="err small">{v.erro}</span>}
              </div>
              <button type="button" className="btn sm" disabled={aFazer !== null} onClick={() => void correr(v.id, () => window.api.reverse.verificarAgora(v.id))}><RefreshCw size={13} /> {aFazer === v.id ? 'A ler…' : 'Ver agora'}</button>
              <button type="button" className="icobtn" aria-label={`Deixar de vigiar ${v.nome}`} onClick={() => void correr(v.id, () => window.api.reverse.deixarDeVigiar(v.id))}><Trash2 size={15} /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
