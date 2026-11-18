// Validacao do dono pelo Telegram (VALIDACAO.md §5, §7). Corre com tsx (Node), nunca por dentro da app.
//
//   npx tsx scripts/telegram-validacao.ts enviar <espaco> --bd <db> [--max 10] [--codigos VET_VEN,VET_EST_A] [--dry] [--lote <json>] [--saida <pasta>]
//       --codigos = so os criativos cujo codigo comeca por um destes prefixos.
//       Renderiza ate 10 criativos "por validar" (mesmo HTML do export, via Electron), grava o mapa de numeracao em
//       telegram/lote-validacao.json e manda o album numerado + legenda com os codigos (telegram/tg-fotos.cjs).
//       --dry = renderiza e grava o lote mas NAO envia nada.
//   npx tsx scripts/telegram-validacao.ts ler [--bd <db>] [--lote <json>] [--updates <json>]
//       Le o getUpdates SEM offset (como tg-updates.cjs), apanha as linhas "ADS:" do dono posteriores ao lote e
//       grava os veredictos pela MESMA funcao do dominio (origem 'telegram'). So grava com --bd explicito;
//       sem --bd e um ensaio (mostra o que gravaria). Linha ambigua = pergunta, nada gravado.
//       --updates <json> = usa um getUpdates guardado em vez da rede (testes).
//   npx tsx scripts/telegram-validacao.ts aprender --bd <db> [--saida <md>]
//       Gera cerebro/conhecimento/validacoes.md a partir da BD.
//
// BD instalada: %APPDATA%\AdscaleAI\adscaleai.db (so se passa a mao, com --bd). O token nunca e impresso.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { SqliteRepo } from '../src/main/db/sqlite'
import { lerLinhasTelegram } from '../src/shared/validacao-telegram'
import { camposPorOmissao, DIMENSOES, fotosUsadas, MEDIR_JS, MEDIR_LINHAS_JS, modeloPorId } from '../src/shared/criativos/templates'
import type { Criativo } from '../src/shared/tipos'

const ADS = resolve(__dirname, '..', '..')
const LOTE_PADRAO = join(ADS, 'telegram', 'lote-validacao.json')
const APRENDER_PADRAO = join(ADS, 'cerebro', 'conhecimento', 'validacoes.md')
const SEGREDOS = process.env.TELEGRAM_SECRETS ?? join(ADS, '.secrets', 'telegram.json')
const IMGS = join(ADS, 'imgs')

interface Lote {
  enviadoEm: number
  espaco: string
  espacoId: number
  mapa: Record<string, string>
  itens: Array<{ numero: number; codigo: string; criativoId: number; formato: string; png: string }>
  processados: number[]
}

const argv = process.argv.slice(2)
const modo = argv[0]
const flag = (n: string): string | undefined => {
  const i = argv.indexOf(`--${n}`)
  return i >= 0 ? argv[i + 1] : undefined
}
const tem = (n: string): boolean => argv.includes(`--${n}`)
const sai = (msg: string, code = 1): never => {
  console.error(msg)
  process.exit(code)
}
const abrir = (bd: string): SqliteRepo => {
  if (!existsSync(bd)) sai(`BD nao existe: ${bd}`)
  const r = new SqliteRepo(bd)
  r.migrar()
  return r
}

function fotosDe(c: Criativo): Record<string, string> {
  const m = modeloPorId(c.modelo)
  if (!m) throw new Error(`unknown template ${c.modelo}`)
  const out: Record<string, string> = {}
  for (const nome of fotosUsadas(m, c.campos)) {
    const p = join(IMGS, nome)
    if (!existsSync(p)) continue
    out[nome] = `data:image/${/png$/i.test(nome) ? 'png' : 'jpeg'};base64,${readFileSync(p).toString('base64')}`
  }
  return out
}

function renderizar(cs: Criativo[], pasta: string): Record<number, { png: string; problemas: string[] }> {
  mkdirSync(pasta, { recursive: true })
  const itens = cs.map((c) => {
    const m = modeloPorId(c.modelo)!
    const nome = c.codigo.replace(/[^A-Za-z0-9_-]/g, '_')
    const file = join(pasta, `${nome}.html`)
    writeFileSync(file, m.render({ ...camposPorOmissao(m), ...c.campos }, { formato: c.formato, fotos: fotosDe(c) }), 'utf8')
    return { id: String(c.id), file, w: DIMENSOES[c.formato].w, h: DIMENSOES[c.formato].h, png: join(pasta, `${nome}.png`) }
  })
  const man = join(pasta, 'manifest.json')
  const out = join(pasta, 'out.json')
  writeFileSync(
    man,
    JSON.stringify({ out, medir: `(function(){var __name=function(f){return f};return ${MEDIR_JS}})()`, linhas: `(function(){var __name=function(f){return f};return ${MEDIR_LINHAS_JS}})()`, itens }),
  )
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ELECTRON_RUN/i.test(k)))
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const r = spawnSync(require('electron') as unknown as string, [join(__dirname, 'medir-html.cjs'), man], { env, stdio: 'ignore', timeout: 170000 })
  if (r.status !== 0 || !existsSync(out)) sai(`render falhou (electron ${String(r.status)})`)
  const res = JSON.parse(readFileSync(out, 'utf8')) as Array<{ id: string; problemas: string[] }>
  const mapa: Record<number, { png: string; problemas: string[] }> = {}
  for (const it of itens) mapa[Number(it.id)] = { png: it.png, problemas: res.find((x) => x.id === it.id)?.problemas ?? ['sem resultado'] }
  return mapa
}

function enviar(): void {
  const nomeEsp = argv[1]
  const bd = flag('bd')
  if (!nomeEsp || nomeEsp.startsWith('--')) sai('uso: enviar <espaco> --bd <db> [--max 10] [--dry]')
  if (!bd) sai('enviar precisa de --bd <caminho> explicito (a BD instalada e %APPDATA%\\AdscaleAI\\adscaleai.db)')
  const repo = abrir(bd as string)
  const slug = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  const esp = repo.listarEspacos().find((e) => slug(e.nome) === slug(nomeEsp as string) || slug(e.sigla) === slug(nomeEsp as string))
  if (!esp) sai(`espaco desconhecido: ${nomeEsp} (tenho: ${repo.listarEspacos().map((e) => e.nome).join(', ')})`)
  const max = Math.min(Math.max(Number(flag('max') ?? 10) || 10, 1), 10)
  const so = (flag('codigos') ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  const fila = repo.filaValidacao({ espacoId: esp!.id }).filter((c) => so.length === 0 || so.some((p) => c.codigo.startsWith(p))).slice(0, max)
  if (fila.length === 0) sai(`nada por validar em ${esp!.nome}`, 0)
  const pasta = flag('saida') ?? mkdtempSync(join(tmpdir(), 'adscale-validacao-'))
  const render = renderizar(fila, pasta)
  const maus = fila.filter((c) => (render[c.id]?.problemas ?? ['?']).length > 0)
  if (maus.length) sai(`layout com problemas, nao envio: ${maus.map((c) => `${c.codigo}: ${render[c.id]!.problemas.join('; ')}`).join(' | ')}`)

  const itens = fila.map((c, i) => ({ numero: i + 1, codigo: c.codigo, criativoId: c.id, formato: c.formato, png: render[c.id]!.png }))
  const lote: Lote = { enviadoEm: Math.floor(Date.now() / 1000), espaco: esp!.nome, espacoId: esp!.id, mapa: Object.fromEntries(itens.map((i) => [String(i.numero), i.codigo])), itens, processados: [] }
  const legenda = [
    `Validação (${esp!.sigla}): ${itens.length} anúncios por validar`,
    ...itens.map((i) => `${i.numero} ${i.codigo} (${i.formato})`),
    '',
    'Responde com UMA linha por anúncio:',
    'ADS: 1 ok  (aprova tudo)',
    'ADS: 2 c✗ não sou eu',
    'ADS: 3 i✗ fraca  (ideia morta)',
    'ADS: 4 d✗ ilegível, c✗ abstracta',
    'i ideia · e estrutura · c copy · d design · x criatividade · r realismo',
  ].join('\n')
  const loteFicheiro = flag('lote') ?? LOTE_PADRAO
  if (tem('dry')) {
    mkdirSync(join(loteFicheiro, '..'), { recursive: true })
    writeFileSync(loteFicheiro, JSON.stringify(lote, null, 2), 'utf8')
    console.log(`DRY: ${itens.length} PNG em ${pasta}; lote em ${loteFicheiro}; nada enviado\n${legenda}`)
    return
  }
  const r = spawnSync(process.execPath, [join(ADS, 'telegram', 'tg-fotos.cjs'), legenda, ...itens.map((i) => i.png)], { stdio: 'inherit', timeout: 120000 })
  if (r.status !== 0) sai(`envio falhou (tg-fotos.cjs saiu com ${String(r.status)}); lote nao gravado`)
  mkdirSync(join(loteFicheiro, '..'), { recursive: true })
  writeFileSync(loteFicheiro, JSON.stringify(lote, null, 2), 'utf8')
  console.log(`lote gravado em ${loteFicheiro}`)
}

interface Msg { message_id: number; date: number; text?: string; chat?: { id: number | string } }
interface Update { update_id: number; message?: Msg; edited_message?: Msg }

async function obterUpdates(): Promise<{ updates: Update[]; chatId: string | null }> {
  const f = flag('updates')
  if (f) {
    const j = JSON.parse(readFileSync(f, 'utf8')) as { result?: Update[] } | Update[]
    return { updates: Array.isArray(j) ? j : (j.result ?? []), chatId: null }
  }
  const t = (JSON.parse(readFileSync(SEGREDOS, 'utf8')) as { telegram?: { botToken?: string; chatId?: string | number } }).telegram ?? {}
  if (!t.botToken || !t.chatId) sai('sem token/chatId')
  // SEM offset: nao confirma updates, a app DigitalHQ continua a recebe-los.
  const r = await fetch(`https://api.telegram.org/bot${t.botToken}/getUpdates?timeout=0&limit=100`)
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; result?: Update[]; description?: string; error_code?: number }
  if (!j.ok) sai(`getUpdates falhou: ${j.error_code ?? r.status} ${j.description ?? ''}`, 2)
  return { updates: j.result ?? [], chatId: String(t.chatId) }
}

async function ler(): Promise<void> {
  const loteFicheiro = flag('lote') ?? LOTE_PADRAO
  if (!existsSync(loteFicheiro)) sai(`sem lote em ${loteFicheiro}; corre primeiro "enviar"`)
  const lote = JSON.parse(readFileSync(loteFicheiro, 'utf8')) as Lote
  lote.processados ??= []
  const bd = flag('bd')
  const { updates, chatId } = await obterUpdates()
  const msgs = updates
    .map((u) => u.message ?? u.edited_message)
    .filter((m): m is Msg => !!m && (chatId === null || String(m.chat?.id) === chatId) && m.date >= lote.enviadoEm && /^\s*ADS\s*:/i.test(m.text ?? ''))
    .filter((m) => !lote.processados.includes(m.message_id))
  console.log(`lote ${lote.espaco} (${Object.keys(lote.mapa).length} anuncios); mensagens ADS novas: ${msgs.length}${bd ? '' : '  [ENSAIO: sem --bd nada e gravado]'}`)
  const repo = bd ? abrir(bd) : null
  const perguntas: string[] = []
  for (const m of msgs) {
    const r = lerLinhasTelegram(m.text ?? '', lote.mapa)
    perguntas.push(...r.perguntas)
    const porCodigo = new Map<string, typeof r.veredictos>()
    for (const v of r.veredictos) porCodigo.set(v.codigo, [...(porCodigo.get(v.codigo) ?? []), v])
    for (const [codigo, vs] of porCodigo) {
      const resumo = vs.map((v) => `${v.dimensao}${v.veredicto === 'ok' ? '✓' : '✗ ' + (v.motivo ?? '')}`).join(', ')
      if (!repo) {
        console.log(`  (ensaio) ${codigo}: ${resumo}`)
        continue
      }
      const c = repo.listarCriativos(lote.espacoId).find((x) => x.codigo === codigo)
      if (!c) {
        perguntas.push(`${codigo}: não encontro este anúncio na BD`)
        continue
      }
      let estado = ''
      for (const v of vs) estado = repo.registarVeredicto({ criativoId: c.id, dimensao: v.dimensao, veredicto: v.veredicto, motivo: v.motivo ?? null, origem: 'telegram' }).estado
      console.log(`  gravado ${codigo}: ${resumo} -> ${estado}`)
    }
    lote.processados.push(m.message_id)
  }
  if (repo) {
    writeFileSync(loteFicheiro, JSON.stringify(lote, null, 2), 'utf8')
    repo.fechar()
  }
  for (const q of perguntas) console.log(`PERGUNTA: ${q}`)
  if (msgs.length === 0) console.log('(nada novo)')
}

function aprender(): void {
  const bd = flag('bd')
  if (!bd) sai('aprender precisa de --bd <caminho>')
  const repo = abrir(bd as string)
  const saida = flag('saida') ?? APRENDER_PADRAO
  repo.escreverAprendizagem(saida)
  repo.fechar()
  console.log(`escrito ${saida} (${readdirSync(join(saida, '..')).length} ficheiros na pasta)`)
}

if (modo === 'enviar') enviar()
else if (modo === 'ler') void ler()
else if (modo === 'aprender') aprender()
else sai('uso: telegram-validacao.ts enviar <espaco> --bd <db> [--dry] | ler [--bd <db>] [--updates <json>] | aprender --bd <db> [--saida <md>]')
