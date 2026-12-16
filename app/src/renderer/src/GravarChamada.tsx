import { useEffect, useMemo, useRef, useState } from 'react'
import { FolderOpen, Search, X } from 'lucide-react'
import type { Chamada, ContactoCrm } from '../../shared/chamadas'
import { mmss, type FonteGravacao, type SessaoGravacao } from '../../shared/gravador'

/** Agência → Chamadas → Gravar chamada (mock design/mock-gravador-revisao.png): botão, escolha do ecrã e o vídeo com a transcrição. */

const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

export function BotaoGravar({ atual, onNova }: { atual: SessaoGravacao | null; onNova: () => void }) {
  const [desde, setDesde] = useState('')
  useEffect(() => {
    if (!atual) return
    const t = setInterval(() => setDesde(mmss((Date.now() - Date.parse(atual.inicio)) / 1000)), 1000)
    return () => clearInterval(t)
  }, [atual])
  if (atual) {
    return (
      <button type="button" className="btn sm grav-btn-on" onClick={() => void window.api.gravador.pedirParar()} title="Parar a gravação">
        <span className="grav-pt" /> A gravar {desde} · Parar
      </button>
    )
  }
  return (
    <button type="button" className="btn sm grav-btn" onClick={onNova}>
      <span className="grav-pt" /> Gravar chamada
    </button>
  )
}

export function NovaGravacao({ onFechar }: { onFechar: () => void }) {
  const [fontes, setFontes] = useState<FonteGravacao[] | null>(null)
  const [fonte, setFonte] = useState<string | null>(null)
  const [titulo, setTitulo] = useState('')
  const [texto, setTexto] = useState('')
  const [res, setRes] = useState<ContactoCrm[]>([])
  const [contacto, setContacto] = useState<ContactoCrm | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aComecar, setAComecar] = useState(false)

  useEffect(() => {
    window.api.gravador
      .fontes()
      .then((f) => {
        setFontes(f)
        // a janela do browser com a chamada aberta é a escolha mais provável
        setFonte((f.find((x) => /meet|zoom|teams|whatsapp/i.test(x.nome)) ?? f.find((x) => x.tipo === 'ecra') ?? f[0])?.id ?? null)
      })
      .catch((x) => setErro(msg(x)))
  }, [])

  useEffect(() => {
    if (contacto || texto.trim().length < 2) return setRes([])
    const t = setTimeout(() => {
      window.api.chamadas.procurarContactos(texto).then(setRes).catch(() => setRes([]))
    }, 300)
    return () => clearTimeout(t)
  }, [texto, contacto])

  const comecar = (): void => {
    if (!fonte) return
    setErro(null)
    setAComecar(true)
    window.api.gravador
      .iniciar({ fonteId: fonte, titulo: titulo.trim() || (contacto ? `Chamada · ${contacto.nome}` : 'Chamada gravada'), contacto })
      .then(onFechar)
      .catch((x) => (setErro(msg(x)), setAComecar(false)))
  }

  const ecras = (fontes ?? []).filter((f) => f.tipo === 'ecra')
  const janelas = (fontes ?? []).filter((f) => f.tipo === 'janela')

  return (
    <div className="grav-modal" role="dialog" aria-label="Gravar chamada" onClick={onFechar}>
      <div className="grav-caixa" onClick={(e) => e.stopPropagation()}>
        <div className="grav-cab">
          <h3>Gravar chamada</h3>
          <button type="button" className="cham-link" onClick={onFechar} aria-label="Fechar">
            <X size={16} />
          </button>
        </div>
        <p className="mut small">Grava o ecrã escolhido, o som do PC (o cliente) e o teu microfone. No fim, o Whisper transcreve no teu PC e a IA analisa a chamada.</p>

        <div className="cham-lab">O que gravar</div>
        {!fontes && !erro && <p className="mut small">A procurar ecrãs e janelas…</p>}
        <div className="grav-fontes">
          {[...ecras, ...janelas].map((f) => (
            <button key={f.id} type="button" className={`grav-fonte${fonte === f.id ? ' on' : ''}`} onClick={() => setFonte(f.id)} title={f.nome}>
              <img src={f.miniatura} alt="" />
              <span>{f.tipo === 'ecra' ? `Ecrã inteiro · ${f.nome}` : f.nome}</span>
            </button>
          ))}
        </div>

        <div className="grav-2">
          <div>
            <div className="cham-lab">Lead do CRM (opcional)</div>
            {contacto ? (
              <div className="cham-ct mut small">
                <span>
                  <b>{contacto.nome}</b> ({contacto.tipo}){' '}
                  <button type="button" className="cham-link" onClick={() => (setContacto(null), setTexto(''))}>trocar</button>
                </span>
              </div>
            ) : (
              <div className="cham-pesq">
                <Search size={13} />
                <input className="inp sm" placeholder="Nome, email ou empresa" value={texto} maxLength={100} onChange={(e) => setTexto(e.target.value)} />
              </div>
            )}
            {!contacto && res.length > 0 && (
              <div className="cham-res">
                {res.slice(0, 6).map((r) => (
                  <button key={`${r.tipo}-${r.id}`} type="button" onClick={() => (setContacto(r), setRes([]))}>
                    <b>{r.nome}</b> <span className="mut small">{[r.tipo, r.empresa].filter(Boolean).join(' · ')}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="cham-lab">Título (opcional)</div>
            <input className="inp sm" style={{ width: '100%' }} placeholder="Consultoria 30 min" value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} />
          </div>
        </div>

        <div className="grav-aviso">Avisa o cliente de que a chamada é gravada (RGPD). Com auscultadores, a transcrição separa melhor a tua voz da do cliente.</div>
        {erro && <p className="err">{erro}</p>}
        <div className="grav-acoes">
          <span className="mut small">
            Durante a chamada: <span className="kbd">Ctrl</span> <span className="kbd">Shift</span> <span className="kbd">N</span> nota · <span className="kbd">Ctrl</span> <span className="kbd">Shift</span> <span className="kbd">M</span> momento
          </span>
          <button type="button" className="btn sm" onClick={onFechar}>Cancelar</button>
          <button type="button" className="btn sm grav-btn" disabled={!fonte || aComecar} onClick={comecar}>
            <span className="grav-pt" /> {aComecar ? 'A começar…' : 'Começar a gravar'}
          </button>
        </div>
      </div>
    </div>
  )
}

/** Vídeo da chamada com a transcrição Gui/Cliente ao lado: clicar numa frase salta para esse momento. */
export function PlayerGravacao({ c }: { c: Chamada }) {
  const g = c.gravacao!
  const video = useRef<HTMLVideoElement>(null)
  const [t, setT] = useState(0)
  const [dur, setDur] = useState(0)
  const lista = useRef<HTMLDivElement>(null)
  const ir = (s: number): void => {
    if (!video.current) return
    video.current.currentTime = s
    void video.current.play().catch(() => undefined)
  }
  const linhas = useMemo(
    () =>
      [
        ...g.falas.map((f) => ({ t: f.de, ate: f.ate, tipo: f.quem, texto: f.texto })),
        ...g.marcas.map((m) => ({ t: m.t, ate: m.t, tipo: 'nota' as const, texto: m.texto ?? '★ Momento marcado' })),
      ].sort((a, b) => a.t - b.t),
    [g],
  )
  const atual = linhas.findIndex((l) => l.tipo !== 'nota' && t >= l.t && t < l.ate + 0.5)
  useEffect(() => {
    if (atual < 0) return
    lista.current?.querySelector(`[data-i="${atual}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [atual])

  if (g.estado !== 'pronta') {
    return (
      <div className="cham-msg">
        {g.estado === 'a gravar' && <span>● A gravar… a transcrição começa quando parares.</span>}
        {g.estado === 'a transcrever' && (
          <span>
            <span className="spin" /> A transcrever no teu PC… {g.progresso ?? 0} %
          </span>
        )}
        {g.estado === 'erro' && <span className="err">{g.erro ?? 'A gravação falhou.'}</span>}
      </div>
    )
  }

  return (
    <div className="grav-rev">
      <div className="grav-rev-v">
        {g.temVideo && (
          <video ref={video} src={`elite-grav://video/${c.id}`} controls preload="metadata" onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onLoadedMetadata={(e) => setDur(e.currentTarget.duration)} />
        )}
        {dur > 0 && Number.isFinite(dur) && g.marcas.length > 0 && (
          <div className="grav-marcas" title="Notas e momentos">
            {g.marcas.map((m, i) => (
              <button key={i} type="button" style={{ left: `${Math.min(100, (m.t / dur) * 100)}%` }} title={`${mmss(m.t)} · ${m.texto ?? 'Momento'}`} onClick={() => ir(m.t)} />
            ))}
          </div>
        )}
        <div className="grav-rev-a">
          <span className="mut small">{g.falas.length} falas · {g.marcas.length} notas</span>
          <button type="button" className="btn sm" onClick={() => void window.api.gravador.abrirPasta(c.id)}>
            <FolderOpen size={13} /> Abrir pasta
          </button>
        </div>
        {g.erro && <p className="err small">{g.erro}</p>}
      </div>
      <div className="grav-tr" ref={lista}>
        <div className="cham-lab">Transcrição · clica numa frase para saltar no vídeo</div>
        {linhas.map((l, i) =>
          l.tipo === 'nota' ? (
            <button key={i} data-i={i} type="button" className="grav-fr nota" onClick={() => ir(l.t)}>
              <time>{mmss(l.t)}</time>
              <span>✎ {l.texto}</span>
            </button>
          ) : (
            <button key={i} data-i={i} type="button" className={`grav-fr${i === atual ? ' on' : ''}`} onClick={() => ir(l.t)}>
              <time>{mmss(l.t)}</time>
              <span>
                <b className={l.tipo}>{l.tipo === 'gui' ? 'Gui' : 'Cliente'}</b> {l.texto}
              </span>
            </button>
          ),
        )}
      </div>
    </div>
  )
}
