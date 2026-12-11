import type { AvisoFiltro, CandidatoGancho, ErroMotor, NomeMotor, PedidoGanchos, RelatorioMotorGanchos, ResultadoGanchos } from '../shared/tipos'
import type { Filtro } from './filtro'
import { correr, type DepsMotor } from './motor/motor'
import { carregarPapel } from './motor/papeis'
import { padroesAprendidos } from './estudo/servico'
import type { Handler, Operario } from './operario/operario'

export const PALAVRAS_MAX = 22
export const TIPO_TAREFA_GANCHOS = 'gerar_ganchos'
export const N_MAX = 10

export const contarPalavras = (t: string): number => t.trim().split(/\s+/).filter(Boolean).length
/** Chave de duplicado: sem acentos, minusculas, sem pontuacao. */
export const chaveTexto = (t: string): string =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** O que viaja na fila para UM motor. marcaId e a chave de marcas.json (ou undefined). */
export interface PayloadGanchos {
  motor: NomeMotor
  titulo: string
  corpo: string
  existentes: string[]
  angulo?: string
  n: number
  marcaId?: string
  /** Bloco "Ficha do negocio" (fichaParaTexto); vazio/omisso = sem bloco. */
  ficha?: string
}

export interface ResultadoMotorGanchos {
  ok: boolean
  motor: NomeMotor
  erro: ErroMotor | null
  ms: number
  custoUsd: number | null
  tokens: number
  alarmeCusto: boolean
  recebidos: number
  duplicados: number
  aprovados: CandidatoGancho[]
  bloqueados: CandidatoGancho[]
}

export function montarPrompt(p: Pick<PayloadGanchos, 'titulo' | 'corpo' | 'existentes' | 'angulo' | 'n' | 'ficha'>): string {
  const existentes = p.existentes.filter((t) => t.trim()).map((t) => `- ${t.trim()}`)
  return [
    ...(p.ficha?.trim() ? [p.ficha.trim(), ''] : []),
    `Guião: ${p.titulo}`,
    '',
    'Corpo do guião (B1), o que o fundador diz a seguir ao gancho:',
    p.corpo.trim() || '(ainda sem corpo)',
    '',
    'Ganchos que já existem (não repetir nem parafrasear):',
    existentes.length ? existentes.join('\n') : '(nenhum)',
    '',
    `Ângulo pedido: ${p.angulo?.trim() || 'livre, cada gancho com um ângulo diferente'}`,
    `Quantidade: ${p.n} ganchos.`,
  ].join('\n')
}

const avisoPalavras = (palavras: number): AvisoFiltro[] =>
  palavras > PALAVRAS_MAX ? [{ id: 'palavras-max', categoria: 'estrutura', porque: `More than ${PALAVRAS_MAX} words.` }] : []

/** Um motor: chama, valida (correr), tira duplicados e passa cada gancho pelo filtro PT-PT. Cada chamada fica em registo_motor com papel "ganchos". */
export async function gerarParaMotor(deps: DepsMotor, filtro: Filtro, p: PayloadGanchos): Promise<ResultadoMotorGanchos> {
  const n = Math.min(N_MAX, Math.max(1, Math.round(p.n) || 1))
  const papel = carregarPapel(deps.cerebro, 'ganchos')
  const r = await correr({ motor: p.motor, papel: 'ganchos', prompt: [padroesAprendidos('criativos'), montarPrompt({ ...p, n })].filter(Boolean).join('\n\n'), esquema: papel.esquema, systemPrompt: papel.systemPrompt }, deps)
  const base = { ok: r.ok, motor: p.motor, erro: r.erro, ms: r.ms, custoUsd: r.custoUsd, tokens: r.tokens.total, alarmeCusto: r.alarmeCusto }
  if (!r.ok) return { ...base, recebidos: 0, duplicados: 0, aprovados: [], bloqueados: [] }

  const crus = (r.saida as { ganchos: Array<{ texto: string; angulo: string }> }).ganchos
  const vistos = new Set(p.existentes.map(chaveTexto))
  const aprovados: CandidatoGancho[] = []
  const bloqueados: CandidatoGancho[] = []
  let duplicados = 0
  for (const c of crus) {
    const texto = c.texto.trim()
    if (!texto) continue
    const k = chaveTexto(texto)
    if (vistos.has(k)) {
      duplicados++
      continue
    }
    vistos.add(k)
    const f = filtro.verificar(texto, p.marcaId)
    const palavras = contarPalavras(texto)
    const cand: CandidatoGancho = {
      motor: p.motor,
      texto,
      angulo: c.angulo.trim(),
      palavras,
      avisos: [...f.avisos, ...avisoPalavras(palavras)],
      bloqueios: [...f.bloqueios, ...(f.exclamacoes > 1 ? [{ id: 'exclamacoes-max', categoria: 'estrutura', porque: `More than 1 exclamation mark (${f.exclamacoes}).` }] : [])],
    }
    ;(f.bloqueado ? bloqueados : aprovados).push(cand)
  }
  return { ...base, recebidos: crus.length, duplicados, aprovados, bloqueados }
}

const relatorio = (r: ResultadoMotorGanchos): RelatorioMotorGanchos => ({
  motor: r.motor, ok: r.ok, erro: r.erro, ms: r.ms, custoUsd: r.custoUsd, tokens: r.tokens, alarmeCusto: r.alarmeCusto,
  recebidos: r.recebidos, duplicados: r.duplicados, aprovados: r.aprovados.length, bloqueados: r.bloqueados.length,
})

/** Junta os motores pela ordem recebida; um gancho igual (sem acentos/pontuacao) ao de um motor anterior conta como duplicado. */
export function fundir(resultados: ResultadoMotorGanchos[], existentes: string[]): ResultadoGanchos {
  const vistos = new Set(existentes.map(chaveTexto))
  const aprovados: CandidatoGancho[] = []
  const bloqueados: CandidatoGancho[] = []
  const motores: RelatorioMotorGanchos[] = []
  for (const r of resultados) {
    const ap: CandidatoGancho[] = []
    const bl: CandidatoGancho[] = []
    let dup = r.duplicados
    for (const [lista, destino] of [[r.aprovados, ap], [r.bloqueados, bl]] as const)
      for (const c of lista) {
        const k = chaveTexto(c.texto)
        if (vistos.has(k)) dup++
        else {
          vistos.add(k)
          destino.push(c)
        }
      }
    aprovados.push(...ap)
    bloqueados.push(...bl)
    motores.push({ ...relatorio({ ...r, aprovados: ap, bloqueados: bl }), duplicados: dup })
  }
  const custos = motores.map((m) => m.custoUsd).filter((c): c is number => c !== null)
  return { aprovados, bloqueados, motores, custoUsd: custos.length ? custos.reduce((a, b) => a + b, 0) : null, alarmeCusto: motores.some((m) => m.alarmeCusto) }
}

export const criarHandlerGanchos =
  (deps: DepsMotor, filtro: () => Filtro): Handler =>
  (payload) =>
    gerarParaMotor(deps, filtro(), payload as PayloadGanchos)

/** Cada motor e uma tarefa na fila existente (concorrencia 2), por isso "Both" corre os dois em paralelo. */
export async function gerarViaFila(operario: Operario, pedido: Omit<PayloadGanchos, 'motor'> & { motores: NomeMotor[] }): Promise<ResultadoGanchos> {
  const { motores, ...resto } = pedido
  const unicos = [...new Set(motores)]
  const tarefas = await Promise.all(unicos.map((motor) => operario.submeter(TIPO_TAREFA_GANCHOS, { ...resto, motor } satisfies PayloadGanchos)))
  const resultados = tarefas.map((t, i): ResultadoMotorGanchos => {
    if (t.resultado) return JSON.parse(t.resultado) as ResultadoMotorGanchos
    return {
      ok: false, motor: unicos[i]!, erro: { tipo: 'falha_processo', mensagem: t.erro ?? 'The task failed before the engine answered.' },
      ms: 0, custoUsd: null, tokens: 0, alarmeCusto: false, recebidos: 0, duplicados: 0, aprovados: [], bloqueados: [],
    }
  })
  return fundir(resultados, resto.existentes)
}

export type { PedidoGanchos }
