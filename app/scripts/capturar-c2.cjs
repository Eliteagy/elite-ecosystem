// Capturas da janela (dsf 1) do Create (C2). userData em pasta de rascunho: nunca toca na BD instalada.
// Uso: electron scripts/capturar-c2.cjs <pastaSaida>   (sem ELECTRON_RUN_AS_NODE)
const { app, BrowserWindow } = require('electron')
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
  w.setContentSize(1440, 900)
  await dorme(4000)
  const js = (c) => w.webContents.executeJavaScript(c)
  const clica = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(e)e.click();return !!e})()`)
  const foto = async (nome, espera = 1800) => {
    await dorme(espera)
    const img = await w.webContents.capturePage()
    fs.writeFileSync(path.join(out, nome + '.png'), img.toPNG())
    console.log('ok', nome, img.getSize().width + 'x' + img.getSize().height)
  }
  try {
    await clica('[data-go="create"]')
    await dorme(3000)
    console.log('picker', await js(`document.querySelectorAll('[data-tpl]').length`))
    await foto('00-picker', 4000)
    console.log('abrir', await clica('[data-tpl^="ven-"]'))
    await foto('01-create-vencedor', 3500)
    // seleciona o 1.o bloco com data-campo (mousedown dentro do iframe) -> edicao + barra
    console.log('bloco', await js(`(()=>{const d=document.querySelector('iframe.cz-fr').contentDocument;const e=d.querySelector('[data-campo]');if(!e)return null;e.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));return e.dataset.campo})()`))
    await foto('02-bloco-selecionado-barra', 1500)
    // frase do dono e marcacao
    await js(`(()=>{const d=document.querySelector('iframe.cz-fr').contentDocument;d.execCommand('selectAll')})()`); await clica('[data-mk="ac"]'); await js(`(()=>{const d=document.querySelector('iframe.cz-fr').contentDocument;d.getSelection().collapseToEnd();d.execCommand('insertText',false,' agora')})()`); await foto('02b-wysiwyg-a-escrever', 1200)
    // mover: pointerdown no grip, pointermove, captura a meio do arrasto
    const mv = await js(`(()=>{const h=document.querySelector('.hnd.mv');if(!h)return null;const r=h.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;h.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerId:1}));window.dispatchEvent(new PointerEvent('pointermove',{clientX:x+30,clientY:y+60,pointerId:1}));return [x,y]})()`)
    console.log('mover', JSON.stringify(mv))
    await foto('03-bloco-a-mover', 800)
    await js(`window.dispatchEvent(new PointerEvent('pointerup',{pointerId:1}))`)
    await dorme(800)
    // medir: nenhum [data-campo] fora do quadro
    await dorme(1200)
    console.log('fora-do-quadro', await js(`(()=>{const d=document.querySelector('iframe.cz-fr').contentDocument;const H=d.documentElement.clientHeight,W=d.documentElement.clientWidth;return [...d.querySelectorAll('[data-campo]')].filter(e=>{const r=e.getBoundingClientRect();return r.left<-1||r.top<-1||r.right>W+1||r.bottom>H+1}).length})()`))
    await clica('[data-fmt="story"]'); await dorme(1200)
    await clica('[data-act="safe"]')
    await foto('04-story-zonas-seguras', 2500)
    await clica('[data-act="safe"]'); await clica('[data-fmt="feed"]'); await dorme(800)
    await clica('[data-act="ig"]')
    await foto('05-ver-no-instagram', 2500)
    await js(`(()=>{const x=document.querySelector('.cz-x');if(x)x.click()})()`)
    await dorme(500)
    await clica('[data-act="tpl"]'); await dorme(400)
    await clica('[data-act="tpl-ok"]')
    await foto('06-template-guardado-aviso', 1500)
    await clica('[data-go="templates"]')
    await foto('07-templates-teus', 4000)
    await clica('[data-meu]')
    await foto('08-reabre-template-meu', 3500)
  } catch (e) {
    console.log('ERRO', e && e.message)
  }
  app.exit(0)
})
