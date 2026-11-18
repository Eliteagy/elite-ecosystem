// Capturas da janela (dsf 1) do ecra Ligacoes (Fase F). userData em pasta de rascunho; Graph em modo FIXTURE: zero rede.
// Uso: electron scripts/capturar-f.cjs <pastaSaida>   (sem ELECTRON_RUN_AS_NODE)
const { app, BrowserWindow } = require('electron')
const path = require('node:path')
const fs = require('node:fs')
const out = process.argv[2]
fs.mkdirSync(out, { recursive: true })
process.env.ADSCALE_META_FIXTURE = '1'
app.commandLine.appendSwitch('force-device-scale-factor', '1')
const dados = path.join(out, '_userdata')
app.setPath('userData', dados)
const raizApp = path.resolve(__dirname, '..')
app.getAppPath = () => raizApp
require(path.join(raizApp, 'out', 'main', 'index.js'))
const TOKEN = 'demo-token-not-real'
const dorme = (ms) => new Promise((r) => setTimeout(r, ms))
app.whenReady().then(async () => {
  let w
  while (!(w = BrowserWindow.getAllWindows()[0])) await dorme(200)
  w.setContentSize(1440, 900)
  await dorme(4000)
  const js = (c) => w.webContents.executeJavaScript(c)
  const clica = (sel) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(e)e.click();return !!e})()`)
  const foto = async (nome, espera = 1200) => {
    await dorme(espera)
    const img = await w.webContents.capturePage()
    fs.writeFileSync(path.join(out, nome + '.png'), img.toPNG())
    console.log('ok', nome, img.getSize().width + 'x' + img.getSize().height)
  }
  const escreve = (sel, v) => js(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(e,${JSON.stringify(v)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`)
  try {
    console.log('espaco-atual', await js(`document.querySelector('#wsBtn .nm').textContent`))
    console.log('nav-ligacoes', await clica('[data-go="links"]'))
    await foto('01-ligacoes-LR-preenchida', 1500)
    console.log('linhas', await js(`[...document.querySelectorAll('[data-lk-row]')].map(r=>r.dataset.lkRow+': '+[...r.querySelectorAll('td')].slice(1,8).map(t=>t.textContent).join(' | ')).join('\\n')`))
    console.log('fases', await js(`[...document.querySelectorAll('[data-lk-phase]')].map(r=>r.dataset.lkPhase+'='+r.dataset.lkPhaseState).join(' ')`))
    console.log('tipo-do-campo-token', await js(`document.querySelector('[data-lk-token]').type`))

    // Segundo: vazia
    await clica('[data-lk-open="Espaço Segundo"]')
    await foto('02-ligacoes-Segundo-vazia', 800)
    console.log('segundo-ids', await js(`[...document.querySelectorAll('[data-lk-id]')].map(i=>i.dataset.lkId+'='+JSON.stringify(i.value)).join(' ')`))
    await clica('[data-lk-open="Espaço Terceiro"]')
    console.log('terceiro-estado', await js(`document.querySelector('[data-lk-row="Espaço Terceiro"] [data-lk-state]').dataset.lkState`))

    // LR: colar a chave (de demonstracao), testar, ler
    await clica('[data-lk-open="Espaço Exemplo"]')
    await dorme(500)
    await escreve('[data-lk-token]', TOKEN)
    await foto('03-token-colado-campo-oculto', 500)
    await clica('[data-lk-save]')
    await dorme(800)
    console.log('apos-guardar', await js(`document.querySelector('[data-lk-aviso]').textContent + ' | campo=' + JSON.stringify(document.querySelector('[data-lk-token]').value)`))
    await clica('[data-lk-test]')
    await dorme(1500)
    console.log('resultado-teste', await js(`document.querySelector('[data-lk-result]').innerText.replace(/\\n/g,' / ')`))
    await foto('04-teste-de-ligacao', 600)
    await clica('[data-lk-read]')
    await dorme(1500)
    console.log('resultado-leitura', await js(`document.querySelector('[data-lk-readres]').innerText`))
    await foto('05-ler-agora', 600)

    // Review: criativo com "Na Meta"
    await clica('[data-go="review"]')
    await dorme(2500)
    const nQ = await js(`(()=>{const q=[...document.querySelectorAll('.qi')].find(e=>e.textContent.includes('VET_EST_E1')&&!e.textContent.includes('E10'));if(q){q.click();return true}return false})()`)
    console.log('abrir-VET_EST_E1-na-fila', nQ)
    await dorme(800)
    console.log('na-meta', await js(`(()=>{const d=document.querySelector('[data-rev-meta]');return d? d.dataset.revMeta+': '+d.innerText.replace(/\\n/g,' / '):'sem bloco'})()`))
    await foto('06-review-na-meta', 800)

    // provas do cofre: a chave nao esta na resposta do IPC nem em nenhum ficheiro do userData
    const ipc = JSON.stringify(await js(`Promise.all([window.api.meta.ligacoes(), window.api.meta.metricas(1), window.api.meta.modo()])`))
    console.log('ipc-contem-token', ipc.includes(TOKEN), '| ipc-tem-temChave', ipc.includes('"temChave":true'))
    let achados = 0, ficheiros = 0
    const varre = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) varre(p); else { ficheiros++; try { if (fs.readFileSync(p).includes(Buffer.from(TOKEN))) { achados++; console.log('ACHADO em', p) } } catch (x) { console.log('nao-lido', p, x.code) } } } }
    varre(dados)
    console.log('userData: ficheiros varridos', ficheiros, '| com a chave em claro', achados)
  } catch (e) {
    console.log('ERRO', e && e.message)
  }
  app.exit(0)
})
