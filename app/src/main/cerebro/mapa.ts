import { readFileSync, statSync } from 'node:fs'
import type { Instinto, MapaCerebro, NeuronioMapa } from '../../shared/cerebro'

/**
 * Mapa do cérebro 3D. A Elite já faz o inventário de tudo o que o PC sabe fazer (skills, agentes, MCP,
 * regras, lições, projetos) em memoria/cerebro.json; a Ecosystem lê esse ficheiro em vez de o refazer,
 * e junta os instintos do Cérebro como neurónios do lobo "mente". O ficheiro vem de fora: tudo é validado
 * e cortado (tamanho, número de itens, texto).
 */

const MAX_BYTES = 16 * 1024 * 1024
const MAX_ITENS = 6000
const LOBOS = ['negocio', 'mente', 'codigo', 'video', 'design', 'ferramentas', 'projetos', 'licoes', 'outros'] as const
const NOMES_LOBOS: Record<string, string> = {
  video: 'Vídeo e som',
  design: 'Design e imagem',
  negocio: 'Negócio e vendas',
  codigo: 'Código e sistemas',
  mente: 'Memória e organização',
  ferramentas: 'Ferramentas (MCP)',
  licoes: 'Lições aprendidas',
  projetos: 'Projetos',
  outros: 'Outros',
}
const TIPOS = new Set(['skill', 'agente', 'mcp', 'regra', 'licao', 'projeto', 'instinto'])

const corta = (v: unknown, n: number): string => (typeof v === 'string' ? v.slice(0, n) : '')

export function validarNeuronio(x: unknown): NeuronioMapa | null {
  if (typeof x !== 'object' || x === null) return null
  const o = x as Record<string, unknown>
  const t = corta(o['t'], 20)
  const n = corta(o['n'], 140).trim()
  if (!TIPOS.has(t) || !n) return null
  const l = (LOBOS as readonly string[]).includes(o['l'] as string) ? (o['l'] as string) : 'outros'
  const p = corta(o['p'], 300)
  return { t, n, d: corta(o['d'], 400), l, f: corta(o['f'], 60), ...(p ? { p } : {}) }
}

export function lerMapa(ficheiro: string | null, instintos: Instinto[]): MapaCerebro {
  let itens: NeuronioMapa[] = []
  let gerado = '—'
  if (ficheiro) {
    try {
      if (statSync(ficheiro).size <= MAX_BYTES) {
        const d = JSON.parse(readFileSync(ficheiro, 'utf8')) as Record<string, unknown>
        if (Array.isArray(d['itens'])) {
          for (const x of d['itens']) {
            const v = validarNeuronio(x)
            if (v) itens.push(v)
            if (itens.length >= MAX_ITENS) break
          }
        }
        gerado = corta(d['gerado'], 40) || '—'
      }
    } catch {
      // sem o ficheiro da Elite o cérebro mostra só os instintos
    }
  }
  itens = [
    ...itens,
    ...instintos.slice(0, 200).map((i) => ({ t: 'instinto', n: i.texto.slice(0, 140), d: `Confiança ${Math.round(i.confianca * 100)} %, aprendido a ${new Date(i.criadoEm).toLocaleDateString('pt-PT')}.`, l: 'mente', f: 'Cérebro' })),
  ]
  const totais: Record<string, number> = {}
  for (const it of itens) totais[it.t] = (totais[it.t] ?? 0) + 1
  return { gerado, lobos: NOMES_LOBOS, totais, itens }
}
