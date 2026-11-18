import { spawn } from 'node:child_process'

export interface OpcoesSpawn {
  cwd: string
  input: string
  signal?: AbortSignal
  env?: NodeJS.ProcessEnv
}

export interface ResultadoSpawn {
  code: number | null
  stdout: string
  stderr: string
  /** ENOENT e afins: o processo nem arrancou. */
  erroSpawn?: string
}

export type Spawner = (bin: string, args: string[], o: OpcoesSpawn) => Promise<ResultadoSpawn>

function matarArvore(pid: number | undefined, child: { kill: (s?: NodeJS.Signals) => boolean }): void {
  if (process.platform === 'win32' && pid !== undefined) {
    const k = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { shell: false, windowsHide: true, stdio: 'ignore' })
    k.on('error', () => child.kill('SIGKILL'))
    return
  }
  child.kill('SIGKILL')
}

/** Spawner real: shell:false, prompt por stdin, aborta (e mata a arvore) quando o signal dispara. */
export const spawnerReal: Spawner = (bin, args, o) =>
  new Promise((resolve) => {
    let stdout = ''
    let stderr = ''
    let feito = false
    const fim = (r: ResultadoSpawn): void => {
      if (feito) return
      feito = true
      resolve(r)
    }
    const child = spawn(bin, args, { cwd: o.cwd, shell: false, windowsHide: true, env: o.env ?? process.env })
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString('utf8')))
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')))
    child.on('error', (e) => fim({ code: null, stdout, stderr, erroSpawn: (e as NodeJS.ErrnoException).code ?? String(e) }))
    child.on('close', (code) => fim({ code, stdout, stderr }))
    child.stdin.on('error', () => undefined)
    child.stdin.end(o.input)
    o.signal?.addEventListener(
      'abort',
      () => {
        matarArvore(child.pid, child)
        fim({ code: null, stdout, stderr })
      },
      { once: true },
    )
  })
