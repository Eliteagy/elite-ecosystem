import { falhou, lerJson, lerPedaco, sondar, str, type Publicador } from './comum'

const API = 'https://open.tiktokapis.com/v2'
const MB = 1024 * 1024
export const PEDACO_TT = 10 * MB

/** Regras do TikTok: pedaços de 5-64 MB; o último leva o resto (até 128 MB); abaixo de 5 MB vai num só. */
export function planoPedacos(bytes: number, pedaco = PEDACO_TT): { tamanho: number; total: number } {
  if (bytes <= pedaco) return { tamanho: bytes, total: 1 }
  return { tamanho: pedaco, total: Math.floor(bytes / pedaco) }
}

/** Content Posting API v2 (Direct Post). Sem auditoria da app, o TikTok só deixa publicar em privado (SELF_ONLY). */
export const publicarTiktok: Publicador = async (e) => {
  const o = e.opcoes.tiktok ?? { privacidade: 'PUBLIC_TO_EVERYONE', semComentarios: false, semDueto: false, semStitch: false }
  if (!o.privacidade) throw new Error('TikTok: escolhe quem pode ver o vídeo antes de publicar.')
  if (o.comercial && !o.tuaMarca && !o.deMarca) throw new Error('TikTok: indica se o conteúdo comercial é sobre a tua marca ou de marca.')
  const h = { Authorization: `Bearer ${e.conta.token}`, 'Content-Type': 'application/json; charset=UTF-8' }

  const ci = await e.f(`${API}/post/publish/creator_info/query/`, { method: 'POST', headers: h, body: '{}' })
  const cd = await lerJson(ci)
  if (!ci.ok) throw falhou('TikTok', 'info da conta', cd, ci.status, e.conta.token)
  const opcoes = ((cd['data'] as Record<string, unknown>)?.['privacy_level_options'] as string[]) ?? []
  let privacidade: string = o.privacidade
  let aviso: string | undefined
  if (opcoes.length && !opcoes.includes(privacidade)) {
    privacidade = opcoes.includes('SELF_ONLY') ? 'SELF_ONLY' : opcoes[0]!
    aviso = 'O TikTok só deixou publicar em privado (a app ainda não foi auditada pelo TikTok).'
  }

  const { tamanho, total } = planoPedacos(e.bytes)
  const iniciar = (priv: string): Promise<Response> =>
    e.f(`${API}/post/publish/video/init/`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({
        post_info: { title: e.texto.texto.slice(0, 2200), privacy_level: priv, disable_comment: o.semComentarios, disable_duet: o.semDueto, disable_stitch: o.semStitch, brand_organic_toggle: !!(o.comercial && o.tuaMarca), brand_content_toggle: !!(o.comercial && o.deMarca), ...(e.thumb ? { video_cover_timestamp_ms: Math.round(e.thumb.tempoSeg * 1000) } : {}) },
        source_info: { source: 'FILE_UPLOAD', video_size: e.bytes, chunk_size: tamanho, total_chunk_count: total },
      }),
    })
  let ini = await iniciar(privacidade)
  let id = await lerJson(ini)
  // App sem auditoria: o TikTok recusa tudo o que não seja SELF_ONLY, mesmo que o creator_info ofereça PUBLIC.
  const codigo = str(((id['error'] ?? {}) as Record<string, unknown>)['code'])
  if (!ini.ok && privacidade !== 'SELF_ONLY' && (codigo.startsWith('unaudited') || /integration guidelines/i.test(JSON.stringify(id)))) {
    privacidade = 'SELF_ONLY'
    aviso = 'O TikTok só deixou publicar em privado (a app ainda não foi auditada pelo TikTok).'
    ini = await iniciar(privacidade)
    id = await lerJson(ini)
  }
  const dados = (id['data'] ?? {}) as Record<string, unknown>
  const uploadUrl = str(dados['upload_url'])
  const publishId = str(dados['publish_id'])
  if (!ini.ok || !uploadUrl || !publishId) throw falhou('TikTok', 'iniciar publicação', id, ini.status, e.conta.token)

  for (let i = 0; i < total; i++) {
    const inicio = i * tamanho
    const fim = i === total - 1 ? e.bytes : inicio + tamanho
    const b = await lerPedaco(e.caminho, inicio, fim - inicio)
    const r = await e.f(uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(b.length), 'Content-Range': `bytes ${inicio}-${fim - 1}/${e.bytes}` }, body: new Uint8Array(b) })
    if (!r.ok && r.status !== 206) throw falhou('TikTok', `enviar pedaço ${i + 1}/${total}`, await lerJson(r), r.status, e.conta.token)
    e.progresso(Math.round(((i + 1) / total) * 100))
  }

  e.progresso(100, 'a_processar')
  const postId = await sondar(
    e,
    async () => {
      const r = await e.f(`${API}/post/publish/status/fetch/`, { method: 'POST', headers: h, body: JSON.stringify({ publish_id: publishId }) })
      const d = await lerJson(r)
      if (!r.ok) throw falhou('TikTok', 'estado da publicação', d, r.status, e.conta.token)
      const st = (d['data'] ?? {}) as Record<string, unknown>
      const estado = str(st['status'])
      if (estado === 'FAILED') throw new Error(`TikTok recusou o vídeo: ${str(st['fail_reason']) || 'sem motivo'}`)
      if (estado === 'PUBLISH_COMPLETE') return str((st['publicaly_available_post_id'] as unknown[])?.[0]) || ''
      if (estado === 'SEND_TO_USER_INBOX') return ''
      return null
    },
    { intervaloMs: 5000, maxTentativas: 120, erro: 'TikTok: o vídeo ficou a processar mais de 10 minutos. Vê no TikTok se saiu.' },
  )
  return { link: postId ? `https://www.tiktok.com/@/video/${postId}` : 'https://www.tiktok.com/tiktokstudio/content', ...(aviso ? { aviso } : {}) }
}
