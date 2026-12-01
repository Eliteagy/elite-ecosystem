import { useEffect, useState } from 'react'
import { lerClientes, type Cliente } from './Viral'

/** Partes comuns aos ecrãs novos da área Conteúdo (Hooks, Estratégias, Carrosséis, Pesquisa, Engenharia reversa). */

export const msgErro = (x: unknown): string => (x instanceof Error ? x.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(x))

const LS_CLIENTE = 'elite-conteudo-cliente'

/** O cliente escolhido é o mesmo em todos os ecrãs de Conteúdo (os clientes editam-se em Guiões virais). */
export function useCliente(): [Cliente, Cliente[], (id: string) => void] {
  const [clientes] = useState<Cliente[]>(lerClientes)
  const [id, setId] = useState<string>(() => {
    try {
      return localStorage.getItem(LS_CLIENTE) ?? clientes[0]?.id ?? 'elite'
    } catch {
      return clientes[0]?.id ?? 'elite'
    }
  })
  const escolher = (v: string): void => {
    setId(v)
    try {
      localStorage.setItem(LS_CLIENTE, v)
    } catch {
      // sem localStorage: fica só nesta sessão
    }
  }
  return [clientes.find((c) => c.id === id) ?? clientes[0]!, clientes, escolher]
}

export function SeletorCliente({ cliente, clientes, onEscolher }: { cliente: Cliente; clientes: Cliente[]; onEscolher: (id: string) => void }) {
  return (
    <label className="fld cnt-cliente">
      <span className="lbl">Para quem</span>
      <select className="inp" value={cliente.id} onChange={(e) => onEscolher(e.target.value)}>
        {clientes.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
      </select>
    </label>
  )
}

/** Aviso quando falta a chave do Gemini (os geradores precisam dela). */
export function AvisoChave({ onLigacoes }: { onLigacoes: () => void }) {
  const [falta, setFalta] = useState(false)
  useEffect(() => {
    window.api.elite.chaves().then((c) => setFalta(!c.gemini)).catch(() => {})
  }, [])
  if (!falta) return null
  return (
    <div className="empty" style={{ marginBottom: 16 }}>
      <h3>Falta a chave do Gemini</h3>
      <p>Põe a tua chave em Ligações. Fica cifrada neste PC e nunca sai da app.</p>
      <button type="button" className="btn pri" onClick={onLigacoes}>Abrir Ligações</button>
    </div>
  )
}

export async function copiar(t: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(t)
    return true
  } catch {
    return false
  }
}
