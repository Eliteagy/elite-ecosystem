import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ BrowserWindow: {}, dialog: {} }))
const { lerToken, limparDispositivos } = await import('../src/main/elite/telemovel')

describe('Telemóvel (NectarLink local API)', () => {
  it('reads a valid token file and refuses bad ones', () => {
    const d = mkdtempSync(join(tmpdir(), 'nl-'))
    expect(lerToken(d)).toBeNull()
    writeFileSync(join(d, 'api-token.json'), JSON.stringify({ port: 53320, token: 'a'.repeat(64) }))
    expect(lerToken(d)).toEqual({ port: 53320, token: 'a'.repeat(64) })
    writeFileSync(join(d, 'api-token.json'), JSON.stringify({ port: 80, token: 'a'.repeat(64) }))
    expect(lerToken(d)).toBeNull()
    writeFileSync(join(d, 'api-token.json'), JSON.stringify({ port: 53320, token: 'x' }))
    expect(lerToken(d)).toBeNull()
  })
  it('keeps only the fields the screen shows', () => {
    const r = limparDispositivos([
      { id: 'abc', name: 'iPhone do Gui', platform: 'ios', online: true, link: 'lan', battery: { level: 80, charging: true }, ringing: false, notificationPolicy: { hidden: ['x'] } },
      { name: 'sem id' },
      'lixo',
    ])
    expect(r).toEqual([{ id: 'abc', nome: 'iPhone do Gui', sistema: 'ios', online: true, ligacao: 'lan', bateria: { nivel: 80, aCarregar: true }, aTocar: false }])
    expect(limparDispositivos(null)).toEqual([])
  })
})
