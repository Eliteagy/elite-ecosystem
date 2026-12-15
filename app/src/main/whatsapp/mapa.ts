// Leads novas do Google Maps: para cada pesquisa ("imobiliária" em "Almada"…) abre o Maps sem janela no Brave,
// lê os sítios e guarda os que têm telemóvel português (os únicos no WhatsApp). Devagar de propósito (um sítio
// de cada vez, pausas) e com limite, para o Google não bloquear. Se o Maps mudar ou bloquear, a ronda segue sem ele.
import { join } from 'node:path'
import { BRAVE } from './cliente'
import { ehTelemovelPt, normTelefone } from './telefone'
import type { Candidato, ProcurarMaps } from './tipos'

export const MAX_SITIOS_POR_PESQUISA = 25
export const MAX_RESULTADOS = 60

const dormir = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const entre = (a: number, b: number): number => a + Math.random() * (b - a)

/** Telemóvel a partir do data id do Maps ("phone:tel:+351…") ou do número mostrado. */
export function telefoneDoSitio(dataId: unknown, mostrado: unknown): string | null {
  const doId = normTelefone(String(dataId ?? '').replace(/^phone:tel:/, ''))
  if (doId && ehTelemovelPt(doId)) return doId
  const p = normTelefone(mostrado)
  return p && ehTelemovelPt(p) ? p : null
}

// Só o que se usa do Puppeteer (o pacote vem com o whatsapp-web.js).
interface Elemento {
  click(): Promise<void>
}
interface Pagina {
  setViewport(v: { width: number; height: number }): Promise<void>
  goto(url: string, o: Record<string, unknown>): Promise<unknown>
  $(sel: string): Promise<Elemento | null>
  waitForNavigation(o: Record<string, unknown>): Promise<unknown>
  waitForSelector(sel: string, o: Record<string, unknown>): Promise<unknown>
  evaluate<T>(f: () => T): Promise<T>
  $$eval<T>(sel: string, f: (els: Element[]) => T): Promise<T>
}
export interface BrowserMaps {
  newPage(): Promise<Pagina>
  close(): Promise<void>
}

interface Sitio {
  nome: string
  phoneId: string
  phoneShown: string
  site: string
  morada: string
  categoria: string
  rating: string
  reviews: string
}

export function criarProcuraMaps(o: { pastaPerfil: string; browser?: string; abrir?: () => Promise<BrowserMaps> }): ProcurarMaps {
  return async (pesquisas, { ignorar, max, log }) => {
    const out: Candidato[] = []
    if (!pesquisas.length) return out
    const limite = Math.min(max, MAX_RESULTADOS)
    let browser: BrowserMaps | null = null
    try {
      if (o.abrir) browser = await o.abrir()
      else {
        const mod = (await import('puppeteer')) as unknown as { default: { launch(x: Record<string, unknown>): Promise<BrowserMaps> } }
        browser = await mod.default.launch({ executablePath: o.browser ?? BRAVE, headless: true, userDataDir: join(o.pastaPerfil), args: ['--lang=pt-PT', '--no-first-run'] })
      }
      const page = await browser.newPage()
      await page.setViewport({ width: 1280, height: 900 })
      for (const q of pesquisas.slice(0, 20)) {
        if (out.length >= limite) break
        const consulta = `${q.categoria} ${q.cidade}`
        try {
          await page.goto(`https://www.google.com/maps/search/${encodeURIComponent(consulta)}?hl=pt-PT`, { waitUntil: 'domcontentloaded', timeout: 45_000 })
          // Consentimento de cookies (só a primeira vez; o perfil guarda a resposta).
          const consent = await page.$('form[action*="consent"] button, button[aria-label*="Aceitar"], button[aria-label*="Accept"]')
          if (consent) {
            await consent.click().catch(() => undefined)
            await page.waitForNavigation({ timeout: 15_000 }).catch(() => undefined)
          }
          await page.waitForSelector('div[role="feed"], h1', { timeout: 20_000 }).catch(() => undefined)
          for (let i = 0; i < 6; i++) {
            await page.evaluate(() => document.querySelector('div[role="feed"]')?.scrollBy(0, 2000))
            await dormir(entre(900, 1600))
          }
          const links = await page.$$eval('a[href*="/maps/place/"]', (as) => [...new Set(as.map((a) => (a as HTMLAnchorElement).href))])
          let visitados = 0
          for (const url of links.slice(0, 200)) {
            if (out.length >= limite || visitados >= MAX_SITIOS_POR_PESQUISA) break
            const chave = url.split('?')[0] ?? url
            if (ignorar.has(chave)) continue
            ignorar.add(chave)
            visitados++
            await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45_000 }).catch(() => undefined)
            await page.waitForSelector('h1', { timeout: 15_000 }).catch(() => undefined)
            await dormir(entre(1200, 2500))
            const sitio: Sitio = await page.evaluate(() => {
              const q = (s: string): Element | null => document.querySelector(s)
              const tel = q('button[data-item-id^="phone:tel:"]')
              return {
                nome: q('h1')?.textContent?.trim() ?? '',
                phoneId: tel?.getAttribute('data-item-id') ?? '',
                phoneShown: tel?.textContent ?? '',
                site: (q('a[data-item-id="authority"]') as HTMLAnchorElement | null)?.href ?? '',
                morada: q('button[data-item-id="address"]')?.textContent?.trim() ?? '',
                categoria: q('button.DkEaL')?.textContent?.trim() ?? '',
                rating: q('div.F7nice span[aria-hidden="true"]')?.textContent ?? '',
                reviews: (q('div.F7nice span[aria-label*="crítica"], div.F7nice span[aria-label*="review"]')?.getAttribute('aria-label') ?? '').replace(/\D/g, ''),
              }
            })
            const phone = telefoneDoSitio(sitio.phoneId, sitio.phoneShown)
            if (!phone || ignorar.has(phone) || !sitio.nome) continue
            ignorar.add(phone)
            const ctx = [
              `Tipo: ${(sitio.categoria || q.categoria).slice(0, 100)}`,
              sitio.morada && `Morada: ${sitio.morada.slice(0, 200)}`,
              sitio.rating && `Google: ${sitio.rating.slice(0, 10)}★${sitio.reviews ? ` (${sitio.reviews.slice(0, 10)} avaliações)` : ''}`,
              sitio.site ? `Site: ${sitio.site.slice(0, 200)}` : 'Sem site no Google',
            ].filter(Boolean)
            out.push({ phone, nome: '', empresa: sitio.nome.slice(0, 200), contexto: ctx.join(' · '), fonte: `Google Maps: ${consulta}`, url: chave.slice(0, 500) })
          }
        } catch (e) {
          log(`WhatsApp: Maps "${consulta}" falhou (${e instanceof Error ? e.message : String(e)})`)
        }
        await dormir(entre(3000, 6000))
      }
    } catch (e) {
      log(`WhatsApp: Maps indisponível (${e instanceof Error ? e.message : String(e)})`)
    } finally {
      await browser?.close().catch(() => undefined)
    }
    return out
  }
}
