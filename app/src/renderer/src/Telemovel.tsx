import { useCallback, useEffect, useState } from 'react'
import { BellRing, ClipboardPaste, FileUp, FolderOpen, Power, QrCode, RefreshCw, Smartphone, Unlink, X } from 'lucide-react'
import type { EstadoTelemovel, EventoEmparelhar, TelemovelDispositivo } from '../../shared/tipos'

/**
 * Elite Ecosystem, Agência > Telemóvel (12/12/2026). The phone linked to this PC through the NectarLink
 * engine the Ecosystem runs itself: pair with a QR code here, send clipboard text and files, ring it.
 */

const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

function Aparelho({ d, onFeito, onErro }: { d: TelemovelDispositivo; onFeito: (s: string) => void; onErro: (s: string) => void }) {
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [aTocar, setATocar] = useState(false)
  const correr = (f: () => Promise<unknown>, ok: string): void => {
    setOcupado(true)
    f()
      .then(() => onFeito(ok))
      .catch((x) => onErro(msg(x)))
      .finally(() => setOcupado(false))
  }
  return (
    <div className="card">
      <div className="row" style={{ alignItems: 'center', gap: 12 }}>
        <Smartphone size={28} />
        <div style={{ flex: 1 }}>
          <h3 style={{ margin: 0 }}>{d.nome}</h3>
          <p className="mut" style={{ margin: 0 }}>{d.ligacao || 'Desligado'}</p>
        </div>
        <button type="button" className="btn" disabled={ocupado} title="Desemparelhar" onClick={() => correr(() => window.api.telemovel.desemparelhar(d.id), 'Telemóvel desemparelhado.')}>
          <Unlink size={14} />
        </button>
      </div>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} placeholder="Texto ou link para o telemóvel" style={{ width: '100%', marginTop: 12 }} />
      <div className="acts" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn pri" disabled={ocupado || !texto} onClick={() => correr(() => window.api.telemovel.clipboard(d.id, texto).then(() => setTexto('')), 'Enviado para o clipboard do telemóvel.')}>
          <ClipboardPaste size={14} /> Enviar para o telemóvel
        </button>
        <button type="button" className="btn" disabled={ocupado} onClick={() => correr(() => window.api.telemovel.ficheiros(d.id).then((n) => { if (!n) throw new Error('Nenhum ficheiro escolhido.') }), 'Ficheiros enviados.')}>
          <FileUp size={14} /> Enviar ficheiros
        </button>
        <button type="button" className="btn" disabled={ocupado} onClick={() => correr(() => window.api.telemovel.tocar(d.id, !aTocar).then(() => setATocar(!aTocar)), aTocar ? 'Parou de tocar.' : 'A tocar no telemóvel.')}>
          <BellRing size={14} /> {aTocar ? 'Parar de tocar' : 'Encontrar telemóvel'}
        </button>
      </div>
    </div>
  )
}

function Emparelhar({ onFim }: { onFim: (ok: string | null, erro: string | null) => void }) {
  const [ev, setEv] = useState<EventoEmparelhar | null>(null)
  const [qr, setQr] = useState<{ qr: string; link: string } | null>(null)
  useEffect(() => {
    const parar = window.api.telemovel.aoEmparelhar((e) => {
      if (e.tipo === 'qr') setQr({ qr: e.qr, link: e.link })
      if (e.tipo === 'feito') onFim(e.mensagem || 'Telemóvel emparelhado.', null)
      else if (e.tipo === 'erro') onFim(null, e.mensagem)
      else setEv(e)
    })
    window.api.telemovel.emparelhar().catch((x) => onFim(null, msg(x)))
    return parar
  }, [onFim])
  const cancelar = (): void => {
    void window.api.telemovel.cancelar()
    onFim(null, null)
  }
  return (
    <div className="card" style={{ display: 'grid', gap: 12, justifyItems: 'center', textAlign: 'center' }}>
      {ev?.tipo === 'codigo' ? (
        <>
          <h3 style={{ margin: 0 }}>O código no telemóvel é este?</h3>
          <p style={{ fontSize: 40, letterSpacing: 8, margin: 0, fontVariantNumeric: 'tabular-nums' }}>{ev.codigo}</p>
          <div className="acts">
            <button type="button" className="btn pri" onClick={() => window.api.telemovel.confirmar(true).catch((x) => onFim(null, msg(x)))}>Sim, é igual</button>
            <button type="button" className="btn" onClick={() => window.api.telemovel.confirmar(false).catch(() => {})}>Não é</button>
          </div>
        </>
      ) : qr ? (
        <>
          <h3 style={{ margin: 0 }}>Lê este QR com a app no telemóvel</h3>
          {qr.qr && <img src={qr.qr} alt="QR para emparelhar o telemóvel" width={260} height={260} style={{ background: '#fff', borderRadius: 12, padding: 8 }} />}
          <p className="mut" style={{ margin: 0 }}>Android: NectarLink. iPhone: Elite Link. Fica válido 5 minutos.</p>
          <button type="button" className="btn" onClick={() => void navigator.clipboard.writeText(qr.link)}>Copiar link</button>
        </>
      ) : (
        <p className="mut"><span className="spin" /> A preparar o QR…</p>
      )}
      <button type="button" className="btn" onClick={cancelar}><X size={14} /> Cancelar</button>
    </div>
  )
}

export function Telemovel() {
  const [estado, setEstado] = useState<EstadoTelemovel | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [aEmparelhar, setAEmparelhar] = useState(false)
  const [aLigar, setALigar] = useState(false)
  const ver = useCallback(() => {
    window.api.telemovel.estado().then(setEstado).catch((x) => setErro(msg(x)))
  }, [])
  useEffect(() => {
    ver()
    const id = setInterval(ver, 5_000)
    return () => clearInterval(id)
  }, [ver])
  const ligar = (): void => {
    setErro(null)
    setALigar(true)
    window.api.telemovel.ligar().then(ver).catch((x) => setErro(msg(x))).finally(() => setALigar(false))
  }
  const fimEmparelhar = useCallback((ok: string | null, e: string | null) => {
    setAEmparelhar(false)
    setAviso(ok)
    setErro(e)
    ver()
  }, [ver])

  if (!estado) return <p className="mut pad"><span className="spin" /> A procurar o motor do telemóvel…</p>
  if (!estado.instalado)
    return <div className="pad"><div className="empty"><h3>Motor do telemóvel em falta</h3><p>Falta o nectarlink.exe na pasta da Ecosystem.</p></div></div>
  if (!estado.aCorrer)
    return (
      <div className="pad"><div className="empty">
        <h3>Motor do telemóvel desligado</h3>
        <p>Liga-o: fica a correr escondido e mantém o telemóvel ligado ao PC.</p>
        {erro && <p className="err" role="alert">{erro}</p>}
        <div className="acts"><button type="button" className="btn pri" disabled={aLigar} onClick={ligar}><Power size={14} /> {aLigar ? 'A ligar…' : 'Ligar'}</button></div>
      </div></div>
    )

  return (
    <div className="pad" style={{ display: 'grid', gap: 16, maxWidth: 820 }}>
      <div className="row" style={{ alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1 }}>
          <h2 style={{ margin: 0 }}>Telemóvel</h2>
          <p className="mut" style={{ margin: 0 }}>Este PC aparece no telemóvel como "{estado.nomePc}".</p>
        </div>
        <button type="button" className="btn pri" disabled={aEmparelhar} onClick={() => { setAviso(null); setErro(null); setAEmparelhar(true) }}><QrCode size={14} /> Emparelhar telemóvel</button>
        <button type="button" className="btn" onClick={() => void window.api.telemovel.abrirPasta()} title={estado.pasta}><FolderOpen size={14} /> Recebidos</button>
        <button type="button" className="btn" onClick={ver}><RefreshCw size={14} /></button>
      </div>
      {aviso && <p className="ok" role="status">{aviso}</p>}
      {erro && <p className="err" role="alert">{erro}</p>}
      {aEmparelhar && <Emparelhar onFim={fimEmparelhar} />}
      {estado.dispositivos.length === 0
        ? !aEmparelhar && (
            <div className="empty">
              <h3>Nenhum telemóvel emparelhado</h3>
              <p>Carrega em "Emparelhar telemóvel" e lê o QR com a app no telemóvel.</p>
            </div>
          )
        : estado.dispositivos.map((d) => (
            <Aparelho key={d.id} d={d} onFeito={(s) => { setErro(null); setAviso(s); ver() }} onErro={(s) => { setAviso(null); setErro(s) }} />
          ))}
    </div>
  )
}
