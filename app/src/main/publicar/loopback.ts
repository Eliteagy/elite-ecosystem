// Login pelo browser do sistema (RFC 8252) para as redes de publicação: servidor local SÓ em 127.0.0.1:53690,
// caminho /cb. A porta é fixa porque o endereço tem de estar registado igual nas 4 apps de programador.
// Quem abre o browser é injectado (shell.openExternal), por isso é testável.
import { createServer } from 'node:http'

export const PORTA_PUBLICAR = 53690

export type Retorno = { ok: true; code: string } | { ok: false; erro: string }

const esc = (t: string): string => t.replace(/&(quot|#34|#39|amp|lt|gt);/g, (_m, e: string) => ({ quot: '"', '#34': '"', '#39': "'", amp: '&', lt: '<', gt: '>' })[e] ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
const pagina = (ok: boolean, motivo = ''): string =>
  `<!doctype html><html lang="pt"><head><meta charset="utf-8"><title>Elite Ecosystem</title><style>html,body{height:100%;margin:0;background:#0b0b0c;color:#ececec;font:16px system-ui,sans-serif}main{height:100%;display:grid;place-content:center;text-align:center;gap:8px}h1{margin:0;font-size:22px;font-weight:600}p{margin:0;color:#8a8a8f}i{display:block;width:10px;height:10px;border-radius:50%;margin:0 auto 12px;background:${ok ? '#d3a874' : '#e5484d'}}</style></head><body><main><i></i><h1>${ok ? 'Conta ligada — podes fechar este separador.' : 'Não foi possível ligar.'}</h1><p>${motivo ? esc(motivo) + '<br>' : ''}Volta ao Elite Ecosystem.</p></main></body></html>`

export async function esperarCodigo(url: string, state: string, o: { abrir: (u: string) => void | Promise<void>; porta?: number; limiteMs?: number; sinal?: AbortSignal }): Promise<Retorno> {
  let fim!: (r: Retorno) => void
  const resultado = new Promise<Retorno>((r) => (fim = r))
  const server = createServer((req, res) => {
    let u: URL
    try {
      u = new URL(req.url ?? '/', 'http://localhost')
    } catch {
      res.writeHead(400, { Connection: 'close' }).end()
      return
    }
    if (u.pathname !== '/cb') {
      res.writeHead(404, { Connection: 'close' }).end()
      return
    }
    const responder = (st: number, ok: boolean, motivo = ''): void => {
      res.writeHead(st, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' }).end(pagina(ok, motivo))
    }
    // um pedido com state errado nunca fecha o fluxo
    if (u.searchParams.get('state') !== state) return responder(400, false, 'Este separador é de um login antigo. Fecha-o e carrega em "Ligar" só uma vez.')
    const err = u.searchParams.get('error')
    const code = u.searchParams.get('code')
    const motivoErro = err ? (u.searchParams.get('error_description') ?? err).slice(0, 200) : !code ? 'A rede não devolveu código.' : ''
    responder(err || !code ? 400 : 200, !err && !!code, motivoErro)
    server.close()
    if (err) fim({ ok: false, erro: err === 'access_denied' ? 'Login cancelado: nada foi ligado.' : `Login falhou: ${(u.searchParams.get('error_description') ?? err).slice(0, 200)}` })
    else if (!code) fim({ ok: false, erro: 'O login não devolveu código.' })
    else fim({ ok: true, code })
  })
  if (o.sinal?.aborted) return { ok: false, erro: 'Login cancelado.' }
  o.sinal?.addEventListener('abort', () => fim({ ok: false, erro: 'Login cancelado: nada foi ligado.' }), { once: true })
  const limite = setTimeout(() => fim({ ok: false, erro: 'O login demorou mais de 5 minutos: nada foi ligado.' }), o.limiteMs ?? 5 * 60_000)
  const fechar = (): void => {
    clearTimeout(limite)
    server.close()
    server.closeAllConnections()
  }
  try {
    // o login anterior (cancelado agora mesmo) pode ainda estar a largar a porta: tenta umas vezes
    for (let tentativa = 0; ; tentativa++) {
      try {
        await new Promise<void>((ok, ko) => {
          server.once('error', ko)
          server.listen(o.porta ?? PORTA_PUBLICAR, '127.0.0.1', () => {
            server.off('error', ko)
            ok()
          })
        })
        break
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e
        if (tentativa >= 10) throw new Error(`a porta ${o.porta ?? PORTA_PUBLICAR} está ocupada por outro programa`)
        await new Promise((res) => setTimeout(res, 200))
      }
    }
    await o.abrir(url)
  } catch (x) {
    fechar()
    return { ok: false, erro: `não consegui abrir o login: ${x instanceof Error ? x.message : String(x)}` }
  }
  const r = await resultado
  await new Promise((res) => setTimeout(res, 50))
  fechar()
  return r
}
