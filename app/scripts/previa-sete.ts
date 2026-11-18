// tsx scripts/previa-sete.ts <pasta-saida>: todos os criativos dos 7 templates redesenhados (feed e story), com o mesmo HTML do export, a medicao de layout e a de linhas.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { criativosSemente } from '../src/main/criativos/semente'
import { camposPorOmissao, DIMENSOES, MEDIR_JS, MEDIR_LINHAS_JS, modeloPorId } from '../src/shared/criativos/templates'

const saida = process.argv[2] ?? join(process.env.TEMP ?? '.', 'previa-sete')
mkdirSync(saida, { recursive: true })
const fotos: Record<string, string> = {}
const andar = (d: string, pre: string): void => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    if (e.isDirectory()) andar(join(d, e.name), `${pre}${e.name}/`)
    else if (/\.(jpe?g|png)$/i.test(e.name)) fotos[`${pre}${e.name}`] = `data:image/${/png$/i.test(e.name) ? 'png' : 'jpeg'};base64,${readFileSync(join(d, e.name)).toString('base64')}`
  }
}
andar(join(__dirname, '..', '..', 'imgs'), '')

const SETE = ['pergunta-seca', 'muro', 'cena', 'checklist-solucao', 'post-tweet', 'story-legendas', 'post-imagem']
const semente = criativosSemente()
const pedidos: Array<[string, 'feed' | 'story']> = semente.filter((s) => SETE.includes(s.modelo)).flatMap((s) => [[s.codigo, 'feed'], [s.codigo, 'story']] as Array<[string, 'feed' | 'story']>)
const itens = pedidos.map(([cod, formato]) => {
  const s = semente.find((x) => x.codigo === cod)!
  const m = modeloPorId(s.modelo)!
  const nome = `${cod}-${formato}`
  const file = join(saida, `${nome}.html`)
  writeFileSync(file, m.render({ ...camposPorOmissao(m), ...s.campos }, { formato, fotos }), 'utf8')
  return { id: nome, file, w: DIMENSOES[formato].w, h: DIMENSOES[formato].h, png: join(saida, `${nome}.png`) }
})
const man = join(saida, 'manifest.json')
writeFileSync(man, JSON.stringify({ out: join(saida, 'out.json'), medir: `(function(){var __name=function(f){return f};return ${MEDIR_JS}})()`, linhas: `(function(){var __name=function(f){return f};return ${MEDIR_LINHAS_JS}})()`, itens }))
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ELECTRON_RUN/i.test(k)))
// eslint-disable-next-line @typescript-eslint/no-require-imports
const r = spawnSync(require('electron') as unknown as string, [join(__dirname, 'medir-html.cjs'), man], { env, stdio: 'ignore', timeout: 170000 })
console.log('electron', r.status)
console.log(readFileSync(join(saida, 'out.json'), 'utf8'))
