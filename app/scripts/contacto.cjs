// node scripts/contacto.cjs <saida.png> <png1> <png2> ...   Folha de contacto (5 colunas) dos PNG exportados.
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const [saida, ...pngs] = process.argv.slice(2)
if (!saida || !pngs.length) throw new Error('uso: contacto.cjs <saida.png> <png...>')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'adscale-contacto-'))
const COL = 5
const W = 400
const GAP = 16
const lado = (p) => {
  const b = fs.readFileSync(p)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
}
// altura de cada linha = a maior miniatura dessa linha
const linhas = []
for (let i = 0; i < pngs.length; i += COL) linhas.push(pngs.slice(i, i + COL))
const alturas = linhas.map((l) => Math.max(...l.map((p) => Math.round((lado(p).h * W) / lado(p).w))))
const H = alturas.reduce((a, b) => a + b, 0) + GAP * (linhas.length + 1)
const TW = COL * W + GAP * (COL + 1)
const html = `<!doctype html><meta charset="utf-8"><body style="margin:0;background:#0E0F11"><div class="ad" style="width:${TW}px;height:${H}px;padding:${GAP}px;display:flex;flex-direction:column;gap:${GAP}px;box-sizing:border-box">${linhas
  .map((l) => `<div style="display:flex;gap:${GAP}px;align-items:flex-start">${l.map((p) => `<img src="file:///${p.replace(/\\/g, '/')}" style="width:${W}px;display:block;border-radius:6px">`).join('')}</div>`)
  .join('')}</div></body>`
const file = path.join(dir, 'contacto.html')
fs.writeFileSync(file, html)
const man = path.join(dir, 'manifest.json')
fs.writeFileSync(man, JSON.stringify({ out: path.join(dir, 'out.json'), medir: '[]', itens: [{ id: 'contacto', file, w: TW, h: H, png: path.resolve(saida) }] }))
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^ELECTRON_RUN/i.test(k)))
const r = spawnSync(require('electron'), [path.join(__dirname, 'medir-html.cjs'), man], { env, stdio: 'ignore', timeout: 120000 })
console.log('electron', r.status, '->', path.resolve(saida))
