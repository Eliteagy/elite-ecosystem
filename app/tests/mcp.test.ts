import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { limite, padrao } from '../mcp/crm'
import { qualidade, recentes, urlValida } from '../mcp/downloads'
import { cookiesDe, semHtml } from '../mcp/inbox'
import { lerEnv } from '../mcp/segredos'

describe('MCP da Ecosystem', () => {
  it('reads one value from a .env file and nothing when missing', () => {
    const d = mkdtempSync(join(tmpdir(), 'mcp-'))
    const f = join(d, '.env')
    expect(lerEnv(f, 'X')).toBeNull()
    writeFileSync(f, 'A=1\nDATABASE_URL="postgres://u:p@h/db"\n')
    expect(lerEnv(f, 'DATABASE_URL')).toBe('postgres://u:p@h/db')
    expect(lerEnv(f, 'B')).toBeNull()
  })
  it('clamps limits and escapes LIKE wildcards', () => {
    expect(limite(undefined, 20, 100)).toBe(20)
    expect(limite(5000, 20, 100)).toBe(100)
    expect(limite(-3, 20, 100)).toBe(20)
    expect(padrao('50%_off\\')).toBe('%50\\%\\_off\\\\%')
  })
  it('takes the Libredesk session and CSRF cookies', () => {
    expect(cookiesDe(['csrf_token=abc; Path=/', 'libredesk_session=xyz; HttpOnly'])).toEqual({ cookie: 'libredesk_session=xyz; csrf_token=abc', csrf: 'abc' })
    expect(cookiesDe(['csrf_token=abc'])).toBeNull()
  })
  it('turns message HTML into plain text', () => {
    expect(semHtml('<p>Olá &amp; bem-vindo</p><script>x()</script><p>2.ª linha</p>')).toBe('Olá & bem-vindo\n2.ª linha')
  })
  it('accepts only web links and known qualities', () => {
    expect(urlValida('https://www.youtube.com/watch?v=x')).toBe(true)
    expect(urlValida('file:///C:/x')).toBe(false)
    expect(urlValida('nada')).toBe(false)
    expect(qualidade('720')).toBe('720')
    expect(qualidade('9999')).toBe('1080')
  })
  it('lists the newest downloaded files first', () => {
    const base = mkdtempSync(join(tmpdir(), 'dl-'))
    mkdirSync(join(base, 'YouTube'))
    writeFileSync(join(base, 'YouTube', 'a.mp4'), 'x')
    expect(recentes(5, base).map((r) => r.ficheiro)).toEqual([join(base, 'YouTube', 'a.mp4')])
    expect(recentes(5, join(base, 'nao-existe'))).toEqual([])
  })
})
