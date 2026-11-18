// Previa em desenvolvimento: tsx scripts/previa-estilos.ts <pasta-saida> [fotos]
// Renderiza o exemplo vet de cada estilo (mesmo HTML do export) para PNG exactos, e uma folha de contacto.
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { criativosSemente } from '../src/main/criativos/semente'
import { camposPorOmissao, DIMENSOES, MEDIR_JS, MODELOS } from '../src/shared/criativos/templates'

const saida = process.argv[2] ?? join(process.env.TEMP ?? '.', 'previa-estilos')
mkdirSync(saida, { recursive: true })
const imgs = join(__dirname, '..', '..', 'imgs')
const fotos: Record<string, string> = {}
const andar = (d: string, pre: string): void => {
  for (const e of readdirSync(join(d), { withFileTypes: true })) {
    if (e.isDirectory()) andar(join(d, e.name), `${pre}${e.name}/`)
    else if (/\.(jpe?g|png)$/i.test(e.name)) fotos[`${pre}${e.name}`] = `data:image/${/png$/i.test(e.name) ? 'png' : 'jpeg'};base64,${readFileSync(join(d, e.name)).toString('base64')}`
  }
}
andar(imgs, '')

const itens: Array<{ id: string; file: string; w: number; h: number; png: string }> = []
if (process.argv[3] === 'fotos') {
  const html = `<body style="margin:0"><div class="ad" style="background:#111;display:grid;grid-template-columns:repeat(5,1fr);gap:6px;width:1500px">${Object.keys(fotos)
    .map((f) => `<div style="position:relative"><img src="${fotos[f]}" style="width:100%;height:520px;object-fit:cover;display:block"><b style="position:absolute;left:6px;top:6px;background:#fff;font:700 22px sans-serif;padding:2px 8px">${f}</b></div>`)
    .join('')}</div></body>`
  writeFileSync(join(saida, 'fotos.html'), html)
  itens.push({ id: 'fotos', file: join(saida, 'fotos.html'), w: 1500, h: 1600, png: join(saida, 'fotos.png') })
} else {
  const semente = criativosSemente().filter((s) => s.nicho === 'vet')
  for (const m of MODELOS) {
    const s = semente.find((x) => x.modelo === m.id)!
    const html = m.render({ ...camposPorOmissao(m), ...s.campos }, { formato: s.formato, fotos })
    const file = join(saida, `${m.id}.html`)
    writeFileSync(file, html)
    itens.push({ id: m.id, file, w: DIMENSOES[s.formato].w, h: DIMENSOES[s.formato].h, png: join(saida, `${m.id}.png`) })
  }
}
const man = join(saida, 'manifest.json')
writeFileSync(man, JSON.stringify({ out: join(saida, 'out.json'), medir: '[]', itens }))
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ELECTRON_RUN/i.test(k)))
// eslint-disable-next-line @typescript-eslint/no-require-imports
const r = spawnSync(require('electron') as unknown as string, [join(__dirname, 'medir-html.cjs'), man], { env, stdio: 'ignore', timeout: 170000 })
console.log('electron', r.status)
console.log(readFileSync(join(saida, 'out.json'), 'utf8'))
