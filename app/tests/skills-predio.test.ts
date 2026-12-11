import { createServer, type Server } from 'node:http'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { eDepartamentoPredio, sugerirDepartamento } from '../src/shared/ia'

const fila = join(mkdtempSync(join(tmpdir(), 'eco-fila-')), 'skills-por-sentar.json')
process.env.ELITE_SKILLS_FILA = fila
const { porNaFila, sentarNoPredio } = await import('../src/main/elite/skills')

describe('sugerirDepartamento', () => {
  it('lê o nome e a descrição', () => {
    expect(sugerirDepartamento('cold-email', 'Write cold outreach')).toBe('vendas')
    expect(sugerirDepartamento('remotion-best-practices')).toBe('edicao')
    expect(sugerirDepartamento('meta-ads-analyzer')).toBe('ads')
    expect(sugerirDepartamento('tiktok-growth')).toBe('social')
    expect(sugerirDepartamento('invoice-chase')).toBe('financas')
    expect(sugerirDepartamento('backtest-expert')).toBe('trading')
    expect(sugerirDepartamento('typescript-review')).toBe('prog')
    expect(sugerirDepartamento('real-estate-listing')).toBe('imob')
    expect(sugerirDepartamento('zzz')).toBe('geral')
  })
  it('só aceita departamentos da lista', () => {
    expect(eDepartamentoPredio('vendas')).toBe(true)
    expect(eDepartamentoPredio('__proto__')).toBe(false)
    expect(eDepartamentoPredio(undefined)).toBe(false)
  })
})

describe('prédio do Agent Floor', () => {
  let srv: Server | null = null
  afterEach(() => new Promise<void>((r) => (srv ? srv.close(() => r()) : r())))

  const servidor = (status: number, corpo: unknown, visto: unknown[] = []): Promise<string> =>
    new Promise((ok) => {
      srv = createServer((req, res) => {
        let b = ''
        req.on('data', (c) => (b += c))
        req.on('end', () => {
          visto.push({ url: req.url, corpo: JSON.parse(b || '{}') })
          res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(corpo))
        })
      }).listen(0, '127.0.0.1', () => ok(`http://127.0.0.1:${(srv!.address() as { port: number }).port}`))
    })

  it('senta a skill quando o Agent Floor responde', async () => {
    const visto: unknown[] = []
    const base = await servidor(200, { ok: true, already: false }, visto)
    expect(await sentarNoPredio('cold-email', 'vendas', base)).toEqual({ estado: 'sentada', departamento: 'vendas' })
    expect(visto).toEqual([{ url: '/skill/seat', corpo: { skill: 'cold-email', dept: 'vendas' } }])
  })

  it('põe na fila quando o Agent Floor está desligado, sem repetir', async () => {
    const r = await sentarNoPredio('seo-audit', 'social', 'http://127.0.0.1:9')
    expect(r.estado).toBe('na_fila')
    porNaFila('seo-audit', 'social')
    expect(JSON.parse(readFileSync(fila, 'utf8'))).toEqual([{ skill: 'seo-audit', dept: 'social' }])
  })

  it('mostra o erro quando o Agent Floor recusa', async () => {
    const base = await servidor(400, { error: 'Nome de skill inválido' })
    expect(await sentarNoPredio('x', 'geral', base)).toEqual({ estado: 'na_fila', departamento: 'geral', erro: 'Nome de skill inválido' })
  })
})
