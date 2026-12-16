// Capturas do ecrã IAs → Browser: página nova, uma página real e o histórico. userData em rascunho.
// Uso: electron scripts/capturar-browser.cjs <pastaSaida>  (sem ELECTRON_RUN_AS_NODE)
const { app, BrowserWindow, webContents } = require('electron')
setTimeout(() => { console.log('timeout'); app.exit(2) }, 170000)
const path = require('node:path')
const fs = require('node:fs')
const out = process.argv[2]
fs.mkdirSync(out, { recursive: true })
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.setPath('userData', path.join(out, '_userdata'))
const raizApp = path.resolve(__dirname, '..')
app.getAppPath = () => raizApp
require(path.join(raizApp, 'out', 'main', 'index.js'))
const dorme = (ms) => new Promise((r) => setTimeout(r, ms))
app.whenReady().then(async () => {
  let w
  while (!(w = BrowserWindow.getAllWindows()[0])) await dorme(200)
  w.setSize(1440, 900)
  await dorme(4000)
  const js = (c) => w.webContents.executeJavaScript(c)
  const foto = async (n) => fs.writeFileSync(path.join(out, n), (await w.webContents.capturePage()).toPNG())
  // abre o ecrã pelo mesmo caminho que a app usa ao arrancar (último ecrã guardado)
  await js(`localStorage.setItem('asai-tela', 'browser')`)
  w.webContents.reload()
  await dorme(5000)
  await foto('1-nova.png')
  const escrever = (sel, v) => js(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); const s = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; s.call(i, ${JSON.stringify(v)}); i.dispatchEvent(new Event('input', { bubbles: true })); i.form.requestSubmit(); return true })()`)
  console.log('url', await escrever('.br-busca input', 'example.com'))
  await dorme(6000)
  await foto('2-pagina.png')
  const vistas = webContents.getAllWebContents().filter((x) => x.getType() === 'webview')
  console.log('webviews', vistas.map((x) => [x.getURL(), x.getTitle(), x.getUserAgent().includes('Electron')]))
  console.log('prefs', await js(`(() => { const v = document.querySelector('webview.br-vista'); return v ? [v.getAttribute('partition'), v.getWebContentsId() > 0] : null })()`))
  console.log('aba', await js(`document.querySelector('.br-aba.on')?.textContent`))
  if (process.env.TESTAR_IA === '1') {
    await js(`[...document.querySelectorAll('.br-chips button')].find((b) => b.textContent === 'Resumir página').click()`)
    for (let i = 0; i < 90; i++) {
      await dorme(1000)
      if (await js(`document.querySelectorAll('.br-msg.ia').length > 0 && !document.querySelector('.br-pontos') && !document.querySelector('.br-env[aria-label="Parar"]')`)) break
    }
    console.log('ia', await js(`[...document.querySelectorAll('.br-msg.ia')].map((m) => m.className + ' | ' + m.textContent.slice(0, 300))`))
    await foto('2b-ia.png')
  }
  // nova aba + histórico na página inicial
  await js(`document.querySelector('.br-mais').click()`)
  await dorme(1500)
  await foto('3-historico.png')
  console.log('cartoes', await js(`document.querySelectorAll('.br-site').length`), 'miniatura', await js(`!!document.querySelector('.br-site img')`))
  app.exit(0)
})
