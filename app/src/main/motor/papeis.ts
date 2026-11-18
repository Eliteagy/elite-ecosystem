import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface Papel {
  nome: string
  systemPrompt: string
  esquema: object
}

export function carregarPapel(cerebro: string, nome: string): Papel {
  return {
    nome,
    systemPrompt: readFileSync(join(cerebro, 'papeis', `${nome}.md`), 'utf8'),
    esquema: JSON.parse(readFileSync(join(cerebro, 'esquemas', `${nome}.json`), 'utf8')) as object,
  }
}

export const PROMPT_SONDA =
  'Escreve UM gancho curto (máx. 12 palavras) para um anúncio de um construtor de piscinas no Algarve. Responde só com o JSON pedido: ok=true, gancho=o gancho, lingua="pt-PT".'
