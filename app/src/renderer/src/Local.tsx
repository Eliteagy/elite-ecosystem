import { useCallback, useEffect, useState } from 'react'
import { ExternalLink, Power, RefreshCw } from 'lucide-react'

/** Elite Ecosystem — CRM e Agent Floor dentro da app (iframe). Só existem no PC da Elite; o main verifica se estão ligados. */

type Estado = 'a-ver' | 'ligado' | 'desligado'
const msg = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

function useServico(nome: 'crm' | 'agentFloor', repetirMs: number): [Estado, () => void] {
  const [estado, setEstado] = useState<Estado>('a-ver')
  const verificar = useCallback(() => {
    window.api.elite.servicoLocal(nome).then((ok) => setEstado(ok ? 'ligado' : 'desligado')).catch(() => setEstado('desligado'))
  }, [nome])
  useEffect(verificar, [verificar])
  useEffect(() => {
    if (!repetirMs || estado !== 'desligado') return
    const id = setInterval(verificar, repetirMs)
    return () => clearInterval(id)
  }, [repetirMs, estado, verificar])
  return [estado, verificar]
}

export function Crm() {
  const [aLigar, setALigar] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [estado, verificar] = useServico('crm', aLigar ? 3000 : 0)

  const abrir = async (): Promise<void> => {
    setErro(null)
    try {
      await window.api.elite.abrirCrm()
      setALigar(true)
    } catch (x) {
      setErro(msg(x))
    }
  }

  return (
    <div className="local">
      <div className="local-barra">
        <span className="mut">Leads, pipeline e documentos da Elite Agency.</span>
        <span className="sp" />
        {erro && <span className="err">{erro}</span>}
        <button type="button" className="btn sm" onClick={() => void abrir()}><ExternalLink size={13} /> Abrir à parte</button>
      </div>
      {estado === 'ligado' && <iframe className="local-frame" src="http://localhost:4311/agencia/login" title="CRM" allow="clipboard-write" />}
      {estado === 'a-ver' && <p className="mut pad"><span className="spin" /> A procurar a CRM…</p>}
      {estado === 'desligado' && (
        <div className="pad">
          <div className="empty">
            <h3>{aLigar ? 'A ligar a CRM…' : 'CRM desligada'}</h3>
            <p>{aLigar ? 'A app da CRM está a arrancar (pode reconstruir primeiro, 1-2 min). Aparece aqui sozinha quando estiver pronta.' : 'A CRM corre na app própria (porta 4311). Liga-a e ela aparece aqui dentro.'}</p>
            <div className="acts">
              {!aLigar && <button type="button" className="btn pri" onClick={() => void abrir()}><Power size={14} /> Ligar CRM</button>}
              <button type="button" className="btn" onClick={verificar}><RefreshCw size={14} /> Verificar</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function AgentFloor() {
  const [estado, verificar] = useServico('agentFloor', 0)
  return (
    <div className="local">
      <div className="local-barra">
        <span className="mut">O escritório dos agentes da Elite. Tecla C abre o painel Comando.</span>
      </div>
      {estado === 'ligado' && <iframe className="local-frame" src="http://127.0.0.1:4317/" title="Agent Floor" allow="fullscreen; clipboard-write" />}
      {estado === 'a-ver' && <p className="mut pad"><span className="spin" /> A procurar o Agent Floor…</p>}
      {estado === 'desligado' && (
        <div className="pad">
          <div className="empty">
            <h3>Agent Floor desligado</h3>
            <p>O Agent Floor corre neste PC (porta 4317) e abre sozinho com o Claude Code. Abre-o e carrega em Verificar.</p>
            <button type="button" className="btn" onClick={verificar}><RefreshCw size={14} /> Verificar</button>
          </div>
        </div>
      )}
    </div>
  )
}
