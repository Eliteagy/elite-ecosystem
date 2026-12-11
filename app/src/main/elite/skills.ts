import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import type { IpcMain } from 'electron'
import { eDepartamentoPredio, sugerirDepartamento } from '../../shared/ia'
import type { DepartamentoPredio, DetalheSkill, PreparacaoSkill, ResultadoInstalar, SkillCatalogo } from '../../shared/ia'
const AGENT_FLOOR = 'http://127.0.0.1:4317'   // mesmo endereço que elite/ia.ts (sem importar electron aqui)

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

// ── Instalar (11/12/2026, pedido do Gui) ────────────────────────────────────────────────────
// Regra do Gui: uma skill nova vai para a pasta do pacote e é copiada para ~/.claude/skills.
// Os ficheiros vêm do GitHub para a memória, são verificados e só são escritos depois do "Instalar"
// no ecrã de confirmação. Nunca se corre nada do que vem na skill.

const PACOTE = process.env.ELITE_SKILLS_PACOTE ?? join(homedir(), 'projects', 'Claude outputs', 'Edicao Video Claude', 'skills')
const LOCAL = process.env.ELITE_SKILLS_LOCAL ?? join(homedir(), '.claude', 'skills')
const MAX_FICHEIROS = 150
const MAX_BYTES = 15 * 1024 * 1024
const BINARIOS = /\.(exe|dll|msi|scr|com|sys|bin|so|dylib|jar|apk|lnk)$/i
const SCRIPTS = /\.(ps1|psm1|bat|cmd|sh|bash|zsh|py|js|mjs|cjs|ts|vbs|rb|pl)$/i
const TEXTO = /\.(md|txt|json|ya?ml|toml|ps1|psm1|bat|cmd|sh|bash|zsh|py|js|mjs|cjs|ts|tsx|jsx|vbs|rb|pl|html|css|csv|xml|ini|cfg)$/i
const SEG_OK = /^[^<>:"|?*\\\x00-\x1f]{1,120}$/
const SUSPEITOS: Array<[RegExp, string]> = [
  [/\b(curl|wget)\b[^\n]*\|\s*(ba|z)?sh\b/i, 'descarrega e corre um script da internet (curl | sh)'],
  [/\b(Invoke-Expression|iex)\b|\bInvoke-WebRequest\b[^\n]*\|\s*iex/i, 'corre código PowerShell vindo de texto ou da internet'],
  [/\brm\s+-rf\s+(\/|~|\$HOME)|Remove-Item[^\n]*-Recurse[^\n]*(C:\\|\$env:USERPROFILE|~)/i, 'apaga pastas inteiras'],
  [/base64\s+(-d|--decode)|FromBase64String/i, 'descodifica conteúdo escondido em base64'],
  [/(\.ssh[\\/]|id_rsa|\.aws[\\/]credentials|Login Data|Cookies\b|wallet\.dat)/i, 'mexe em chaves, cookies ou credenciais'],
  [/\b(nc|ncat|netcat)\s+-[el]|reverse.?shell/i, 'abre uma ligação remota ao PC'],
  [/(ignore|disregard)\s+(all\s+)?(previous|prior)\s+instructions/i, 'tenta mudar as instruções do Claude (prompt injection)'],
]

interface Preparada { info: PreparacaoSkill; dados: Array<{ caminho: string; conteudo: Buffer }>; t: number }
const preparadas = new Map<string, Preparada>()

function partesDe(id: unknown): [string, string, string] {
  const p = typeof id === 'string' ? id.split('/') : []
  if (p.length !== 3 || !p.every((x) => PARTE.test(x))) throw new Error('Skill inválida.')
  return p as [string, string, string]
}

async function arvore(dono: string, repo: string): Promise<Array<{ path: string; type: string; mode: string; size?: number }>> {
  const r = await pedir(`https://api.github.com/repos/${dono}/${repo}/git/trees/HEAD?recursive=1`)
  if (r.status === 403 || r.status === 429) throw new Error('O GitHub limitou os pedidos (60 por hora sem conta). Tenta daqui a pouco.')
  if (!r.ok) throw new Error(`Não consegui ler o repositório no GitHub (erro ${r.status}).`)
  const j = (await r.json()) as { tree?: Array<{ path: string; type: string; mode: string; size?: number }>; truncated?: boolean }
  return j.tree ?? []
}

export async function prepararSkill(id: unknown): Promise<PreparacaoSkill> {
  const [dono, repo, skill] = partesDe(id)
  const chave = `${dono}/${repo}/${skill}`
  const c = preparadas.get(chave)
  if (c && Date.now() - c.t < CACHE_MS) return c.info
  const tree = await arvore(dono, repo)
  const blobs = new Set(tree.filter((e) => e.type === 'blob').map((e) => e.path))
  const candidatos = [`skills/${skill}`, skill, `.claude/skills/${skill}`, `plugins/${skill}`]
  let pasta = candidatos.find((d) => blobs.has(`${d}/SKILL.md`))
  if (pasta === undefined) pasta = [...blobs].find((p) => p.endsWith(`/${skill}/SKILL.md`))?.slice(0, -'/SKILL.md'.length)
  if (pasta === undefined && blobs.has('SKILL.md')) pasta = ''
  if (pasta === undefined) throw new Error('Não encontrei o SKILL.md desta skill no repositório.')
  const pre = pasta ? `${pasta}/` : ''
  const entradas = tree.filter((e) => e.type === 'blob' && e.path.startsWith(pre) && !e.path.slice(pre.length).startsWith('.git/'))
  const destinos = [join(PACOTE, skill), join(LOCAL, skill)]
  const avisos: string[] = []
  let bloqueio: string | null = null
  if (destinos.some((d) => existsSync(d))) bloqueio = 'Já tens uma skill com este nome. Não a substituo.'
  if (entradas.length > MAX_FICHEIROS) bloqueio = `Tem ${entradas.length} ficheiros (máximo ${MAX_FICHEIROS}).`
  const total = entradas.reduce((a, e) => a + (e.size ?? 0), 0)
  if (total > MAX_BYTES) bloqueio = `Ocupa ${(total / 1048576).toFixed(1)} MB (máximo 15 MB).`
  const ficheiros: PreparacaoSkill['ficheiros'] = []
  for (const e of entradas) {
    const rel = e.path.slice(pre.length)
    if (!rel.split('/').every((s) => SEG_OK.test(s) && s !== '..' && s !== '.')) { bloqueio = `Nome de ficheiro inseguro: ${rel.slice(0, 80)}`; continue }
    if (e.mode === '120000') { avisos.push(`${rel}: atalho (symlink), não é copiado`); continue }
    if (BINARIOS.test(rel)) bloqueio = `Traz um programa (${rel}). Por segurança não instalo skills com executáveis.`
    else if (SCRIPTS.test(rel)) avisos.push(`${rel}: script (só corre se tu ou o Claude o mandarem correr)`)
    ficheiros.push({ caminho: rel, bytes: e.size ?? 0 })
  }
  const dados: Preparada['dados'] = []
  if (!bloqueio) {
    for (const f of ficheiros) {
      const url = `https://raw.githubusercontent.com/${dono}/${repo}/HEAD/${(pre + f.caminho).split('/').map(encodeURIComponent).join('/')}`
      const r = await pedir(url, 15_000)
      if (!r.ok) throw new Error(`Falhou a descarregar ${f.caminho} (erro ${r.status}).`)
      const conteudo = Buffer.from(await r.arrayBuffer())
      if (TEXTO.test(f.caminho) || f.caminho === 'SKILL.md') {
        const t = conteudo.toString('utf8')
        for (const [re, oque] of SUSPEITOS) if (re.test(t)) avisos.push(`${f.caminho}: ${oque}`)
      }
      dados.push({ caminho: f.caminho, conteudo })
    }
  }
  const md = dados.find((f) => f.caminho === 'SKILL.md')?.conteudo.toString('utf8') ?? ''
  const departamento = sugerirDepartamento(skill, frontmatter(md).descricao)
  const info: PreparacaoSkill = { id: chave, nome: skill, ficheiros, bytes: total, avisos: [...new Set(avisos)].slice(0, 40), bloqueio, destinos, departamento }
  if (preparadas.size > 30) preparadas.clear()
  preparadas.set(chave, { info, dados, t: Date.now() })
  return info
}

function escrever(base: string, dados: Preparada['dados']): void {
  const raiz = resolve(base)
  for (const f of dados) {
    const alvo = resolve(raiz, ...f.caminho.split('/'))
    if (!alvo.startsWith(raiz + sep)) throw new Error(`Caminho fora da pasta: ${f.caminho}`)
    mkdirSync(dirname(alvo), { recursive: true })
    writeFileSync(alvo, f.conteudo)
  }
}

// Prédio do Agent Floor: a skill instalada ganha um boneco no escritório "<Dept> Instaladas".
// Com o Agent Floor desligado, o pedido fica nesta fila e ele senta-a quando arrancar.
const FILA_PREDIO = process.env.ELITE_SKILLS_FILA ?? join(homedir(), '.agent-floor', 'skills-por-sentar.json')

export function porNaFila(skill: string, dept: DepartamentoPredio, ficheiro = FILA_PREDIO): void {
  let fila: Array<{ skill: string; dept: string }> = []
  try { fila = JSON.parse(readFileSync(ficheiro, 'utf8')) } catch { /* sem fila */ }
  if (!Array.isArray(fila)) fila = []
  if (!fila.some((f) => f?.skill === skill)) fila.push({ skill, dept })
  mkdirSync(dirname(ficheiro), { recursive: true })
  writeFileSync(ficheiro, JSON.stringify(fila.slice(-200), null, 2))
}

export async function sentarNoPredio(skill: string, dept: DepartamentoPredio, base = AGENT_FLOOR): Promise<ResultadoInstalar['predio']> {
  try {
    const r = await fetch(`${base}/skill/seat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skill, dept }),
      signal: AbortSignal.timeout(5000),
    })
    const j = (await r.json().catch(() => ({}))) as { already?: boolean; error?: string }
    if (r.ok) return { estado: j.already ? 'ja_estava' : 'sentada', departamento: dept }
    if (r.status === 404) { porNaFila(skill, dept); return { estado: 'na_fila', departamento: dept } }  // Agent Floor antigo, sem a rota
    return { estado: 'na_fila', departamento: dept, erro: j.error ?? `erro ${r.status}` }
  } catch {
    porNaFila(skill, dept)
    return { estado: 'na_fila', departamento: dept }
  }
}

export async function instalarSkill(id: unknown, departamento?: unknown): Promise<ResultadoInstalar> {
  const [dono, repo, skill] = partesDe(id)
  const p = preparadas.get(`${dono}/${repo}/${skill}`)
  if (!p || Date.now() - p.t > CACHE_MS) throw new Error('Abre outra vez a confirmação: a verificação expirou.')
  if (p.info.bloqueio) throw new Error(p.info.bloqueio)
  const dept: DepartamentoPredio = eDepartamentoPredio(departamento) ? departamento : p.info.departamento
  const [noPacote, noClaude] = p.info.destinos as [string, string]
  if (existsSync(noPacote) || existsSync(noClaude)) throw new Error('Já tens uma skill com este nome. Não a substituo.')
  // 1) pasta do pacote (escreve numa pasta temporária e só no fim muda o nome)
  const tmp = join(PACOTE, `.a-instalar-${skill}-${Date.now()}`)
  try {
    escrever(tmp, p.dados)
    renameSync(tmp, noPacote)
  } catch (e) {
    rmSync(tmp, { recursive: true, force: true })
    throw e
  }
  // 2) cópia para ~/.claude/skills
  mkdirSync(LOCAL, { recursive: true })
  cpSync(noPacote, noClaude, { recursive: true, errorOnExist: true, force: false })
  preparadas.delete(`${dono}/${repo}/${skill}`)
  for (const k of [...cache.keys()]) if (k.startsWith('q:')) cache.delete(k)   // o "Já tens" muda
  // 3) prédio do Agent Floor
  const predio = await sentarNoPredio(skill, dept)
  return { ok: true, destinos: [noPacote, noClaude], predio }
}

export function registarSkills(ipcMain: IpcMain): void {
  ipcMain.handle('skills:preparar', (_e, id: unknown) => prepararSkill(id))
  ipcMain.handle('skills:instalar', (_e, id: unknown, departamento: unknown) => instalarSkill(id, departamento))
  ipcMain.handle('skills:procurar', (_e, q: unknown) => procurarSkills(q))
  ipcMain.handle('skills:detalhe', (_e, id: unknown) => detalheSkill(id))
}
