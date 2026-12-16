import { spawn } from 'node:child_process'
import type { ModeloCerebro } from '../../shared/cerebro'
import { classificarErroTexto } from '../motor/claude'
import { nomesMcp, OBSCURA_LEITURA } from '../agente/ferramentas'

/**
 * Motor do Cérebro: `claude -p` com a subscrição Max. Carrega as skills do utilizador
 * (--setting-sources user) mas sem hooks (disableAllHooks), e só o MCP da Ecosystem (--strict-mcp-config):
 * os 14 conectores claude.ai custavam ~200 mil tokens por chamada (medido a 16/11).
 * Só leitura: sem Bash, Edit nem Write, e no MCP nada que envie mensagens a clientes.
 */

export const NATIVAS = ['Read', 'Glob', 'Grep', 'WebSearch', 'WebFetch', 'Skill'] as const
export const MCP_PERMITIDAS = ['crm_leads', 'crm_clientes', 'inbox_conversas', 'inbox_mensagens', 'downloads_recentes', 'descarregar_video'].map((n) => `mcp__elite-ecosystem__${n}`)
export const MAX_PERGUNTA = 4000
export const MAX_MEMORIAS_POR_RESPOSTA = 5

export interface PedidoCerebro {
  ficheiroMcp: string
  sistema: string
  modelo: ModeloCerebro
  sessao: string | null
  pastasLeitura: string[]
  /** Obscura instalado: o Cérebro lê páginas com ele (só ferramentas de leitura). */
  obscura?: boolean
}

export function argsCerebro(p: PedidoCerebro): string[] {
  const a = [
    '-p',
    '--output-format', 'json',
    '--strict-mcp-config',
    '--mcp-config', p.ficheiroMcp,
    '--setting-sources', 'user',
    '--settings', JSON.stringify({ disableAllHooks: true }),
    '--tools', NATIVAS.join(','),
    '--allowedTools', [...NATIVAS, ...MCP_PERMITIDAS, ...(p.obscura ? nomesMcp('obscura', OBSCURA_LEITURA) : [])].join(','),
    '--max-turns', '15',
    '--model', p.modelo,
    '--append-system-prompt', p.sistema,
  ]
  for (const d of p.pastasLeitura) a.push('--add-dir', d)
  if (p.sessao) a.push('--resume', p.sessao)
  return a
}

export interface RespostaMotor {
  texto: string
  sessao: string | null
  turnos: number
  erro?: string
}

/** Lê o JSON final do `claude -p`. Sem `result` é erro; nunca inventa texto. */
export function lerResposta(stdout: string, stderr = ''): RespostaMotor {
  let j: Record<string, unknown>
  try {
    const p: unknown = JSON.parse(stdout.trim().split('\n').filter(Boolean).pop() ?? '')
    if (typeof p !== 'object' || p === null || Array.isArray(p)) throw new Error('não é objeto')
    j = p as Record<string, unknown>
  } catch {
    const e = classificarErroTexto(`${stdout}\n${stderr}`)
    return { texto: '', sessao: null, turnos: 0, erro: e?.mensagem ?? `O Claude não respondeu com JSON: ${(stderr || stdout).slice(-200)}` }
  }
  const sessao = typeof j.session_id === 'string' ? j.session_id : null
  const turnos = typeof j.num_turns === 'number' ? j.num_turns : 0
  const texto = typeof j.result === 'string' ? j.result.trim() : ''
  if (j.is_error === true || !texto) {
    const e = classificarErroTexto(texto || stderr)
    const sub = typeof j.subtype === 'string' ? j.subtype : ''
    return { texto: '', sessao, turnos, erro: e?.mensagem ?? (sub === 'error_max_turns' ? 'O pedido precisou de passos a mais. Divide-o em partes.' : `O Claude devolveu um erro: ${(texto || sub || stderr).slice(0, 200)}`) }
  }
  return { texto, sessao, turnos }
}

/** Tira as linhas "MEMÓRIA: …" da resposta: vão para a memória, não para o Gui. */
export function separarMemorias(texto: string): { resposta: string; memorias: string[] } {
  const memorias: string[] = []
  const linhas = texto.split(/\r?\n/).filter((l) => {
    const m = /^\s*(?:[-*]\s*)?\**mem[óo]ria(?:\s*:\s*\**|\**\s*:)\s*(.+)$/i.exec(l)
    if (m?.[1]) {
      if (memorias.length < MAX_MEMORIAS_POR_RESPOSTA) memorias.push(m[1].trim())
      return false
    }
    return true
  })
  return { resposta: linhas.join('\n').trim(), memorias }
}

export function sistemaCerebro(memoria: string, agora: Date, origem: 'app' | 'whatsapp', obscura = false): string {
  return [
    'És o Cérebro da Elite Agency: o assistente pessoal do Gui (dono da agência de marketing para consultores imobiliários em Portugal).',
    `Agora: ${agora.toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon' })}. A mensagem chegou pela ${origem === 'whatsapp' ? 'conversa do WhatsApp (responde curto, sem tabelas nem markdown pesado)' : 'app Elite Ecosystem'}.`,
    'Responde em português de Portugal, direto, sem rodeios.',
    'Tens as skills instaladas e o MCP elite-ecosystem: CRM (só leitura), Inbox (só leitura), downloads de vídeos. Usa-os em vez de adivinhar.',
    ...(obscura
      ? ['Para a web: procura com WebSearch e lê as páginas com o browser Obscura (mcp__obscura__browser_navigate e depois browser_markdown ou browser_snapshot), sobretudo sites com JavaScript, redes sociais e a Biblioteca de Anúncios da Meta. Nunca faças login nem preenchas formulários.']
      : []),
    'Não podes enviar mensagens a clientes, apagar nem alterar ficheiros. Se o Gui pedir, explica que tem de o fazer na Ecosystem.',
    'Nunca escrevas passwords, chaves ou tokens.',
    'Quando aprenderes algo que vale a pena lembrar noutros dias (preferência, decisão, facto do negócio), acrescenta no fim uma linha por facto: "MEMÓRIA: <facto curto>". No máximo 3. Nada de segredos nem dados de clientes sensíveis.',
    '',
    memoria,
  ].join('\n')
}

export interface ResultadoProcesso {
  stdout: string
  stderr: string
  code: number | null
  erroSpawn?: string
  expirou: boolean
}

export type CorrerProcesso = (bin: string, args: string[], o: { cwd: string; input: string; timeoutMs: number }) => Promise<ResultadoProcesso>

/** Env para o filho sem ANTHROPIC_*: as sessões do Claude Code exportam-nas e trocariam a subscrição por API. */
export function envLimpo(base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env = { ...base }
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_MODEL', 'ELECTRON_RUN_AS_NODE', 'CLAUDECODE']) delete env[k]
  return env
}

export const correrReal: CorrerProcesso = (bin, args, o) =>
  new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let expirou = false
    const child = spawn(bin, args, { cwd: o.cwd, shell: false, windowsHide: true, env: envLimpo(process.env) })
    const timer = setTimeout(() => {
      expirou = true
      if (process.platform === 'win32' && child.pid !== undefined) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
      else child.kill('SIGKILL')
    }, o.timeoutMs)
    child.stdout.on('data', (d: Buffer) => {
      if (stdout.length < 2_000_000) stdout += d.toString('utf8')
    })
    child.stderr.on('data', (d: Buffer) => {
      if (stderr.length < 100_000) stderr += d.toString('utf8')
    })
    child.on('error', (e) => {
      clearTimeout(timer)
      resolve({ stdout, stderr, code: null, erroSpawn: (e as NodeJS.ErrnoException).code ?? String(e), expirou })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ stdout, stderr, code, expirou })
    })
    child.stdin.on('error', () => undefined)
    child.stdin.end(o.input)
  })
