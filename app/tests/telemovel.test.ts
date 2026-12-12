import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ BrowserWindow: {}, dialog: {}, shell: {} }))
const { configToml, limparDispositivos, partirLinhas } = await import('../src/main/elite/telemovel')

describe('Telemóvel (NectarLink daemon)', () => {
  it('splits JSON lines and keeps the unfinished tail', () => {
    const r = partirLinhas('{"reply":"pair_link","link":"x"}\nnot json\n{"reply":"do')
    expect(r.linhas).toEqual([{ reply: 'pair_link', link: 'x' }])
    expect(r.resto).toBe('{"reply":"do')
  })
  it('writes a config with literal strings and no quotes from paths', () => {
    const t = configToml("C:\\Users\\a'b\\node", 'C:\\Downloads\\Elite Telemóvel')
    expect(t).toContain("data_dir = 'C:\\Users\\ab\\node'")
    expect(t).toContain("folder = 'C:\\Downloads\\Elite Telemóvel'")
    expect(t).toContain("receive = 'file'")
  })
  it('keeps only the fields the screen shows', () => {
    expect(limparDispositivos([{ id: 'abc', name: 'iPhone', kind: 'phone', link: 'online (Lan, 12 ms)' }, { name: 'sem id' }, 'x'])).toEqual([
      { id: 'abc', nome: 'iPhone', tipo: 'phone', ligacao: 'Ligado por rede local · 12 ms', online: true },
    ])
    expect(limparDispositivos([{ id: 'b', name: 'P', kind: 'phone', link: 'offline' }])[0]?.online).toBe(false)
    expect(limparDispositivos(null)).toEqual([])
  })
})
