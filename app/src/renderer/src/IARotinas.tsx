import { useCallback, useEffect, useState } from 'react'
import { Pencil, Play, Plus, Trash2 } from 'lucide-react'
import type { EstadoRotinas, HorarioRotina, ModoIA, Rotina } from '../../shared/ia'
import { MarkdownSeguro } from './MarkdownSeguro'

/**
 * Elite Ecosystem, Inteligência artificial → Automações → Rotinas 24h (10/12/2026).
 * Ordens que o Diretor IA do Agent Floor corre sozinho: todos os dias a uma hora (com dias da semana
 * opcionais) ou de N em N horas. O servidor valida tudo e limita as corridas por dia.
 */

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const hora = new Intl.DateTimeFormat('pt-PT', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function quando(h: HorarioRotina): string {
  if (h.type === 'intervalo') return `De ${h.hours} em ${h.hours} horas`
  const dias = h.days?.length ? h.days.map((d) => DIAS[d]).join(', ') : 'Todos os dias'
  return `${dias} às ${h.time}`
}

interface Rascunho {
  id?: string
  name: string
  text: string
  mode: ModoIA
  tipo: 'diario' | 'intervalo'
  time: string
  days: number[]
  hours: number
  enabled: boolean
}
const NOVA: Rascunho = { name: '', text: '', mode: 'diretor', tipo: 'diario', time: '10:00', days: [], hours: 6, enabled: true }
const deRotina = (r: Rotina): Rascunho => ({
  id: r.id,
  name: r.name,
  text: r.text,
  mode: r.mode,
  tipo: r.schedule.type,
  time: r.schedule.time ?? '10:00',
  days: r.schedule.days ?? [],
  hours: r.schedule.hours ?? 6,
  enabled: r.enabled,
})

export function IARotinas() {
  const [estado, setEstado] = useState<EstadoRotinas | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [edicao, setEdicao] = useState<Rascunho | null>(null)
  const [aGravar, setAGravar] = useState(false)
  const [aberta, setAberta] = useState<string | null>(null)

  const carregar = useCallback(() => {
    window.api.ia.rotinas().then((e) => { setEstado(e); setErro(null) }).catch((x) => setErro(msg(x)))
  }, [])
  useEffect(() => {
    carregar()
    const id = setInterval(carregar, 15_000)
    return () => clearInterval(id)
  }, [carregar])

  const guardar = async (r: Rascunho): Promise<void> => {
    setAGravar(true)
    setErro(null)
    try {
      await window.api.ia.rotinaGuardar({
        ...(r.id ? { id: r.id } : {}),
        name: r.name.trim(),
        text: r.text.trim(),
        mode: r.mode,
        enabled: r.enabled,
        schedule: r.tipo === 'intervalo' ? { type: 'intervalo', hours: r.hours } : { type: 'diario', time: r.time, days: r.days },
      })
      setEdicao(null)
      carregar()
    } catch (x) {
      setErro(msg(x))
    } finally {
      setAGravar(false)
    }
  }
  const acao = (f: () => Promise<unknown>): void => {
    setErro(null)
    f().then(carregar).catch((x) => setErro(msg(x)))
  }

  const rotinas = estado?.routines ?? []
  const historico = (estado?.history ?? []).slice(0, 12)

  return (
    <div className="pad wide ia-rot">
      <header className="tend-h">
        <div>
          <h1>Rotinas 24h</h1>
          <p className="mut">Ordens que o Diretor IA corre sozinho, a uma hora certa ou de tantas em tantas horas. O Agent Floor tem de estar ligado (fica na bandeja).</p>
        </div>
        {!edicao && <button type="button" className="btn pri" onClick={() => setEdicao({ ...NOVA })}><Plus size={15} /> Nova rotina</button>}
      </header>

      {erro && <p className="err" role="alert">{erro}</p>}
      {estado && <p className="mut small">Corridas hoje: {estado.usedToday} de {estado.maxPerDay}.</p>}

      {edicao && (
        <section className="card ia-rot-form">
          <label className="fld"><span className="lbl">Nome</span><input className="inp" maxLength={80} placeholder="Ex.: Resumo das leads da manhã" value={edicao.name} onChange={(e) => setEdicao({ ...edicao, name: e.target.value })} /></label>
          <label className="fld"><span className="lbl">Ordem</span><textarea className="inp" rows={3} maxLength={4000} placeholder="O que o Diretor IA deve fazer de cada vez" value={edicao.text} onChange={(e) => setEdicao({ ...edicao, text: e.target.value })} /></label>
          <div className="ia-rot-linha">
            <div className="seg" role="radiogroup" aria-label="Quem responde">
              <button type="button" role="radio" aria-checked={edicao.mode === 'diretor'} className={edicao.mode === 'diretor' ? 'on' : ''} onClick={() => setEdicao({ ...edicao, mode: 'diretor' })}>Diretor</button>
              <button type="button" role="radio" aria-checked={edicao.mode === 'comparar'} className={edicao.mode === 'comparar' ? 'on' : ''} onClick={() => setEdicao({ ...edicao, mode: 'comparar' })}>4 IAs</button>
            </div>
            <div className="seg" role="radiogroup" aria-label="Horário">
              <button type="button" role="radio" aria-checked={edicao.tipo === 'diario'} className={edicao.tipo === 'diario' ? 'on' : ''} onClick={() => setEdicao({ ...edicao, tipo: 'diario' })}>A uma hora</button>
              <button type="button" role="radio" aria-checked={edicao.tipo === 'intervalo'} className={edicao.tipo === 'intervalo' ? 'on' : ''} onClick={() => setEdicao({ ...edicao, tipo: 'intervalo' })}>De N em N horas</button>
            </div>
            {edicao.tipo === 'diario' ? (
              <>
                <input className="inp sm ia-rot-hora" type="time" aria-label="Hora" value={edicao.time} onChange={(e) => setEdicao({ ...edicao, time: e.target.value })} />
                <div className="ia-rot-dias" role="group" aria-label="Dias (nenhum = todos)">
                  {DIAS.map((d, i) => {
                    const on = edicao.days.includes(i)
                    return <button key={d} type="button" className={`ia-chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setEdicao({ ...edicao, days: on ? edicao.days.filter((x) => x !== i) : [...edicao.days, i].sort() })}>{d}</button>
                  })}
                </div>
              </>
            ) : (
              <label className="ia-rot-horas"><input className="inp sm" type="number" min={1} max={168} value={edicao.hours} onChange={(e) => setEdicao({ ...edicao, hours: Number(e.target.value) })} aria-label="Horas" /> horas</label>
            )}
          </div>
          <p className="mut small">Sem dias escolhidos, corre todos os dias.</p>
          <div className="row">
            <button type="button" className="btn pri" disabled={aGravar || !edicao.name.trim() || !edicao.text.trim()} onClick={() => void guardar(edicao)}>{aGravar ? 'A guardar…' : 'Guardar rotina'}</button>
            <button type="button" className="btn" onClick={() => setEdicao(null)}>Cancelar</button>
          </div>
        </section>
      )}

      {estado && !rotinas.length && !edicao && <div className="empty"><h3>Ainda não há rotinas</h3><p>Cria uma ordem que corre sozinha, por exemplo um resumo das leads todos os dias às 9h.</p></div>}

      <div className="ia-rot-lista">
        {rotinas.map((r) => (
          <article key={r.id} className={`card ia-rot-item ${r.enabled ? '' : 'off'}`}>
            <div className="ia-rot-top">
              <div>
                <h3>{r.name}</h3>
                <span className="mut small">{quando(r.schedule)} · {r.mode === 'comparar' ? '4 IAs' : 'Diretor'}{r.running ? ' · a correr agora' : r.nextAt && r.enabled ? ` · próxima: ${hora.format(new Date(r.nextAt))}` : ''}</span>
              </div>
              <div className="row">
                <label className="ia-rot-liga" title={r.enabled ? 'Ligada' : 'Desligada'}>
                  <input type="checkbox" checked={r.enabled} onChange={(e) => void guardar({ ...deRotina(r), enabled: e.target.checked })} /> {r.enabled ? 'Ligada' : 'Desligada'}
                </label>
                <button type="button" className="icobtn" aria-label={`Correr ${r.name} agora`} title="Correr agora" onClick={() => acao(() => window.api.ia.rotinaCorrer(r.id))}><Play size={15} /></button>
                <button type="button" className="icobtn" aria-label={`Editar ${r.name}`} title="Editar" onClick={() => setEdicao(deRotina(r))}><Pencil size={15} /></button>
                <button type="button" className="icobtn" aria-label={`Apagar ${r.name}`} title="Apagar" onClick={() => acao(() => window.api.ia.rotinaApagar(r.id))}><Trash2 size={15} /></button>
              </div>
            </div>
            <p className="ia-notas">{r.text}</p>
            {r.lastRunAt > 0 && <p className="mut small">Última: {hora.format(new Date(r.lastRunAt))}{r.lastStatus ? ` · ${r.lastStatus}` : ''}</p>}
          </article>
        ))}
      </div>

      {historico.length > 0 && (
        <section className="ia-rot-hist">
          <h2>Últimas ordens</h2>
          <ul>
            {historico.map((h) => (
              <li key={h.id} className={`ia-passo ${aberta === h.id ? 'open' : ''}`}>
                <button type="button" className="ia-passo-h" aria-expanded={aberta === h.id} onClick={() => setAberta(aberta === h.id ? null : h.id)}>
                  <span className={`ia-dot s-${h.phase === 'done' ? 'done' : h.phase === 'error' ? 'error' : 'working'}`} aria-hidden="true" />
                  <b>{h.name || (h.source === 'manual' ? 'Ordem manual' : 'Rotina')}</b>
                  <span className="ia-tarefa">{h.text}</span>
                  <span className="mut small">{hora.format(new Date(h.startedAt))}</span>
                </button>
                {aberta === h.id && <div className="ia-txt">{h.final ? <MarkdownSeguro texto={h.final} /> : <p className="err">{h.error || 'Sem resposta.'}</p>}</div>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
