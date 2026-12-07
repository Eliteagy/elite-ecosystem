import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { get } from 'node:http'
import { join } from 'node:path'

/**
 * A CRM vive dentro do Elite Ecosystem (iframe em http://localhost:4311): o servidor dela corre em
 * segundo plano, arrancado por esta app. Já não há janela própria da CRM.
 */
const PORTA = 4311
const SONDA = `http://127.0.0.1:${PORTA}/agencia/login`
const NPM = process.platform === 'win32' ? 'npm.cmd' : 'npm'

let servidor: ChildProcess | null = null
let aArrancar: Promise<void> | null = null

export function crmLigada(): Promise<boolean> {
  return new Promise((resolve) => {
    const req = get(SONDA, { timeout: 2000 }, (res) => {
      res.resume()
      resolve(true)
    })
    req.on('timeout', () => req.destroy())
    req.on('error', () => resolve(false))
  })
}

// As sessões do Claude Code exportam ANTHROPIC_* e isso sombreava o .env.local da CRM.
function ambienteCrm(): NodeJS.ProcessEnv {
  const env = { ...process.env }
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_MODEL', 'ELECTRON_RUN_AS_NODE']) delete env[k]
  return env
}

function alteradoDepois(alvo: string, ms: number): boolean {
  let st
  try {
    st = statSync(alvo)
  } catch {
    return false
  }
  if (!st.isDirectory()) return st.mtimeMs > ms
  return readdirSync(alvo).some((n) => alteradoDepois(join(alvo, n), ms))
}

function correr(comando: string, cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(comando, { cwd, shell: true, windowsHide: true, stdio: 'ignore', env: ambienteCrm() })
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`'${comando}' terminou com código ${code}`))))
    p.on('error', reject)
  })
}

// Mesma regra da app da CRM: reconstrói se não houver build ou se o código mudou desde a última.
async function garantirBuild(pasta: string): Promise<void> {
  const id = join(pasta, '.next', 'BUILD_ID')
  if (existsSync(id)) {
    const feitaEm = statSync(id).mtimeMs
    if (!['src', 'package.json', 'package-lock.json', 'next.config.ts'].some((f) => alteradoDepois(join(pasta, f), feitaEm))) return
  }
  await correr(`${NPM} run build`, pasta)
}

/** Liga o servidor da CRM em segundo plano (só neste PC). Se já estiver ligado, não faz nada. */
export function ligarCrm(pasta: string): Promise<void> {
  if (aArrancar) return aArrancar
  aArrancar = (async () => {
    if (!existsSync(join(pasta, 'package.json'))) throw new Error(`Pasta da CRM não encontrada: ${pasta}`)
    if (await crmLigada()) return
    await garantirBuild(pasta)
    // -H 127.0.0.1: só este computador chega à CRM.
    servidor = spawn(`${NPM} run start -- -p ${PORTA} -H 127.0.0.1`, { cwd: pasta, shell: true, windowsHide: true, stdio: 'ignore', env: ambienteCrm() })
  })().finally(() => {
    aArrancar = null
  })
  return aArrancar
}

/** Desliga só o servidor que esta app arrancou. */
export function desligarCrm(): void {
  if (!servidor || servidor.exitCode !== null || !servidor.pid) return
  spawn('taskkill', ['/pid', String(servidor.pid), '/t', '/f'], { windowsHide: true })
  servidor = null
}
