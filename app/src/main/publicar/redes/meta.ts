import { GRAPH } from '../oauth'
import { readFileSync } from 'node:fs'
import { falhou, lerJson, lerPedaco, mensagemErro, sondar, str, type Envio, type Publicador } from './comum'

const post = (token: string, params: Record<string, string>): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ ...params, access_token: token }).toString(),
})
const get = (token: string, caminho: string, fields: string): string => `${GRAPH}/${caminho}?${new URLSearchParams({ fields, access_token: token }).toString()}`

/** Envio direto do ficheiro para rupload.facebook.com (sem precisar de link público). */
async function enviarRupload(e: Parameters<Publicador>[0], url: string, rede: string): Promise<void> {
  e.progresso(5)
  // Corpo inteiro (com Content-Length): o rupload responde 400 a envios em stream (chunked).
  const b = await lerPedaco(e.caminho, 0, e.bytes)
  const r = await e.f(url, { method: 'POST', headers: { Authorization: `OAuth ${e.conta.token}`, offset: '0', file_size: String(b.length), 'Content-Type': 'application/octet-stream' }, body: new Uint8Array(b) })
  const d = await lerJson(r)
  if (!r.ok || d['success'] === false) throw falhou(rede, 'enviar vídeo', d, r.status, e.conta.token)
  e.progresso(100)
}

/** Instagram Reels: contentor resumable → upload do ficheiro → espera FINISHED → media_publish. */
export const publicarInstagram: Publicador = async (e) => {
  const ig = e.conta.alvo
  const c = await e.f(`${GRAPH}/${ig}/media`, post(e.conta.token, { media_type: 'REELS', upload_type: 'resumable', caption: e.texto.texto.slice(0, 2200), share_to_feed: String(e.opcoes.instagram?.tambemNoFeed ?? true), ...(e.thumb ? { thumb_offset: String(Math.round(e.thumb.tempoSeg * 1000)) } : {}) }))
  const cd = await lerJson(c)
  const contentor = str(cd['id'])
  const uri = str(cd['uri']) || `https://rupload.facebook.com/ig-api-upload/v21.0/${contentor}`
  if (!c.ok || !contentor) throw falhou('Instagram', 'criar reel', cd, c.status, e.conta.token)
  await enviarRupload(e, uri, 'Instagram')

  e.progresso(100, 'a_processar')
  await sondar(
    e,
    async () => {
      const r = await e.f(get(e.conta.token, contentor, 'status_code,status'))
      const d = await lerJson(r)
      const st = str(d['status_code'])
      if (st === 'FINISHED') return true
      if (st === 'ERROR' || st === 'EXPIRED') throw new Error(`Instagram recusou o vídeo: ${str(d['status']) || st}`)
      return null
    },
    { intervaloMs: 5000, maxTentativas: 120, erro: 'Instagram: o vídeo ficou a processar mais de 10 minutos.' },
  )
  const p = await e.f(`${GRAPH}/${ig}/media_publish`, post(e.conta.token, { creation_id: contentor }))
  const pd = await lerJson(p)
  const mediaId = str(pd['id'])
  if (!p.ok || !mediaId) throw falhou('Instagram', 'publicar', pd, p.status, e.conta.token)
  const l = await lerJson(await e.f(get(e.conta.token, mediaId, 'permalink')))
  return { link: str(l['permalink']) || 'https://www.instagram.com/' }
}

/** Facebook Reels na Página: start → rupload → finish (PUBLISHED, ou SCHEDULED com hora) → espera pronto. */
export const publicarFacebook: Publicador = async (e) => {
  const pagina = e.conta.alvo
  const s = await e.f(`${GRAPH}/${pagina}/video_reels`, post(e.conta.token, { upload_phase: 'start' }))
  const sd = await lerJson(s)
  const videoId = str(sd['video_id'])
  const url = str(sd['upload_url']) || `https://rupload.facebook.com/video-upload/v21.0/${videoId}`
  if (!s.ok || !videoId) throw falhou('Facebook', 'iniciar reel', sd, s.status, e.conta.token)
  await enviarRupload(e, url, 'Facebook')

  e.progresso(100, 'a_processar')
  const params: Record<string, string> = { upload_phase: 'finish', video_id: videoId, video_state: 'PUBLISHED', description: e.texto.texto.slice(0, 63206) }
  if (e.agendadoPara) {
    // agendado do lado do Facebook: sai à hora mesmo com o PC desligado
    params['video_state'] = 'SCHEDULED'
    params['scheduled_publish_time'] = String(Math.floor(Date.parse(e.agendadoPara) / 1000))
  }
  if (e.texto.titulo) params['title'] = e.texto.titulo.slice(0, 255)
  const f = await e.f(`${GRAPH}/${pagina}/video_reels`, post(e.conta.token, params))
  const fd = await lerJson(f)
  if (!f.ok || fd['success'] === false) throw falhou('Facebook', 'publicar reel', fd, f.status, e.conta.token)
  await sondar(
    e,
    async () => {
      const r = await e.f(get(e.conta.token, videoId, 'status'))
      const d = await lerJson(r)
      const st = (d['status'] ?? {}) as Record<string, Record<string, unknown> | string>
      if (st['video_status'] === 'error') throw new Error(`Facebook recusou o vídeo: ${str((st['processing_phase'] as Record<string, unknown>)?.['errors']) || 'erro no processamento'}`)
      const pub = (st['publishing_phase'] as Record<string, unknown>)?.['status']
      if (e.agendadoPara) return (st['processing_phase'] as Record<string, unknown>)?.['status'] === 'complete' || st['video_status'] === 'ready' ? true : null
      return pub === 'complete' || st['video_status'] === 'ready' ? true : null
    },
    { intervaloMs: 5000, maxTentativas: 120, erro: 'Facebook: o reel ficou a processar mais de 10 minutos. Vê na Página se saiu.' },
  )
  const aviso = e.thumb ? await thumbFacebook(e, videoId) : undefined
  return { link: `https://www.facebook.com/reel/${videoId}`, ...(aviso ? { aviso } : {}) }
}

/** Capa personalizada (9:16) do reel. Nunca faz falhar a publicação: devolve um aviso. */
async function thumbFacebook(e: Envio, videoId: string): Promise<string | undefined> {
  try {
    const fd = new FormData()
    fd.append('source', new Blob([new Uint8Array(readFileSync(e.thumb!.img9x16))], { type: 'image/jpeg' }), 'capa.jpg')
    fd.append('is_preferred', 'true')
    fd.append('access_token', e.conta.token)
    const r = await e.f(`${GRAPH}/${videoId}/thumbnails`, { method: 'POST', body: fd })
    return r.ok ? undefined : `Reel publicado, mas o Facebook não aceitou a capa: ${mensagemErro(await lerJson(r), r.status)}`
  } catch (x) {
    return `Reel publicado, mas a capa falhou: ${x instanceof Error ? x.message : String(x)}`
  }
}
