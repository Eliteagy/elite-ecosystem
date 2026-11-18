// Login pelo browser do sistema (RFC 8252): servidor local SO em 127.0.0.1, o dialogo abre no Chrome do utilizador
// (onde ja tem sessao, sem "verificar a conta") e a Meta devolve o codigo a http://localhost:<porta>/fb.
// Sem Electron aqui: quem abre o browser e injectado (shell.openExternal em index.ts), por isso e testavel.
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { lerRedirect, PORTAS_LOOPBACK, redirectLoopback, type AbrirLoopback, type LeituraRedirect } from './login'

export interface OpcoesLoopback {
  abrir: (url: string) => void | Promise<void>
  portas?: number[]
  limiteMs?: number
  lang?: 'pt' | 'en'
  /** Para testes: ve o endereco onde o servidor ficou a escutar. */
  aoEscutar?: (a: AddressInfo) => void
}

const TEXTOS = {
  pt: { ok: 'Ligado — podes fechar este separador.', okSub: 'Volta ao Elite Ecosystem.', no: 'Não foi possível ligar.', noSub: 'Volta ao Elite Ecosystem e tenta de novo.' },
  en: { ok: 'Connected — you can close this tab.', okSub: 'Go back to Elite Ecosystem.', no: 'Could not connect.', noSub: 'Go back to Elite Ecosystem and try again.' },
}
const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const pagina = (ok: boolean, lang: 'pt' | 'en'): string => {
  const t = TEXTOS[lang]
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Elite Ecosystem</title><style>html,body{height:100%;margin:0;background:#0b0b0c;color:#ececec;font:16px system-ui,sans-serif}main{height:100%;display:grid;place-content:center;text-align:center;gap:8px}h1{margin:0;font-size:22px;font-weight:600}p{margin:0;color:#8a8a8f}i{display:block;width:10px;height:10px;border-radius:50%;margin:0 auto 12px;background:${ok ? '#C8F03C' : '#e5484d'}}</style></head><body><main><i></i><h1>${esc(ok ? t.ok : t.no)}</h1><p>${esc(ok ? t.okSub : t.noSub)}</p></main></body></html>`
}

function escutar(s: Server, portas: number[], aoEscutar?: (a: AddressInfo) => void): Promise<number> {
  return new Promise((resolve, reject) => {
    const tentar = (i: number): void => {
      if (i >= portas.length) return reject(new Error('no free local port for the Facebook login'))
      const onErr = (e: NodeJS.ErrnoException): void => (e.code === 'EADDRINUSE' ? tentar(i + 1) : reject(e))
      s.once('error', onErr)
      s.listen(portas[i], '127.0.0.1', () => {
        s.off('error', onErr)
        const a = s.address() as AddressInfo
        aoEscutar?.(a)
        resolve(a.port)
      })
    }
    tentar(0)
  })
}

export function criarAbrirLoopback(o: OpcoesLoopback): AbrirLoopback {
  return (construirUrl, state) => abrirLoopback(construirUrl, state, o)
}

export async function abrirLoopback(construirUrl: (redirectUri: string) => string, state: string, o: OpcoesLoopback): Promise<LeituraRedirect & { redirectUri: string }> {
  const lang = o.lang ?? 'pt'
  let fim!: (r: LeituraRedirect) => void
  const resultado = new Promise<LeituraRedirect>((r) => { fim = r })
  let redirectUri = ''
  const server = createServer((req, res) => {
    let u: URL
    try {
      u = new URL(req.url ?? '/', 'http://localhost')
    } catch {
      res.writeHead(400, { Connection: 'close' }).end()
      return
    }
    const responder = (status: number, ok: boolean): void => {
      res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', Connection: 'close' }).end(pagina(ok, lang))
    }
    if (u.pathname !== '/fb') { res.writeHead(404, { Connection: 'close' }).end(); return }
    // um redirect com state errado NUNCA fecha o fluxo (nem sequer com error=): so quem tem o state manda
    if (u.searchParams.get('state') !== state) { responder(400, false); return }
    const r = lerRedirect(redirectUri + u.search, state, redirectUri)
    if (!r || (!r.ok && !u.searchParams.has('error'))) { responder(400, false); return }
    responder(200, r.ok)
    server.close() // o 1.o codigo valido fecha a porta ja; as ligacoes abertas acabam logo a seguir
    fim(r)
  })
  const limite = setTimeout(() => fim({ ok: false, erro: 'Facebook login timed out (5 min): nothing was connected' }), o.limiteMs ?? 5 * 60 * 1000)
  const fechar = (): void => {
    clearTimeout(limite)
    server.close()
    server.closeAllConnections()
  }
  try {
    const porta = await escutar(server, o.portas ?? PORTAS_LOOPBACK, o.aoEscutar)
    redirectUri = redirectLoopback(porta)
    await o.abrir(construirUrl(redirectUri))
  } catch (x) {
    fechar()
    return { ok: false, erro: `could not start the browser login: ${x instanceof Error ? x.message : String(x)}`.slice(0, 200), redirectUri }
  }
  const r = await resultado
  // deixa a pagina de resposta sair antes de fechar as ligacoes
  await new Promise((res) => setTimeout(res, 50))
  fechar()
  return { ...r, redirectUri }
}
