import { beforeEach, describe, expect, it, vi } from 'vitest'
import { criarCofre, type Disco } from '../src/main/cofre/servico'
import { gerarPassword, lerFicheiro } from '../src/main/cofre/cripto'
import { comContaGoogle } from '../src/main/cofre/google'
import { lerCsv, linhasDoCsv } from '../src/main/cofre/importar'

// scrypt leve só nos testes (o mínimo que o cofre aceita); a app usa N = 2^17
const KDF = { N: 2 ** 14, r: 8, p: 1 }
const MESTRA = 'mestra-de-teste-123'

function disco(): Disco & { txt: string | null } {
  const d = { txt: null as string | null, ler: async () => d.txt, escrever: async (t: string) => void (d.txt = t) }
  return d
}
let t = 1_000_000
let clip = ''
const novo = (dd = disco()) => ({ dd, c: criarCofre({ disco: dd, kdf: KDF, agora: () => t, bloqueiaEmMin: 10, limparClipboardMs: 50, clipboard: { escrever: (x) => void (clip = x), ler: () => clip, limpar: () => void (clip = '') } }) })
const entrada = (extra: Record<string, unknown> = {}) => ({ id: 'entrada-0001', cliente: 0, titulo: 'Instagram', url: 'https://instagram.com', utilizador: 'goldrajch_', password: 'P@ss-Secreta-1', notas: '', extras: [{ nome: 'PIN', valor: '4321', secreto: true }, { nome: 'NIF', valor: '123456789', secreto: false }], ...extra })

beforeEach(() => {
  t = 1_000_000
  clip = ''
})

describe('cofre', () => {
  it('cria, guarda e o ficheiro não tem nada em claro', async () => {
    const { c, dd } = novo()
    expect((await c.estado()).estado).toBe('sem_cofre')
    await expect(c.criar('curta')).rejects.toThrow(/pelo menos/)
    await c.criar(MESTRA)
    await c.guardar(entrada())
    expect(dd.txt).not.toContain('P@ss-Secreta-1')
    expect(dd.txt).not.toContain('Instagram')
    expect(dd.txt).not.toContain('4321')
    expect(lerFicheiro(dd.txt!).kdf.N).toBe(2 ** 14)
  })

  it('a lista nunca traz a password nem extras secretos', async () => {
    const { c } = novo()
    await c.criar(MESTRA)
    await c.guardar(entrada())
    const s = await c.estado()
    expect(s.estado).toBe('aberto')
    const txt = JSON.stringify(s)
    expect(txt).not.toContain('P@ss-Secreta-1')
    expect(txt).not.toContain('4321')
    expect(txt).toContain('123456789')
    expect(c.revelar('entrada-0001', 'password')).toBe('P@ss-Secreta-1')
    expect(c.revelar('entrada-0001', 'extra:0')).toBe('4321')
    expect(() => c.revelar('entrada-0001', 'extra:9')).toThrow()
  })

  it('reabre com a mestra certa; errada falha e trava depois de 3', async () => {
    const dd = disco()
    const a = novo(dd).c
    await a.criar(MESTRA)
    await a.guardar(entrada())
    const { c } = novo(dd)
    expect((await c.estado()).estado).toBe('bloqueado')
    for (let i = 0; i < 3; i++) await expect(c.abrir('errada-errada')).rejects.toThrow(/errada/)
    await expect(c.abrir(MESTRA)).rejects.toThrow(/Espera/)
    t += 6_000
    await c.abrir(MESTRA)
    expect(c.revelar('entrada-0001', 'password')).toBe('P@ss-Secreta-1')
  })

  it('fecha sozinho por inatividade e ao fechar apaga a chave', async () => {
    const { c } = novo()
    await c.criar(MESTRA)
    t += 11 * 60_000
    expect(() => c.revelar('x', 'password')).toThrow(/fechado/)
    expect((await c.estado()).estado).toBe('bloqueado')
  })

  it('editar sem password mantém a antiga e os extras secretos', async () => {
    const { c } = novo()
    await c.criar(MESTRA)
    await c.guardar(entrada())
    await c.guardar(entrada({ titulo: 'Insta', password: null, extras: [{ nome: 'PIN', valor: '', secreto: true }] }))
    expect(c.revelar('entrada-0001', 'password')).toBe('P@ss-Secreta-1')
    expect(c.revelar('entrada-0001', 'extra:0')).toBe('4321')
  })

  it('copiar limpa a área de transferência só se ainda for o mesmo valor', async () => {
    vi.useFakeTimers()
    const { c } = novo()
    await c.criar(MESTRA)
    await c.guardar(entrada())
    c.copiar('entrada-0001', 'password')
    expect(clip).toBe('P@ss-Secreta-1')
    await vi.advanceTimersByTimeAsync(60)
    expect(clip).toBe('')
    c.copiar('entrada-0001', 'password')
    clip = 'outra coisa que o Gui copiou'
    await vi.advanceTimersByTimeAsync(60)
    expect(clip).toBe('outra coisa que o Gui copiou')
    vi.useRealTimers()
  })

  it('mudar a mestra: a antiga deixa de abrir', async () => {
    const dd = disco()
    const { c } = novo(dd)
    await c.criar(MESTRA)
    await c.guardar(entrada())
    await expect(c.mudarMestra('errada-errada', 'nova-mestra-456')).rejects.toThrow(/atual errada/)
    await c.mudarMestra(MESTRA, 'nova-mestra-456')
    const b = novo(dd).c
    await expect(b.abrir(MESTRA)).rejects.toThrow(/errada/)
    await b.abrir('nova-mestra-456')
    expect(b.revelar('entrada-0001', 'password')).toBe('P@ss-Secreta-1')
  })

  it('recusa ficheiro com scrypt fraco', async () => {
    const dd = disco()
    const { c } = novo(dd)
    await c.criar(MESTRA)
    const f = JSON.parse(dd.txt!)
    f.kdf.N = 1024
    dd.txt = JSON.stringify(f)
    await expect(novo(dd).c.abrir(MESTRA)).rejects.toThrow(/parâmetros/)
  })

  it('conta Google: só com email, só com o cofre aberto, por pessoa', async () => {
    const { c } = novo()
    await c.criar(MESTRA)
    await expect(c.guardar(entrada({ google: true, utilizador: 'sem-arroba' }))).rejects.toThrow(/email/)
    await c.guardar(entrada({ id: 'entrada-eu-01', google: true, utilizador: 'eu@exemplo.pt' }))
    await c.guardar(entrada({ id: 'entrada-cli-7', cliente: 7, google: true, utilizador: 'cliente7@exemplo.pt' }))
    await c.guardar(entrada({ id: 'entrada-nao-g', cliente: 3, utilizador: 'outro@exemplo.pt' }))
    expect(c.emailGoogle(0)).toBe('eu@exemplo.pt')
    expect(c.emailGoogle(7)).toBe('cliente7@exemplo.pt')
    expect(c.emailGoogle(3)).toBeNull()
    c.fechar()
    expect(c.emailGoogle(0)).toBeNull()
  })

  it('login_hint só em links do Google', () => {
    const g = comContaGoogle('https://accounts.google.com/o/oauth2/v2/auth?client_id=1', 'eu@exemplo.pt')
    expect(new URL(g).searchParams.get('login_hint')).toBe('eu@exemplo.pt')
    expect(new URL(g).searchParams.get('client_id')).toBe('1')
    expect(comContaGoogle('https://www.tiktok.com/v2/auth/authorize/', 'eu@exemplo.pt')).not.toContain('login_hint')
    expect(comContaGoogle('https://accounts.google.com.mau.pt/x', 'eu@exemplo.pt')).not.toContain('login_hint')
    expect(comContaGoogle('https://accounts.google.com/x', null)).toBe('https://accounts.google.com/x')
  })

  it('importa CSV do Google/Brave: aspas, vírgulas, duplicados', async () => {
    const csv = '\uFEFFname,url,username,password,note\r\n' +
      'site-a.exemplo,https://www.site-a.exemplo/login,ana@exemplo.pt,"pa,ss""1",\r\n' +
      ',https://site-b.exemplo/,bob,pw2,"nota\nduas linhas"\r\n' +
      'repetida,https://site-a.exemplo/outra,ana@exemplo.pt,nova-pw,\r\n'
    expect(lerCsv(csv)[1]![3]).toBe('pa,ss"1')
    const l = linhasDoCsv(csv)
    expect(l[1]!.titulo).toBe('site-b.exemplo')
    expect(l[1]!.notas).toBe('nota\nduas linhas')
    const { c, dd } = novo()
    await c.criar(MESTRA)
    const r = await c.importar(csv)
    expect(r).toEqual({ novas: 2, atualizadas: 0, ignoradas: 0 })
    const s = await c.estado()
    const a = s.estado === 'aberto' ? s.entradas.find((e) => e.utilizador === 'ana@exemplo.pt')! : null
    expect(c.revelar(a!.id, 'password')).toBe('nova-pw')
    expect(dd.txt).not.toContain('nova-pw')
    expect(await c.importar(csv)).toEqual({ novas: 0, atualizadas: 0, ignoradas: 2 })
    expect(() => linhasDoCsv('a,b\n1,2')).toThrow(/reconheço/)
    c.fechar()
    await expect(c.importar(csv)).rejects.toThrow(/fechado/)
  })

  it('gerador: tamanho, variedade e sem caracteres ambíguos', () => {
    const p = gerarPassword(20)
    expect(p).toHaveLength(20)
    expect(p).toMatch(/[A-Z]/)
    expect(p).toMatch(/[a-z]/)
    expect(p).toMatch(/[2-9]/)
    expect(p).not.toMatch(/[lIO01]/)
    expect(gerarPassword(3)).toHaveLength(12)
    expect(new Set(Array.from({ length: 50 }, () => gerarPassword(16))).size).toBe(50)
  })

})
