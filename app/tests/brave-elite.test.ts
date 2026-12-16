import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { idBraveValido, portaDevTools, separadoresBrave } from '../src/shared/browser'
import { BraveElite } from '../src/main/browser/brave'

const ID_A = 'A1B2C3D4E5F60718293A4B5C6D7E8F90'
const ID_B = 'FFEEDDCCBBAA99887766554433221100'

describe('Brave Elite: pure helpers', () => {
  it('reads the port from DevToolsActivePort and rejects junk', () => {
    expect(portaDevTools('9222\n/devtools/browser/abc\n')).toBe(9222)
    expect(portaDevTools('51234\r\n/devtools/browser/x')).toBe(51234)
    for (const c of ['', 'abc', '0', '70000', '12.5']) expect(portaDevTools(c)).toBeNull()
  })

  it('accepts only hex target ids (no path injection)', () => {
    expect(idBraveValido(ID_A)).toBe(true)
    for (const x of ['../json/close', `${ID_A}/x`, 'abc', '', 42, null]) expect(idBraveValido(x)).toBe(false)
  })

  it('keeps only http(s) pages, in order, with a title fallback', () => {
    const l = separadoresBrave([
      { id: ID_A, type: 'page', url: 'https://www.instagram.com/', title: 'Instagram' },
      { id: ID_B, type: 'page', url: 'https://example.com/x', title: '' },
      { id: ID_B, type: 'service_worker', url: 'https://example.com/sw.js', title: 'sw' },
      { id: ID_A, type: 'page', url: 'chrome://newtab/', title: 'Novo' },
      { id: '../x', type: 'page', url: 'https://evil.com/', title: 'x' },
    ])
    expect(l).toEqual([
      { id: ID_A, url: 'https://www.instagram.com/', titulo: 'Instagram' },
      { id: ID_B, url: 'https://example.com/x', titulo: 'example.com' },
    ])
    expect(separadoresBrave({ nope: true })).toEqual([])
  })
})

describe('Brave Elite: talking to the debugging port', () => {
  let srv: Server | null = null
  afterEach(() => {
    srv?.close()
    srv = null
  })

  /** Fake Brave: answers /json/* on 127.0.0.1 and records the requests. */
  async function falso(): Promise<{ perfil: string; pedidos: string[] }> {
    const pedidos: string[] = []
    srv = createServer((req, res) => {
      pedidos.push(`${req.method} ${req.url}`)
      if (req.url === '/json/version') return res.end('{"Browser":"Brave"}')
      if (req.url === '/json/list') return res.end(JSON.stringify([{ id: ID_A, type: 'page', url: 'https://www.google.com/', title: 'Google' }]))
      if (req.url?.startsWith('/json/activate/') || req.url?.startsWith('/json/new?')) return res.end('{}')
      res.statusCode = 404
      res.end()
    })
    await new Promise<void>((ok) => srv!.listen(0, '127.0.0.1', ok))
    const perfil = mkdtempSync(join(tmpdir(), 'brave-elite-'))
    writeFileSync(join(perfil, 'DevToolsActivePort'), `${(srv!.address() as AddressInfo).port}\n/devtools/browser/x`)
    return { perfil, pedidos }
  }

  it('lists tabs, activates one and opens a URL in a new tab when Brave is open', async () => {
    const { perfil, pedidos } = await falso()
    const b = new BraveElite(perfil, process.execPath)
    expect(await b.aberto()).toBe(true)
    expect(await b.separadores()).toEqual([{ id: ID_A, url: 'https://www.google.com/', titulo: 'Google' }])
    await b.ativar(ID_A)
    await b.abrir('https://www.instagram.com/a?b=1')
    expect(pedidos).toContain(`GET /json/activate/${ID_A}`)
    expect(pedidos).toContain(`PUT /json/new?${encodeURIComponent('https://www.instagram.com/a?b=1')}`)
  })

  it('refuses bad ids, bad URLs and reports when Brave is closed', async () => {
    const { perfil } = await falso()
    const b = new BraveElite(perfil, process.execPath)
    await expect(b.ativar('../json/close/x')).rejects.toThrow('Separador inválido')
    await expect(b.abrir('javascript:alert(1)')).rejects.toThrow('http ou https')
    await expect(b.lerSeparador(ID_B)).rejects.toThrow('já fechou')
    const fechado = new BraveElite(mkdtempSync(join(tmpdir(), 'brave-elite-')), process.execPath)
    expect(await fechado.aberto()).toBe(false)
    expect(await fechado.separadores()).toEqual([])
    await expect(fechado.ativar(ID_A)).rejects.toThrow('não está aberto')
  })

  it('login mode: refuses bad URLs, and "Pronto" with no login window just brings Brave Elite back', async () => {
    const { perfil, pedidos } = await falso()
    const b = new BraveElite(perfil, process.execPath)
    expect(b.emLogin()).toBe(false)
    await expect(b.abrirParaLogin('file:///C:/Windows/win.ini')).rejects.toThrow('http ou https')
    await b.terminarLogin()
    expect(pedidos).toContain(`GET /json/activate/${ID_A}`)
  })

  it('login mode needs Brave installed', async () => {
    const b = new BraveElite(mkdtempSync(join(tmpdir(), 'brave-elite-')), join(tmpdir(), 'nao-existe', 'brave.exe'))
    await expect(b.abrirParaLogin()).rejects.toThrow('não está instalado')
  })

  it('says so when Brave is not installed', async () => {
    const b = new BraveElite(mkdtempSync(join(tmpdir(), 'brave-elite-')), join(tmpdir(), 'nao-existe', 'brave.exe'))
    expect(b.instalado()).toBe(false)
    await expect(b.abrir()).rejects.toThrow('não está instalado')
  })
})
