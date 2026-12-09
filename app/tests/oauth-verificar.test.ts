import { describe, expect, it } from 'vitest'
import { verificarAutorizacao, type Fetcher } from '../src/main/publicar/oauth'

const resp = (status: number, location?: string, body = ''): Response =>
  new Response(body, { status, headers: location ? { location } : {} })
const f = (r: Response): Fetcher => async () => r

describe('verificarAutorizacao', () => {
  it('Google: lê invalid_client do authError', async () => {
    const auth = Buffer.from('\n\x0einvalid_client\x12\x1fThe OAuth client was not found.').toString('base64url')
    const m = await verificarAutorizacao(f(resp(302, `https://accounts.google.com/signin/oauth/error?authError=${auth}`)), 'youtube', 'https://x')
    expect(m).toContain('invalid_client')
  })
  it('Google: login normal não dá erro', async () => {
    expect(await verificarAutorizacao(f(resp(302, 'https://accounts.google.com/v3/signin/identifier?x=1')), 'youtube', 'https://x')).toBeNull()
  })
  it('LinkedIn: client_id inválido', async () => {
    const m = await verificarAutorizacao(f(resp(200, undefined, '<p>The passed in client_id is invalid &quot;abc&quot;</p>')), 'linkedin', 'https://x')
    expect(m).toContain('Client ID')
  })
  it('LinkedIn: página de login normal', async () => {
    expect(await verificarAutorizacao(f(resp(200, undefined, '<form>Sign in</form>')), 'linkedin', 'https://x')).toBeNull()
  })
  it('TikTok: erro no redirect', async () => {
    const m = await verificarAutorizacao(f(resp(302, 'https://www.tiktok.com/v2/auth/authorize?error=param_error&error_type=client_key')), 'tiktok', 'https://x')
    expect(m).toContain('client_key')
  })
  it('rede em baixo não bloqueia', async () => {
    expect(await verificarAutorizacao(async () => { throw new Error('offline') }, 'youtube', 'https://x')).toBeNull()
  })
})
