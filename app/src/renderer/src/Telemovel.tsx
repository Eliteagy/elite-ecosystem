import { useCallback, useEffect, useState } from 'react'
import { BatteryCharging, BatteryMedium, BellRing, ClipboardPaste, FileUp, MessageSquareText, Power, QrCode, RefreshCw, Smartphone } from 'lucide-react'
import type { EstadoTelemovel, TelemovelDispositivo } from '../../shared/tipos'

/**
 * Elite Ecosystem, Agência > Telemóvel (12/12/2026). O telemóvel ligado ao PC pelo NectarLink:
 * estado, bateria, enviar texto/ficheiros/clipboard e "encontrar o telemóvel". Emparelhar abre a janela do NectarLink.
 */

const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

const LIGACAO: Record<string, string> = {
  lan: 'Rede local',
  usb: 'Cabo USB',
  usbnet: 'Cabo USB',
  relay: 'Via internet (relay)',
  bluetooth: 'Bluetooth',
  connecting: 'A ligar…',
  offline: 'Desligado',
}

function Aparelho({ d, onFeito, onErro }: { d: TelemovelDispositivo; onFeito: (s: string) => void; onErro: (s: string) => void }) {
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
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
          <p className="mut" style={{ margin: 0 }}>
            {d.sistema === 'ios' ? 'iPhone' : d.sistema === 'android' ? 'Android' : d.sistema} · {LIGACAO[d.ligacao] ?? d.ligacao}
          </p>
        </div>
        {d.bateria && (
          <span className="mut" title="Bateria">
            {d.bateria.aCarregar ? <BatteryCharging size={16} /> : <BatteryMedium size={16} />} {d.bateria.nivel}%
          </span>
        )}
      </div>
      <textarea value={texto} onChange={(e) => setTexto(e.target.value)} rows={3} placeholder="Texto ou link para o telemóvel" style={{ width: '100%', marginTop: 12 }} />
      <div className="acts" style={{ flexWrap: 'wrap' }}>
        <button type="button" className="btn pri" disabled={ocupado || !texto.trim()} onClick={() => correr(() => window.api.telemovel.texto(d.id, texto).then(() => setTexto('')), 'Texto enviado.')}>
          <MessageSquareText size={14} /> Enviar texto
        </button>
        <button type="button" className="btn" disabled={ocupado || !texto} onClick={() => correr(() => window.api.telemovel.clipboard(d.id, texto), 'Copiado para o clipboard do telemóvel.')}>
          <ClipboardPaste size={14} /> Pôr no clipboard
        </button>
        <button type="button" className="btn" disabled={ocupado} onClick={() => correr(() => window.api.telemovel.ficheiros(d.id).then((n) => { if (!n) throw new Error('Nenhum ficheiro escolhido.') }), 'Ficheiros enviados.')}>
          <FileUp size={14} /> Enviar ficheiros
        </button>
        <button type="button" className="btn" disabled={ocupado || !d.online} onClick={() => correr(() => window.api.telemovel.tocar(d.id, !d.aTocar), d.aTocar ? 'Parou de tocar.' : 'A tocar no telemóvel.')}>
          <BellRing size={14} /> {d.aTocar ? 'Parar de tocar' : 'Encontrar telemóvel'}
        </button>
      </div>
    </div>
  )
}

export function Telemovel() {
  const [estado, setEstado] = useState<EstadoTelemovel | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const ver = useCallback(() => {
    window.api.telemovel.estado().then(setEstado).catch((x) => setErro(msg(x)))
  }, [])
  useEffect(() => {
    ver()
    const id = setInterval(ver, 5_000)
    return () => clearInterval(id)
  }, [ver])
  const abrir = (): void => {
    setErro(null)
    window.api.telemovel.abrir().then(() => setTimeout(ver, 4_000)).catch((x) => setErro(msg(x)))
  }

  if (!estado) return <p className="mut pad"><span className="spin" /> A procurar o NectarLink…</p>
  if (!estado.instalado)
    return (
      <div className="pad"><div className="empty"><h3>NectarLink não instalado</h3><p>Instala o NectarLink para Windows para ligar o telemóvel a este PC.</p></div></div>
    )
  if (!estado.api)
    return (
      <div className="pad"><div className="empty">
        <h3>Falta ligar a API local</h3>
        <p>No NectarLink: Definições &gt; Ligação &gt; API de automação local.</p>
        <div className="acts"><button type="button" className="btn pri" onClick={abrir}><Power size={14} /> Abrir NectarLink</button><button type="button" className="btn" onClick={ver}><RefreshCw size={14} /> Verificar</button></div>
      </div></div>
    )
  if (!estado.aCorrer)
    return (
      <div className="pad"><div className="empty">
        <h3>NectarLink fechado</h3>
        <p>Abre-o: fica na bandeja e liga o telemóvel sozinho.</p>
        {erro && <p className="err" role="alert">{erro}</p>}
        <div className="acts"><button type="button" className="btn pri" onClick={abrir}><Power size={14} /> Abrir NectarLink</button><button type="button" className="btn" onClick={ver}><RefreshCw size={14} /> Verificar</button></div>
      </div></div>
    )

  return (
    <div className="pad" style={{ display: 'grid', gap: 16, maxWidth: 820 }}>
      <div className="row" style={{ alignItems: 'center', gap: 8 }}>
        <h2 style={{ margin: 0, flex: 1 }}>Telemóvel</h2>
        <button type="button" className="btn" onClick={abrir}><QrCode size={14} /> Emparelhar telemóvel</button>
        <button type="button" className="btn" onClick={ver}><RefreshCw size={14} /> Atualizar</button>
      </div>
      {aviso && <p className="ok" role="status">{aviso}</p>}
      {erro && <p className="err" role="alert">{erro}</p>}
      {estado.dispositivos.length === 0 ? (
        <div className="empty">
          <h3>{estado.prontos ? 'Nenhum telemóvel emparelhado' : 'A carregar…'}</h3>
          <p>Carrega em "Emparelhar telemóvel": o NectarLink mostra um QR. Lê-o com a app no telemóvel (Android: NectarLink; iPhone: Elite Link, em construção).</p>
        </div>
      ) : (
        estado.dispositivos.map((d) => (
          <Aparelho key={d.id} d={d} onFeito={(s) => { setErro(null); setAviso(s); ver() }} onErro={(s) => { setAviso(null); setErro(s) }} />
        ))
      )}
    </div>
  )
}
