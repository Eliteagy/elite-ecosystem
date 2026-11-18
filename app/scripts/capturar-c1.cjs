// Captura so a JANELA (capturePage, dsf 1) de cada ecra da C1. userData numa pasta de rascunho: nunca toca na BD instalada.
// Uso: electron scripts/capturar-c1.cjs <pastaSaida>   (sem ELECTRON_RUN_AS_NODE)
const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const out = process.argv[2]
fs.mkdirSync(out, { recursive: true })
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.setPath('userData', path.join(out, '_userdata'))
const raizApp = path.resolve(__dirname, '..')
const orig = app.getAppPath.bind(app)
app.getAppPath = () => raizApp
void orig
require(path.join(raizApp, 'out', 'main', 'index.js'))
const dorme = (ms) => new Promise((r) => setTimeout(r, ms))
app.whenReady().then(async () => {
  let w
  while (!(w = BrowserWindow.getAllWindows()[0])) await dorme(200)
  w.setContentSize(1440, 900)
  await dorme(4000)
  const js = (c) => w.webContents.executeJavaScript(c)
  const clica = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(e)e.click();return !!e})()`)
  const foto = async (nome, espera = 2500) => {
    await dorme(espera)
    const img = await w.webContents.capturePage()
    fs.writeFileSync(path.join(out, nome + '.png'), img.toPNG())
    console.log('ok', nome, img.getSize().width + 'x' + img.getSize().height)
  }
  await clica('[data-go="review"]'); await foto('01-review', 4000)
  await js(`(()=>{const q=[...document.querySelectorAll('.qi')].find(b=>b.textContent.includes('VET_VEN'));if(q)q.click()})()`); await foto('11-review-vencedor', 2500)
  await clica('[data-v="d:nao"]'); await foto('02-review-rejeitar', 800)
  await clica('[data-go="ads"]:not([data-camp])'); await foto('03-ads', 4000)
  await clica('[data-go="templates"]'); await foto('04-templates', 4000)
  await clica('[data-go="winners"]'); await foto('05-winners', 2500)
  await clica('[data-go="brand"]'); await foto('06-brand', 2500)
  await clica('[data-go="scripts"]'); await foto('07-scripts', 2500)
  await clica('#wsBtn'); await foto('08-espacos-aberto', 600)
  const ids = await js(`[...document.querySelectorAll('[data-sp]')].map(b=>b.dataset.sp)`)
  console.log('espacos', ids.join(','))
  await clica('[data-sp]:last-of-type'); await js(`(()=>{const l=[...document.querySelectorAll('[data-sp]')];const e=l.find(b=>b.textContent.includes('Segundo'));if(e)e.click()})()`)
  await clica('[data-go="ads"]:not([data-camp])'); await foto('09-segundo-vazio', 2500)
  await clica('[data-go="review"]'); await foto('10-segundo-review-vazio', 1500)
  app.exit(0)
})
