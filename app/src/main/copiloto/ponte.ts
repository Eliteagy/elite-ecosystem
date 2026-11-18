// Ponte loopback: 127.0.0.1, porta aleatoria, credencial por sessao. O servidor MCP fino reencaminha para aqui.
import { createServer, type Server } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import type { NucleoCopiloto, RespostaPonte } from './nucleo'

export interface Ponte {
  url: string
  token: string
  fechar: () => Promise<void>
}

const igual = (a: string, b: string): boolean => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

export function criarPonte(nucleo: NucleoCopiloto, aoChamar: (nome: string, args: Record<string, unknown>) => Promise<RespostaPonte>, token = randomBytes(24).toString('hex')): Promise<Ponte> {
  const srv: Server = createServer((req, res) => {
    const enviar = (code: number, o: unknown): void => {
      res.writeHead(code, { 'content-type': 'application/json' })
      res.end(JSON.stringify(o))
    }
    if (!igual(String(req.headers.authorization ?? ''), `Bearer ${token}`)) return enviar(401, { erro: 'unauthorized' })
    if (req.method === 'GET' && req.url === '/tools') return enviar(200, { tools: nucleo.ferramentas() })
    if (req.method === 'POST' && req.url === '/call') {
      let corpo = ''
      req.on('data', (d: Buffer) => {
        corpo += d.toString('utf8')
        if (corpo.length > 1_000_000) req.destroy()
      })
      req.on('end', () => {
        let j: { nome?: unknown; args?: unknown }
        try {
          j = JSON.parse(corpo) as typeof j
        } catch {
          return enviar(400, { erro: 'bad json' })
        }
        const args = typeof j.args === 'object' && j.args !== null && !Array.isArray(j.args) ? (j.args as Record<string, unknown>) : {}
        aoChamar(typeof j.nome === 'string' ? j.nome : '', args).then(
          (r) => enviar(200, r),
          (e: unknown) => enviar(200, { status: 'error', erro: e instanceof Error ? e.message : String(e) }),
        )
      })
      return
    }
    enviar(404, { erro: 'not found' })
  })
  return new Promise((resolve, reject) => {
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address() as AddressInfo
      resolve({ url: `http://127.0.0.1:${port}`, token, fechar: () => new Promise((r) => srv.close(() => r())) })
    })
  })
}
