import { useCallback, useEffect, useState } from 'react'
import { Power, RefreshCw } from 'lucide-react'
import { VerificarEmails } from './VerificarEmails'

/**
 * Elite Ecosystem, área "IA" (10/12/2026). As ferramentas do Agent Floor dentro da app:
 * Comando, 4 IAs, Guia e Fluxo IA são páginas do Agent Floor só com o painel (sem 3D, tema preto);
 * WhatsApp Pro (WA-AKG) e Automações (n8n) abrem num <webview> com sessão própria.
 */

export type PainelIA = 'comando' | 'tres' | 'guia' | 'fluxo'
type Estado = 'a-ver' | 'ligado' | 'desligado'
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

/** O servidor do Agent Floor (4317): verifica e, se pedirem, liga-o na bandeja e espera por ele. */
function useAgentFloor(): { estado: Estado; aLigar: boolean; erro: string | null; ligar: () => void; verificar: () => void } {
  const [estado, setEstado] = useState<Estado>('a-ver')
  const [aLigar, setALigar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const verificar = useCallback(() => {
    window.api.elite.servicoLocal('agentFloor').then((ok) => setEstado(ok ? 'ligado' : 'desligado')).catch(() => setEstado('desligado'))
  }, [])
  useEffect(verificar, [verificar])
  useEffect(() => {
    if (!aLigar) return
    if (estado === 'ligado') return setALigar(false)
    const id = setInterval(verificar, 1500)
    const fim = setTimeout(() => {
      setALigar(false)
      setErro('O Agent Floor não respondeu. Tenta outra vez.')
    }, 45_000)
    return () => {
      clearInterval(id)
      clearTimeout(fim)
    }
  }, [aLigar, estado, verificar])
  const ligar = (): void => {
    setErro(null)
    window.api.elite.ligarAgentFloor().then(() => setALigar(true)).catch((x) => setErro(msg(x)))
  }
  return { estado, aLigar, erro, ligar, verificar }
}

function Desligado({ titulo, texto, aLigar, erro, onLigar, onVerificar }: { titulo: string; texto: string; aLigar: boolean; erro: string | null; onLigar: () => void; onVerificar: () => void }) {
  return (
    <div className="pad">
      <div className="empty">
        <h3>{aLigar ? 'A ligar…' : titulo}</h3>
        <p>{aLigar ? 'Demora uns segundos. Aparece aqui sozinho.' : texto}</p>
        {erro && <p className="err" role="alert">{erro}</p>}
        <div className="acts">
          {!aLigar && <button type="button" className="btn pri" onClick={onLigar}><Power size={14} /> Ligar</button>}
          <button type="button" className="btn" onClick={onVerificar}><RefreshCw size={14} /> Verificar</button>
        </div>
      </div>
    </div>
  )
}

const TEXTO_AF = 'As ferramentas de IA correm no servidor do Agent Floor, neste PC. Liga-o: fica na bandeja, sem janela.'

/** Mostra os filhos só com o servidor do Agent Floor ligado (Comando, 4 IAs e Guia em React). */
export function ComAgentFloor({ children }: { children: React.ReactNode }) {
  const af = useAgentFloor()
  if (af.estado === 'a-ver') return <p className="mut pad"><span className="spin" /> A procurar o Agent Floor…</p>
  if (af.estado === 'desligado') return <Desligado titulo="Agent Floor desligado" texto={TEXTO_AF} aLigar={af.aLigar} erro={af.erro} onLigar={af.ligar} onVerificar={af.verificar} />
  return <>{children}</>
}

/** Fluxo IA: o painel do Agent Floor sozinho (vista em nós), a ocupar o ecrã. */
export function PainelAgentFloor({ painel }: { painel: PainelIA }) {
  const af = useAgentFloor()
  if (af.estado === 'a-ver') return <p className="mut pad"><span className="spin" /> A procurar o Agent Floor…</p>
  if (af.estado === 'desligado') return <Desligado titulo="Agent Floor desligado" texto={TEXTO_AF} aLigar={af.aLigar} erro={af.erro} onLigar={af.ligar} onVerificar={af.verificar} />
  return (
    <div className="local ia">
      <iframe key={painel} className="local-frame" src={`http://127.0.0.1:4317/?panel=${painel}&embed=eco&app=1`} title={painel} allow="clipboard-write; microphone" />
    </div>
  )
}

/** WhatsApp Pro (WA-AKG) e Automações (n8n): arrancam pelo Agent Floor e abrem aqui, cada um com a sua sessão. */
export function FerramentaIA({ ferramenta }: { ferramenta: 'whatsapp' | 'automacoes' }) {
  const af = useAgentFloor()
  const [url, setUrl] = useState<string | null>(null)
  const [aArrancar, setAArrancar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const nome = ferramenta === 'whatsapp' ? 'WhatsApp Pro' : 'Automações'

  const arrancar = useCallback(() => {
    setErro(null)
    setAArrancar(true)
    window.api.elite
      .ligarFerramentaIA(ferramenta)
      .then(setUrl)
      .catch((x) => setErro(msg(x)))
      .finally(() => setAArrancar(false))
  }, [ferramenta])
  useEffect(() => {
    setUrl(null)
    if (af.estado === 'ligado') arrancar()
  }, [af.estado, arrancar])

  if (af.estado === 'a-ver') return <p className="mut pad"><span className="spin" /> A procurar o Agent Floor…</p>
  if (af.estado === 'desligado') return <Desligado titulo="Agent Floor desligado" texto={TEXTO_AF} aLigar={af.aLigar} erro={af.erro} onLigar={af.ligar} onVerificar={af.verificar} />
  if (!url)
    return aArrancar ? (
      <p className="mut pad"><span className="spin" /> A arrancar {ferramenta === 'whatsapp' ? 'o WhatsApp Pro' : 'as Automações (n8n)'}… (o Docker pode demorar)</p>
    ) : (
      <Desligado titulo={`${nome} desligado`} texto={erro ?? 'Não arrancou.'} aLigar={false} erro={null} onLigar={arrancar} onVerificar={arrancar} />
    )
  return (
    <div className="local ia">
      <webview
        key={ferramenta}
        src={url}
        partition={ferramenta === 'whatsapp' ? 'persist:waakg' : 'persist:n8n'}
        webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes"
        className="local-frame"
      />
    </div>
  )
}

/** Agência > Inbox: Libredesk (WhatsApp, email e chat do site numa caixa partilhada). Não depende do Agent Floor: arranca pelo Docker. */
export function Inbox() {
  const [url, setUrl] = useState<string | null>(null)
  const [aArrancar, setAArrancar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const arrancar = useCallback(() => {
    setErro(null)
    setAArrancar(true)
    window.api.elite
      .ligarFerramentaIA('inbox')
      .then(setUrl)
      .catch((x) => setErro(msg(x)))
      .finally(() => setAArrancar(false))
  }, [])
  useEffect(arrancar, [arrancar])
  if (!url)
    return aArrancar ? (
      <p className="mut pad"><span className="spin" /> A arrancar a Inbox… (o Docker pode demorar)</p>
    ) : (
      <Desligado titulo="Inbox desligada" texto={erro ?? 'Não arrancou.'} aLigar={false} erro={null} onLigar={arrancar} onVerificar={arrancar} />
    )
  return (
    <div className="local ia">
      <webview src={url} partition="persist:libredesk" webpreferences="contextIsolation=yes,nodeIntegration=no,sandbox=yes" className="local-frame" />
    </div>
  )
}

/** Agência > Inbox: as conversas (Libredesk) e o "Verificar emails" no mesmo sítio. A webview fica montada ao trocar. */
export function InboxAgencia() {
  const [vista, setVista] = useState<'conversas' | 'verificar'>('conversas')
  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div className="pad" style={{ paddingBottom: 8 }}>
        <div className="seg" role="radiogroup" aria-label="Inbox">
          <button type="button" role="radio" aria-checked={vista === 'conversas'} className={vista === 'conversas' ? 'on' : ''} onClick={() => setVista('conversas')}>Conversas (WhatsApp e email)</button>
          <button type="button" role="radio" aria-checked={vista === 'verificar'} className={vista === 'verificar' ? 'on' : ''} onClick={() => setVista('verificar')}>Verificar emails</button>
        </div>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: vista === 'conversas' ? 'block' : 'none' }}><Inbox /></div>
      {vista === 'verificar' && <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}><VerificarEmails /></div>}
    </div>
  )
}
