import { useEffect, useRef, useState } from 'react'
import { mmss, type Faixa, type MarcaGravacao, type SessaoGravacao } from '../../shared/gravador'
import './gravador.css'

/**
 * Barra da gravação (mock design/mock-gravador-A.png): janela própria, por cima de tudo e escondida da captura.
 * Grava três pistas: o ecrã com o som todo (vídeo), o microfone (Gui) e o som do PC (cliente). Cada pista vai
 * para o disco aos pedaços de 2 s, por isso uma falha da app não perde a chamada inteira.
 */

const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))
const tipoVideo = (): string => ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
const tipoAudio = (): string => (MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : '')

type Motor = {
  recs: MediaRecorder[]
  streams: MediaStream[]
  ctx: AudioContext
  niveis: { mic: AnalyserNode | null; sis: AnalyserNode | null }
  envios: Promise<unknown>[]
}

function nivel(a: AnalyserNode | null, buf: Uint8Array<ArrayBuffer>): number {
  if (!a) return 0
  a.getByteTimeDomainData(buf)
  let max = 0
  for (const v of buf) max = Math.max(max, Math.abs(v - 128))
  return Math.min(1, max / 70)
}

export function BarraGravador() {
  const [sessao, setSessao] = useState<SessaoGravacao | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [segundos, setSegundos] = useState(0)
  const [pausa, setPausa] = useState(false)
  const [aParar, setAParar] = useState(false)
  const [notaAberta, setNotaAberta] = useState(false)
  const [nota, setNota] = useState('')
  const [marcas, setMarcas] = useState<MarcaGravacao[]>([])
  const [niv, setNiv] = useState<{ mic: number[]; sis: number[] }>({ mic: [0, 0, 0, 0, 0], sis: [0, 0, 0, 0, 0] })
  const [semMic, setSemMic] = useState(false)
  const motor = useRef<Motor | null>(null)
  const tempo = useRef({ acumulado: 0, desde: 0, pausa: false })
  const parado = useRef(false)
  const entrada = useRef<HTMLInputElement>(null)

  const agoraSeg = (): number => {
    const t = tempo.current
    return (t.acumulado + (t.pausa ? 0 : performance.now() - t.desde)) / 1000
  }

  useEffect(() => {
    document.documentElement.classList.add('grav-janela')
    let vivo = true
    ;(async () => {
      const s = await window.api.gravador.sessao()
      if (!vivo) return
      setSessao(s)
      // Ecrã + som do PC: o main entrega a fonte escolhida (e recusa qualquer outra).
      const ecra = await navigator.mediaDevices
        .getDisplayMedia({ video: { frameRate: { max: 30 }, width: { max: 1920 }, height: { max: 1080 } }, audio: true })
        .catch(() => {
          throw new Error('Não consegui apanhar o ecrã escolhido. Fecha a barra e escolhe outra vez.')
        })
      let mic: MediaStream | null = null
      try {
        mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
      } catch {
        setSemMic(true)
      }
      const ctx = new AudioContext()
      const destino = ctx.createMediaStreamDestination()
      const ligar = (st: MediaStream | null): AnalyserNode | null => {
        if (!st?.getAudioTracks().length) return null
        const src = ctx.createMediaStreamSource(st)
        const an = ctx.createAnalyser()
        an.fftSize = 512
        src.connect(an)
        src.connect(destino)
        return an
      }
      const sisSo = new MediaStream(ecra.getAudioTracks())
      const niveis = { mic: ligar(mic), sis: ligar(sisSo) }
      const envios: Promise<unknown>[] = []
      const gravar = (faixa: Faixa, st: MediaStream, tipo: string, bits: Partial<MediaRecorderOptions>): MediaRecorder | null => {
        if (!st.getTracks().length) return null
        const r = new MediaRecorder(st, { ...(tipo ? { mimeType: tipo } : {}), ...bits })
        let cadeia: Promise<unknown> = Promise.resolve()
        r.ondataavailable = (e) => {
          if (!e.data.size) return
          // por ordem: o arrayBuffer() de um pedaço pode acabar depois do seguinte
          cadeia = cadeia.then(async () => window.api.gravador.pedaco(faixa, new Uint8Array(await e.data.arrayBuffer()))).catch((x) => setErro(msg(x)))
          envios.push(cadeia)
        }
        r.start(2000)
        return r
      }
      const video = new MediaStream([...ecra.getVideoTracks(), ...destino.stream.getAudioTracks()])
      const recs = [
        gravar('video', video, tipoVideo(), { videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 128_000 }),
        mic ? gravar('mic', mic, tipoAudio(), { audioBitsPerSecond: 64_000 }) : null,
        gravar('sistema', sisSo, tipoAudio(), { audioBitsPerSecond: 64_000 }),
      ].filter((r): r is MediaRecorder => !!r)
      motor.current = { recs, streams: [ecra, ...(mic ? [mic] : [])], ctx, niveis, envios }
      tempo.current = { acumulado: 0, desde: performance.now(), pausa: false }
      // Se a janela partilhada fechar (fim do Meet), a gravação para sozinha.
      ecra.getVideoTracks()[0]?.addEventListener('ended', () => void parar())
    })().catch((x) => setErro(msg(x)))
    return () => {
      vivo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const buf = new Uint8Array(new ArrayBuffer(512))
    const t = setInterval(() => {
      setSegundos(agoraSeg())
      const m = motor.current
      if (!m) return
      const a = nivel(m.niveis.mic, buf)
      const b = nivel(m.niveis.sis, buf)
      setNiv((n) => ({ mic: [...n.mic.slice(1), a], sis: [...n.sis.slice(1), b] }))
    }, 200)
    return () => clearInterval(t)
  }, [])

  const marcar = (texto: string | null): void => {
    const m = { t: agoraSeg(), texto }
    window.api.gravador
      .marca(m)
      .then(() => setMarcas((l) => [...l, m]))
      .catch((x) => setErro(msg(x)))
  }

  const abrirNota = (abrir: boolean): void => {
    setNotaAberta(abrir)
    void window.api.gravador.expandir(abrir)
    if (abrir) setTimeout(() => entrada.current?.focus(), 50)
  }

  const alternarPausa = (): void => {
    const m = motor.current
    if (!m) return
    const t = tempo.current
    if (t.pausa) {
      m.recs.forEach((r) => r.state === 'paused' && r.resume())
      tempo.current = { ...t, pausa: false, desde: performance.now() }
    } else {
      m.recs.forEach((r) => r.state === 'recording' && r.pause())
      tempo.current = { ...t, pausa: true, acumulado: t.acumulado + performance.now() - t.desde }
    }
    setPausa(!t.pausa)
  }

  const parar = async (): Promise<void> => {
    if (parado.current) return
    parado.current = true
    setAParar(true)
    const m = motor.current
    const seg = agoraSeg()
    if (m) {
      await Promise.all(m.recs.map((r) => new Promise<void>((ok) => (r.state === 'inactive' ? ok() : ((r.onstop = () => ok()), r.stop())))))
      await Promise.allSettled(m.envios)
      m.streams.forEach((s) => s.getTracks().forEach((t) => t.stop()))
      void m.ctx.close()
    }
    await window.api.gravador.parar(seg).catch((x) => setErro(msg(x)))
  }

  useEffect(
    () =>
      window.api.gravador.aoComando((c) => {
        if (c === 'parar') void parar()
        else if (c === 'momento') marcar(null)
        else abrirNota(true)
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const guardarNota = (): void => {
    const t = nota.trim()
    if (t) marcar(t)
    setNota('')
    abrirNota(false)
  }

  const barras = (v: number[], cls: string) => (
    <span className={`grav-niv ${cls}`}>
      {v.map((x, i) => (
        <i key={i} style={{ height: `${3 + x * 13}px` }} />
      ))}
    </span>
  )

  return (
    <div className="grav">
      <div className="grav-barra">
        <span className={`grav-rec${pausa ? ' pausa' : ''}`} />
        <span className="grav-tempo">{mmss(segundos)}</span>
        <span className="grav-sep" />
        <span className="grav-lado" title={semMic ? 'Sem microfone: só o som do PC' : 'O teu microfone'}>
          Tu {semMic ? <em>sem mic</em> : barras(niv.mic, '')}
        </span>
        <span className="grav-lado">Cliente {barras(niv.sis, 'c')}</span>
        <span className="grav-sep" />
        <span className="grav-lead">{sessao?.contacto ? `${sessao.contacto.nome} · ${sessao.contacto.tipo}` : (sessao?.titulo ?? 'A preparar…')}</span>
        <span className="grav-arrasta" />
        <button type="button" className="grav-ic" title="Nota (Ctrl+Shift+N)" onClick={() => abrirNota(!notaAberta)}>✎</button>
        <button type="button" className="grav-ic" title="Marcar momento (Ctrl+Shift+M)" onClick={() => marcar(null)}>★</button>
        <button type="button" className="grav-ic" title={pausa ? 'Continuar' : 'Pausa'} onClick={alternarPausa}>{pausa ? '▶' : '❚❚'}</button>
        <button type="button" className="grav-parar" disabled={aParar} onClick={() => void parar()}>■ {aParar ? 'A guardar…' : 'Parar'}</button>
      </div>
      {(notaAberta || erro) && (
        <div className="grav-nota">
          {erro && <p className="grav-erro">{erro}</p>}
          {notaAberta && (
            <>
              <div className="grav-in">
                <input
                  ref={entrada}
                  value={nota}
                  maxLength={500}
                  placeholder="Escreve uma nota…"
                  onChange={(e) => setNota(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') guardarNota()
                    if (e.key === 'Escape') abrirNota(false)
                  }}
                />
                <em>Enter guarda · Esc fecha</em>
              </div>
              <div className="grav-notas">
                {marcas.slice(-4).map((m, i) => (
                  <div key={i}>
                    <b>{mmss(m.t)}</b>
                    {m.texto ?? '★ Momento marcado'}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
