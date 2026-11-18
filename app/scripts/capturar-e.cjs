// Capturas da janela (dsf 1) do ecra Spy (Fase E) + um "Recomendar" real de ponta a ponta na Biblioteca de Anuncios.
// userData e pasta de recomendacoes em rascunho (ADSCALE_REC_DIR). Uso: electron scripts/capturar-e.cjs <pastaSaida>  (sem ELECTRON_RUN_AS_NODE)
const { app, BrowserWindow, webContents } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const out = process.argv[2]
fs.mkdirSync(out, { recursive: true })
process.env.ADSCALE_REC_DIR = path.join(out, '_recomendacoes')
app.commandLine.appendSwitch('force-device-scale-factor', '1')
app.setPath('userData', path.join(out, '_userdata'))
const raizApp = path.resolve(__dirname, '..')
app.getAppPath = () => raizApp
require(path.join(raizApp, 'out', 'main', 'index.js'))
const dorme = (ms) => new Promise((r) => setTimeout(r, ms))
const PRIMEIRO = `(() => new Promise((res) => {
  const ID = /(library id|id da biblioteca|identifica[cç][aã]o da biblioteca)\\s*:?\\s*\\d+/gi;
  const els = [...document.querySelectorAll('div')].filter((d) => { const m = (d.innerText || '').match(ID); const r = d.getBoundingClientRect(); return m && m.length === 1 && r.height > 250 && r.width > 250 && r.width < innerWidth * 0.95; });
  if (!els.length) return res({ n: 0, body: (document.body.innerText || '').slice(0, 300) });
  const c = els.filter((d) => d.getBoundingClientRect().height >= 400).sort((a, b) => a.getBoundingClientRect().height - b.getBoundingClientRect().height)[0] || els[0]; c.scrollIntoView({ block: 'start' });
  setTimeout(() => { const r = c.getBoundingClientRect(); const x = Math.floor(r.left + r.width / 2); let y = null; for (let t = 60; t < innerHeight - 10; t += 10) { const e = document.elementFromPoint(x, t); if (e && c.contains(e)) { y = t; break; } } res({ n: els.length, x, y: y == null ? Math.floor(innerHeight * 0.7) : y, h: Math.floor(r.height) }); }, 900);
}))()`
app.whenReady().then(async () => {
  let w
  while (!(w = BrowserWindow.getAllWindows()[0])) await dorme(200)
  w.setContentSize(1440, 900)
  await dorme(4000)
  const js = (c) => w.webContents.executeJavaScript(c)
  const clica = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(e)e.click();return !!e})()`)
  const foto = async (nome, espera = 1000) => {
    await dorme(espera)
    const img = await w.webContents.capturePage()
    fs.writeFileSync(path.join(out, nome + '.png'), img.toPNG())
    console.log('ok', nome, img.getSize().width + 'x' + img.getSize().height)
  }
  const wvc = () => webContents.getAllWebContents().find((c) => c.getType() === 'webview')
  try {
    console.log('espaco-atual', await js(`document.querySelector('#wsBtn .nm').textContent`))
    console.log('nav-spy', await clica('[data-go="spy"]'))
    await dorme(2500)
    let wc
    for (let i = 0; i < 20 && !(wc = wvc()); i++) await dorme(500)
    console.log('webview-presente', !!wc, wc && wc.getURL().slice(0, 110))
    console.log('webview-particao-persist-spy', wc && wc.session === require('electron').session.fromPartition('persist:spy'))
    let card = null
    for (let i = 0; i < 12; i++) {
      await dorme(2500)
      card = await wc.executeJavaScript(PRIMEIRO)
      if (card && card.n > 0) break
    }
    console.log('cartao', JSON.stringify(card).slice(0, 300))
    await foto('01-explorar-biblioteca-real', 500)
    if (card && card.n > 0) {
      await clica('[data-spy-recomendar]')
      await dorme(700)
      console.log('modo-escolher', await js(`!!document.querySelector('[data-spy-pick]')`))
      wc.focus(); wc.sendInputEvent({ type: 'mouseMove', x: card.x, y: card.y })
      await dorme(500)
      await foto('02-hover-realce-cartao', 200)
      wc.sendInputEvent({ type: 'mouseDown', x: card.x, y: card.y, button: 'left', clickCount: 1 })
      wc.sendInputEvent({ type: 'mouseUp', x: card.x, y: card.y, button: 'left', clickCount: 1 })
      await dorme(2500)
      console.log('aviso-pos-clique', await js(`document.querySelector('[data-spy-aviso]')?.textContent || 'sem aviso'`), '| pick ainda:', await js(`!!document.querySelector('[data-spy-pick]')`), '| wc-escolher-ativo:', await wc.executeJavaScript('!!window.__asaiCancel'))
      console.log('formulario', await js(`JSON.stringify({anunciante: document.querySelector('[data-spy-anunciante]')?.value, dias: document.querySelector('[data-spy-dias]')?.innerText, preview: !!document.querySelector('[data-spy-preview]'), tipo: document.querySelector('[data-spy-tipo][aria-pressed=true]')?.dataset.spyTipo})`))
      await clica('[data-spy-estilo="Foto real + UI"]')
      await clica('[data-spy-estilo="Pergunta de dor"]')
      await js(`(()=>{const e=document.querySelector('[data-spy-nota]');const s=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;s.call(e,'Gosto da pergunta em grande por cima da foto. Testar para as vet.');e.dispatchEvent(new Event('input',{bubbles:true}))})()`)
      await foto('03-formulario-preenchido', 600)
      console.log('guardar', await clica('[data-spy-guardar]'))
      await dorme(1200)
      console.log('aviso', await js(`document.querySelector('[data-spy-aviso]')?.textContent`))
    }
    const pastas = fs.existsSync(process.env.ADSCALE_REC_DIR) ? fs.readdirSync(process.env.ADSCALE_REC_DIR) : []
    console.log('pastas-guardadas', JSON.stringify(pastas))
    for (const p of pastas) {
      const f = path.join(process.env.ADSCALE_REC_DIR, p, 'ref.png')
      console.log('ref.png', p, fs.existsSync(f) ? fs.statSync(f).size + ' bytes' : 'EM FALTA')
      if (fs.existsSync(f)) fs.copyFileSync(f, path.join(out, '04-ref-guardada.png'))
      console.log('meta.json', fs.readFileSync(path.join(process.env.ADSCALE_REC_DIR, p, 'meta.json'), 'utf8').replace(/\s+/g, ' ').slice(0, 400))
    }
    console.log('sidebar-spy', await js(`document.querySelector('[data-go="spy"]').innerText.replace(/\\n/g,' ')`))
    await clica('[data-spy-aba="recs"]')
    await foto('05-recomendacoes-tabela', 1000)
    console.log('linhas-recs', await js(`[...document.querySelectorAll('[data-spy-rec]')].map(r=>r.innerText.replace(/\\s+/g,' ').slice(0,160)).join(' || ')`))
    // mudar estado por clique
    await js(`(()=>{const e=document.querySelector('[data-spy-estado]');if(e){const s=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set;s.call(e,'a_analisar');e.dispatchEvent(new Event('change',{bubbles:true}))}})()`)
    await dorme(600)
    console.log('estado-apos', await js(`document.querySelector('[data-spy-rec]')?.dataset.spyRecEstado`), '| sidebar', await js(`document.querySelector('[data-go="spy"]').innerText.replace(/\\n/g,' ')`))
    await clica('[data-spy-aba="seguidos"]')
    await foto('06-anunciantes-que-segues', 800)
    console.log('seguidos', await js(`[...document.querySelectorAll('[data-spy-seg]')].map(r=>r.dataset.spySeg).join(', ')`))
    await clica('[data-spy-seg-abrir="Jobber"]')
    await dorme(14000)
    await foto('07-seguido-aberto-novos', 500)
    console.log('seg-info', await js(`document.querySelector('[data-spy-seg-info]')?.innerText`))
  } catch (e) {
    console.log('ERRO', e && e.stack)
  }
  app.exit(0)
})
