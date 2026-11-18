// Corre DENTRO do Electron: electron scripts/medir-html.cjs <manifest.json>
// manifest = { out: "resultado.json", medir: "<js>", itens: [{ id, file, w, h, png? }] }. Para cada pagina: mede o layout
// e, se `png`, grava a captura exacta w x h (dsf 1). Escreve o resultado em `out` (stdout do Electron nao e fiavel no Windows).
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')

const manifesto = process.argv[process.argv.length - 1]
const man = JSON.parse(fs.readFileSync(manifesto, 'utf8'))
const log = (t) => fs.appendFileSync(man.out + '.log', t + '\n')

process.on('uncaughtException', (e) => {
  log('uncaught ' + e.stack)
  app.exit(2)
})

log('start'); app.whenReady().then(async () => {
  log('ready')
  const res = []
  try {
    // janela-ancora viva: destruir a ultima janela derruba o processo de GPU (UnknownVizError)
    const ancora = new BrowserWindow({ show: false, width: 100, height: 100 })
    await ancora.loadURL('about:blank')
    for (const it of man.itens) {
      const win = new BrowserWindow({ show: false, width: it.w, height: it.h, useContentSize: true, frame: false, webPreferences: { sandbox: true, offscreen: true, backgroundThrottling: false } })
      try {
        log('load ' + it.id); await win.loadFile(it.file); log('loaded')
        const problemas = await win.webContents.executeJavaScript(
          `document.fonts.ready.then(() => Promise.all([...document.images].map((i) => i.decode().catch(() => 0)))).then(() => [...${man.medir}, ...${man.linhas || '[]'}])`,
        )
        if (it.png) {
          await new Promise((r) => setTimeout(r, 150))
          const dbg = win.webContents.debugger
          dbg.attach('1.3')
          await dbg.sendCommand('Emulation.setDeviceMetricsOverride', { width: it.w, height: it.h, deviceScaleFactor: 1, mobile: false })
          const shot = await dbg.sendCommand('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: it.w, height: it.h, scale: 1 } })
          dbg.detach()
          log('shot ' + it.id)
          fs.writeFileSync(it.png, Buffer.from(shot.data, 'base64'))
        }
        res.push({ id: it.id, problemas })
      } catch (e) {
        res.push({ id: it.id, problemas: ['erro: ' + String(e)] })
      } finally {
        win.destroy()
      }
    }
  } catch (e) {
    log('falhou ' + (e && e.stack))
  }
  fs.writeFileSync(man.out, JSON.stringify(res))
  app.exit(0)
})
