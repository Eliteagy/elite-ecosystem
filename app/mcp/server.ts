import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import * as crm from './crm'
import * as downloads from './downloads'
import * as inbox from './inbox'

/**
 * Elite Ecosystem MCP server (stdio). Lets Claude use the Ecosystem's CRM, Inbox and video downloader
 * without opening the app. Same data and folders as the app. Secrets stay in this process.
 */
const server = new McpServer({ name: 'elite-ecosystem', version: '0.1.0' })

const texto = (v: unknown) => ({ content: [{ type: 'text' as const, text: typeof v === 'string' ? v : JSON.stringify(v, null, 1) }] })
const seguro = <A,>(f: (a: A) => Promise<unknown>) => async (a: A) => {
  try {
    return texto(await f(a))
  } catch (e) {
    return { ...texto(e instanceof Error ? e.message : String(e)), isError: true }
  }
}

server.registerTool(
  'crm_leads',
  {
    description: 'CRM da Elite Agency: lista leads do site/email (mais recentes primeiro). Pesquisa por nome, email, telefone ou empresa.',
    inputSchema: { pesquisa: z.string().max(100).optional(), limite: z.number().int().min(1).max(100).optional() },
    annotations: { readOnlyHint: true },
  },
  seguro((a) => crm.leads(a)),
)

server.registerTool(
  'crm_clientes',
  {
    description: 'CRM da Elite Agency: lista clientes/pipeline (estado, valor e avença em cêntimos, renovação). Pesquisa por nome, email, telefone ou empresa.',
    inputSchema: { pesquisa: z.string().max(100).optional(), status: z.enum(crm.ESTADOS_CLIENTE).optional(), limite: z.number().int().min(1).max(100).optional() },
    annotations: { readOnlyHint: true },
  },
  seguro((a) => crm.clientes(a)),
)

server.registerTool(
  'inbox_conversas',
  {
    description: 'Inbox da Elite Ecosystem (Libredesk: email e WhatsApp): conversas mais recentes, com o último texto. Estado: open, replied, resolved, closed, snoozed.',
    inputSchema: { estado: z.string().max(20).optional(), limite: z.number().int().min(1).max(50).optional() },
    annotations: { readOnlyHint: true },
  },
  seguro((a) => inbox.conversas(a)),
)

server.registerTool(
  'inbox_mensagens',
  {
    description: 'Inbox: mensagens de uma conversa (uuid de inbox_conversas), em texto simples.',
    inputSchema: { uuid: z.string().uuid() },
    annotations: { readOnlyHint: true },
  },
  seguro((a) => inbox.mensagens(a.uuid)),
)

server.registerTool(
  'inbox_responder',
  {
    description: 'Inbox: ENVIA uma resposta ao contacto (email ou WhatsApp, conforme a conversa), ou com nota=true deixa só uma nota interna. Confirmar o texto com o Gui antes de enviar.',
    inputSchema: { uuid: z.string().uuid(), texto: z.string().min(1).max(10_000), nota: z.boolean().optional() },
    annotations: { destructiveHint: false, openWorldHint: true },
  },
  seguro(async (a) => {
    await inbox.responder(a.uuid, a.texto, a.nota === true)
    return a.nota ? 'Nota interna guardada.' : 'Resposta enviada.'
  }),
)

server.registerTool(
  'descarregar_video',
  {
    description: 'Descarrega um vídeo (YouTube, Instagram, TikTok, etc.) para a pasta de vídeos das redes da Ecosystem, como o ecrã Descarregar. Devolve o caminho do ficheiro.',
    inputSchema: { url: z.string().url().max(2000), qualidade: z.enum(['max', '2160', '1440', '1080', '720', '480', '360', 'mp3']).optional() },
  },
  seguro((a) => downloads.descarregar(a.url, downloads.qualidade(a.qualidade))),
)

server.registerTool(
  'downloads_recentes',
  {
    description: 'Lista os ficheiros mais recentes da pasta de vídeos descarregados (caminho, MB, data).',
    inputSchema: { limite: z.number().int().min(1).max(100).optional() },
    annotations: { readOnlyHint: true },
  },
  seguro(async (a) => downloads.recentes(a.limite ?? 20)),
)

const fechar = async () => {
  await crm.fecharCrm()
  process.exit(0)
}
process.on('SIGINT', fechar)
process.on('SIGTERM', fechar)
server.connect(new StdioServerTransport()).catch((e: unknown) => {
  process.stderr.write(`elite-ecosystem MCP: ${e instanceof Error ? e.message : String(e)}\n`)
  process.exit(1)
})
