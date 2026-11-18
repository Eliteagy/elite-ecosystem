import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ErroMotor, NovoRegistoMotor, PedidoMotor, ResultadoMotor, Tokens } from '../../shared/tipos'
import { argsClaude, lerClaude, tokensVazios } from './claude'
import { argsCodex, classificarErroTexto, esquemaParaCodex, extrairJson, invocar, tokensCodex } from './codex'
import { alarmeCusto } from './custo'
import type { Resolver } from './resolver'
import type { Spawner } from './spawner'
import { comTimeout, TIMEOUT_DEFEITO_MS } from './timeout'
import { validar } from './validar'

export const MAX_NOVAS_TENTATIVAS = 2

export interface DepsMotor {
  spawner: Spawner
  resolver: Resolver
  cerebro: string
  registar: (r: NovoRegistoMotor) => void
}

interface Chamada {
  saida?: unknown
  erro?: ErroMotor
  custoUsd: number | null
  tokens: Tokens
  bruto: string
}

async function chamarClaude(p: PedidoMotor, prompt: string, d: DepsMotor, ms: number): Promise<Chamada> {
  const bin = d.resolver.claude()
  if (!bin) return semBinario('claude')
  const ac = new AbortController()
  const r = await comTimeout(d.spawner(bin, argsClaude(p), { cwd: d.cerebro, input: prompt, signal: ac.signal }), ms, () => ac.abort())
  if (r.timedOut) return falha('timeout', `Claude did not answer within ${Math.round(ms / 1000)} s and was stopped.`)
  const s = r.valor
  if (s.erroSpawn) return s.erroSpawn === 'ENOENT' ? semBinario('claude') : falha('falha_processo', `Could not start Claude: ${s.erroSpawn}`)
  const l = lerClaude(s.stdout)
  if (l.erro && l.erro.tipo === 'sem_saida' && s.code !== 0 && s.code !== null) {
    const e = classificarErroTexto(s.stderr) ?? { tipo: 'falha_processo' as const, mensagem: `Claude exited with code ${s.code}: ${s.stderr.slice(-200)}` }
    return { erro: e, custoUsd: l.custoUsd, tokens: l.tokens, bruto: s.stdout || s.stderr }
  }
  return { ...l, bruto: s.stdout }
}

async function chamarCodex(p: PedidoMotor, prompt: string, d: DepsMotor, ms: number): Promise<Chamada> {
  const inv = d.resolver.codex()
  if (!inv) return semBinario('codex')
  const tmp = mkdtempSync(join(tmpdir(), 'adscale-codex-'))
  try {
    const sf = join(tmp, 'schema.json')
    const lf = join(tmp, 'last.txt')
    writeFileSync(sf, JSON.stringify(esquemaParaCodex(p.esquema)))
    const c = invocar(inv, argsCodex(sf, lf, p.modelo))
    const ac = new AbortController()
    const r = await comTimeout(d.spawner(c.bin, c.args, { cwd: d.cerebro, input: `${p.systemPrompt}\n\n${prompt}`, signal: ac.signal, env: c.env }), ms, () => ac.abort())
    if (r.timedOut) return falha('timeout', `Codex did not answer within ${Math.round(ms / 1000)} s and was stopped.`)
    const s = r.valor
    if (s.erroSpawn) return s.erroSpawn === 'ENOENT' ? semBinario('codex') : falha('falha_processo', `Could not start Codex: ${s.erroSpawn}`)
    const log = `${s.stdout}\n${s.stderr}`
    const tokens = tokensCodex(log)
    let ultimo = ''
    try {
      ultimo = readFileSync(lf, 'utf8')
    } catch {
      /* sem ficheiro de saida */
    }
    if (!ultimo.trim()) {
      const e = classificarErroTexto(log) ?? { tipo: 'sem_saida' as const, mensagem: `Codex wrote no answer (exit ${s.code}): ${s.stderr.slice(-200)}` }
      return { erro: e, custoUsd: null, tokens, bruto: log.slice(-2000) }
    }
    try {
      return { saida: extrairJson(ultimo), custoUsd: null, tokens, bruto: ultimo }
    } catch {
      return { saida: ultimo, custoUsd: null, tokens, bruto: ultimo }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

const falha = (tipo: ErroMotor['tipo'], mensagem: string): Chamada => ({ erro: { tipo, mensagem }, custoUsd: null, tokens: tokensVazios(), bruto: '' })
const semBinario = (m: 'claude' | 'codex'): Chamada =>
  falha('binario_nao_encontrado', m === 'claude' ? 'Claude Code was not found. Install it or set CLAUDE_BIN to the full path of claude.exe.' : 'Codex was not found. Install it (npm i -g @openai/codex) and sign in.')

/** correr(): chama o motor, valida com Ajv, ate 2 novas tentativas com o erro de validacao anexado. Cada chamada fica registada. */
export async function correr(p: PedidoMotor, d: DepsMotor): Promise<ResultadoMotor> {
  const ms = p.timeoutMs ?? TIMEOUT_DEFEITO_MS
  let prompt = p.prompt
  let custoTotal: number | null = null
  let msTotal = 0
  const tokens = tokensVazios()
  let ultimo: Chamada = falha('sem_saida', 'no call made')
  let erroFinal: ErroMotor | null = null
  let tentativas = 0

  for (let i = 0; i <= MAX_NOVAS_TENTATIVAS; i++) {
    tentativas++
    const t0 = Date.now()
    ultimo = p.motor === 'claude' ? await chamarClaude(p, prompt, d, ms) : await chamarCodex(p, prompt, d, ms)
    const dur = Date.now() - t0
    msTotal += dur
    if (ultimo.custoUsd !== null) custoTotal = (custoTotal ?? 0) + ultimo.custoUsd
    tokens.entrada += ultimo.tokens.entrada
    tokens.cacheCriacao += ultimo.tokens.cacheCriacao
    tokens.cacheLeitura += ultimo.tokens.cacheLeitura
    tokens.saida += ultimo.tokens.saida
    tokens.total += ultimo.tokens.total

    let erro: ErroMotor | null = ultimo.erro ?? null
    if (!erro) {
      const v = validar(p.esquema, ultimo.saida)
      if (!v.ok) {
        erro = { tipo: 'json_invalido', mensagem: `Engine answer failed schema validation: ${v.erro}` }
        prompt = `${p.prompt}\n\n[Your previous answer was rejected: ${v.erro}. Answer again with JSON that satisfies the schema exactly.]`
      }
    }
    d.registar({
      motor: p.motor,
      papel: p.papel,
      ms: dur,
      tokensIn: ultimo.tokens.entrada,
      tokensCacheCreate: ultimo.tokens.cacheCriacao,
      tokensCacheRead: ultimo.tokens.cacheLeitura,
      tokensOut: ultimo.tokens.saida,
      tokensTotal: ultimo.tokens.total,
      custoUsd: ultimo.custoUsd,
      ok: erro === null,
      erro: erro ? erro.mensagem : null,
      alarmeCusto: alarmeCusto(ultimo.custoUsd),
    })
    if (!erro) {
      return { ok: true, saida: ultimo.saida, erro: null, ms: msTotal, custoUsd: custoTotal, tokens, bruto: ultimo.bruto, alarmeCusto: alarmeCusto(custoTotal), tentativas }
    }
    erroFinal = erro
    if (erro.tipo !== 'json_invalido') break
  }
  return { ok: false, saida: null, erro: erroFinal, ms: msTotal, custoUsd: custoTotal, tokens, bruto: ultimo.bruto, alarmeCusto: alarmeCusto(custoTotal), tentativas }
}
