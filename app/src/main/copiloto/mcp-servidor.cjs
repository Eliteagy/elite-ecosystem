// Servidor MCP (stdio) fino do Copiloto. Corre com o Node do Electron (ELECTRON_RUN_AS_NODE=1), tambem empacotado.
// Nao decide nada: reencaminha tools/list e tools/call para a ponte loopback da app (token por sessao).
'use strict'
const URL_BASE = process.env.ADSCALE_PONTE_URL
const TOKEN = process.env.ADSCALE_PONTE_TOKEN
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')
const cab = { 'content-type': 'application/json', authorization: 'Bearer ' + TOKEN }

async function ponte(caminho, corpo) {
  const r = await fetch(URL_BASE + caminho, corpo === undefined ? { headers: cab } : { method: 'POST', headers: cab, body: JSON.stringify(corpo) })
  if (!r.ok) throw new Error('bridge ' + r.status)
  return r.json()
}

function paraMcp(r) {
  if (r.status === 'ok') return { content: [{ type: 'text', text: typeof r.resultado === 'string' ? r.resultado : JSON.stringify(r.resultado) }] }
  if (r.status === 'needs_confirmation')
    return { content: [{ type: 'text', text: 'needs_confirmation: waiting for o dono to approve in the chat card (' + r.resumo + '). Do not call more tools; tell him and end your turn.' }] }
  return { isError: true, content: [{ type: 'text', text: (r.status === 'refused' ? 'refused: ' + r.motivo : 'error: ' + r.erro) }] }
}

async function tratar(m) {
  const id = m.id
  if (m.method === 'initialize')
    return out({ jsonrpc: '2.0', id, result: { protocolVersion: (m.params && m.params.protocolVersion) || '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'adscale', version: '1' } } })
  if (m.method === 'tools/list') {
    const t = await ponte('/tools')
    return out({ jsonrpc: '2.0', id, result: { tools: t.tools } })
  }
  if (m.method === 'tools/call') {
    const p = m.params || {}
    let r
    try {
      r = await ponte('/call', { nome: p.name, args: p.arguments || {} })
    } catch (e) {
      r = { status: 'error', erro: String(e && e.message) }
    }
    return out({ jsonrpc: '2.0', id, result: paraMcp(r) })
  }
  if (id !== undefined && id !== null) out({ jsonrpc: '2.0', id, error: { code: -32601, message: 'method not found' } })
}

let buf = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (d) => {
  buf += d
  let i
  while ((i = buf.indexOf('\n')) >= 0) {
    const l = buf.slice(0, i).trim()
    buf = buf.slice(i + 1)
    if (!l) continue
    let m
    try {
      m = JSON.parse(l)
    } catch {
      continue
    }
    tratar(m).catch((e) => m.id !== undefined && out({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: String(e && e.message) } }))
  }
})
process.stdin.on('end', () => process.exit(0))
