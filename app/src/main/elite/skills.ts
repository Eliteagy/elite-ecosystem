import { readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { IpcMain } from 'electron'
import type { DetalheSkill, SkillCatalogo } from '../../shared/ia'

/**
 * Elite Ecosystem, IA → Skills (11/12/2026): procurar skills no catálogo público do skills.sh
 * (o mesmo que o `npx skills find` do repositório vercel-labs/skills usa). Só leitura: nada é
 * descarregado nem instalado. O conteúdo é de terceiros e chega ao ecrã como texto.
 */

const API = 'https://skills.sh/api/search'
const OFICIAIS = new Set(['vercel-labs', 'anthropics', 'microsoft', 'heygen-com', 'google', 'googleworkspace', 'openai', 'cloudflare', 'supabase', 'stripe', 'remotion-dev', 'expo', 'getsentry', 'coreyhaines31', 'trailofbits', 'obra'])
const PARTE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/
const CACHE_MS = 10 * 60_000
const cache = new Map<string, { t: number; v: unknown }>()

function emCache<T>(k: string): T | undefined {
  const c = cache.get(k)
  if (c && Date.now() - c.t < CACHE_MS) return c.v as T
  return undefined
}
function guardar<T>(k: string, v: T): T {
  if (cache.size > 300) cache.clear()
  cache.set(k, { t: Date.now(), v })
  return v
}

function instaladas(): Set<string> {
  try {
    return new Set(readdirSync(join(homedir(), '.claude', 'skills')).map((n) => n.toLowerCase()))
  } catch {
    return new Set()
  }
}

async function pedir(url: string, ms = 12_000): Promise<Response> {
  return fetch(url, { headers: { 'User-Agent': 'elite-ecosystem' }, signal: AbortSignal.timeout(ms) }).catch(() => {
    throw new Error('Sem ligação ao skills.sh. Verifica a internet.')
  })
}

export async function procurarSkills(q: unknown): Promise<SkillCatalogo[]> {
  const texto = (typeof q === 'string' ? q : '').replace(/\s+/g, ' ').trim().slice(0, 80)
  if (texto.length < 2) return []
  const chave = `q:${texto.toLowerCase()}`
  const c = emCache<SkillCatalogo[]>(chave)
  if (c) return c
  const r = await pedir(`${API}?q=${encodeURIComponent(texto)}&limit=60`)
  if (r.status === 429) throw new Error('O skills.sh pediu para esperar um pouco. Tenta daqui a um minuto.')
  if (!r.ok) throw new Error(`O skills.sh respondeu com erro ${r.status}.`)
  const j = (await r.json().catch(() => ({}))) as { skills?: Array<Record<string, unknown>> }
  const tenho = instaladas()
  // O catálogo repete a mesma skill em forks: fica a mais instalada de cada nome.
  const porNome = new Map<string, SkillCatalogo>()
  for (const s of j.skills ?? []) {
    const source = String(s['source'] ?? ''), skillId = String(s['skillId'] ?? '')
    const [dono, repo] = source.split('/')
    if (!dono || !repo || !PARTE.test(dono) || !PARTE.test(repo) || !PARTE.test(skillId)) continue
    const item: SkillCatalogo = {
      id: `${source}/${skillId}`,
      source,
      skillId,
      name: String(s['name'] ?? skillId).slice(0, 100),
      installs: Math.max(0, Number(s['installs']) || 0),
      oficial: OFICIAIS.has(dono.toLowerCase()),
      instalada: tenho.has(skillId.toLowerCase()),
    }
    const k = skillId.toLowerCase(), ja = porNome.get(k)
    if (!ja || (item.oficial && !ja.oficial) || (item.oficial === ja.oficial && item.installs > ja.installs)) porNome.set(k, item)
  }
  // Autores oficiais primeiro (o resto mantém a ordem de relevância do skills.sh): há forks com instalações inflacionadas.
  const lista = [...porNome.values()]
  const ordenada = [...lista.filter((s) => s.oficial), ...lista.filter((s) => !s.oficial)]
  return guardar(chave, ordenada.slice(0, 40))
}

function frontmatter(md: string): { descricao: string; corpo: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(md)
  if (!m) return { descricao: '', corpo: md }
  const d = /^description:\s*(.*(?:\n[ \t]+.*)*)/m.exec(m[1] ?? '')
  const descricao = (d?.[1] ?? '').replace(/\n[ \t]+/g, ' ').replace(/^["'>|-]\s*|["']$/g, '').trim()
  return { descricao, corpo: md.slice(m[0].length) }
}

export async function detalheSkill(id: unknown): Promise<DetalheSkill> {
  const partes = typeof id === 'string' ? id.split('/') : []
  if (partes.length !== 3 || !partes.every((p) => PARTE.test(p))) throw new Error('Skill inválida.')
  const [dono, repo, skill] = partes as [string, string, string]
  const chave = `d:${id}`
  const c = emCache<DetalheSkill>(chave)
  if (c) return c
  const base = `https://raw.githubusercontent.com/${dono}/${repo}/HEAD`
  let md = ''
  for (const p of [`skills/${skill}/SKILL.md`, `${skill}/SKILL.md`, `.claude/skills/${skill}/SKILL.md`, 'SKILL.md']) {
    const r = await pedir(`${base}/${p}`, 8_000).catch(() => null)
    if (r?.ok) { md = (await r.text()).slice(0, 60_000); break }
  }
  let { descricao, corpo } = frontmatter(md)
  if (!descricao) {
    // Repo com outra estrutura: a descrição curta vem da página do skills.sh.
    const r = await pedir(`https://skills.sh/${dono}/${repo}/${skill}`, 8_000).catch(() => null)
    const html = r?.ok ? await r.text() : ''
    const m = /<meta name="description" content="([^"]*)"/.exec(html)
    descricao = (m?.[1] ?? '').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, '&')
  }
  return guardar(chave, {
    id: `${dono}/${repo}/${skill}`,
    descricao: descricao.slice(0, 1200),
    corpo: corpo.trim().slice(0, 40_000),
    urlSkillsSh: `https://skills.sh/${dono}/${repo}/${skill}`,
    urlGithub: `https://github.com/${dono}/${repo}`,
    comando: `npx skills add ${dono}/${repo}@${skill}`,
  })
}

export function registarSkills(ipcMain: IpcMain): void {
  ipcMain.handle('skills:procurar', (_e, q: unknown) => procurarSkills(q))
  ipcMain.handle('skills:detalhe', (_e, id: unknown) => detalheSkill(id))
}
