// Capturas da janela (dsf 1) do Copiloto + Custos (C3). userData em pasta de rascunho: nunca toca na BD instalada.
// Uso: electron scripts/capturar-c3.cjs <pastaSaida> [--sem-chamada]   (sem ELECTRON_RUN_AS_NODE)
// Faz UMA chamada real ao Claude (a sugestao "lista os 3 ultimos por validar") salvo --sem-chamada.
const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const out = process.argv[2]
const semChamada = process.argv.includes('--sem-chamada')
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
  w.setContentSize(1440, 900)
  await dorme(4000)
  const js = (c) => w.webContents.executeJavaScript(c)
  const clica = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(e)e.click();return !!e})()`)
  const foto = async (nome, espera = 1500) => {
    await dorme(espera)
    const img = await w.webContents.capturePage()
    fs.writeFileSync(path.join(out, nome + '.png'), img.toPNG())
    console.log('ok', nome, img.getSize().width + 'x' + img.getSize().height)
  }
  const emite = (e) => w.webContents.send('copiloto:evento', e)
  try {
    await clica('[data-go="review"]')
    await dorme(3000)
    console.log('abrir-copiloto', await clica('[data-cp-toggle]'))
    await dorme(1500)
    console.log('chips', await js(`[...document.querySelectorAll('[data-cp-chip]')].map(e=>e.dataset.cpChip+'='+e.textContent).join(' | ')`))
    console.log('modo', await js(`document.querySelector('[data-cp-mode][aria-pressed=true]').dataset.cpMode`))
    await foto('01-copiloto-review-chips', 800)

    // cartao de confirmacao do modo Ask (evento sintetico: so desenha; a logica real esta nos testes)
    emite({ tipo: 'confirmar', pedido: 99, id: 'demo-1', ferramenta: 'create_creative', resumo: 'Create ven-cor (feed) in Oficinas' })
    await foto('02-confirm-card-ask', 900)
    console.log('confirm-card', await js(`!!document.querySelector('[data-cp-confirm="demo-1"] [data-cp-ok]')`))

    // troca de modo com Shift+Tab (o mesmo evento de teclado do utilizador)
    await js(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}))`)
    await dorme(600)
    console.log('modo-apos-shift-tab', await js(`document.querySelector('[data-cp-mode][aria-pressed=true]').dataset.cpMode`))
    await foto('03-modo-accept-edits', 600)
    await js(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}))`)
    await js(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Tab',shiftKey:true,bubbles:true,cancelable:true}))`)
    await dorme(600)
    console.log('modo-de-volta', await js(`document.querySelector('[data-cp-mode][aria-pressed=true]').dataset.cpMode`))
    await js(`window.api.copiloto.confirmar('demo-1', false)`)
    await dorme(300)
    await js(`(()=>{const b=document.querySelectorAll('[data-cp-sug]');return b.length})()`)

    if (!semChamada) {
      const t0 = Date.now()
      console.log('chamada-real', await clica('[data-cp-sug]'))
      let feito = false
      while (Date.now() - t0 < 170000 && !feito) {
        await dorme(1500)
        feito = await js(`!!document.querySelector('[data-cp-cost]') && !document.querySelector('[data-cp-stop]')`)
      }
      console.log('chamada-segundos', ((Date.now() - t0) / 1000).toFixed(1), 'feito', feito)
      await foto('04-cartoes-apos-chamada', 1500)
      console.log('cartoes', await js(`document.querySelectorAll('[data-cp-card]').length + ' cartoes, ' + document.querySelectorAll('[data-cp-item]').length + ' itens; custo: ' + (document.querySelector('[data-cp-cost]')||{}).textContent`))
      // clicar num cartao abre o anuncio
      console.log('clica-item', await clica('[data-cp-item]'))
      await foto('05-item-aberto-no-review', 2500)
    }
    const r = await js(`window.api.custos.resumo()`)
    console.log('registo-ultimas', JSON.stringify(r.ultimas.slice(0, 3)))
    await clica('[data-cp-close]')
    await clica('[data-go="costs"]')
    await foto('06-custos', 2500)
  } catch (e) {
    console.log('ERRO', e && e.message)
  }
  app.exit(0)
})
