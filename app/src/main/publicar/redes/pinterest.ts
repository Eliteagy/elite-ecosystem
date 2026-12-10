import { openAsBlob } from 'node:fs'
import { basename } from 'node:path'
import { PINTEREST } from '../oauth'
import { falhou, lerJson, sondar, str, type Publicador } from './comum'

/** Pinterest API v5: regista o media → upload multipart para o S3 deles → espera "succeeded" → cria o Pin no board. */
export const publicarPinterest: Publicador = async (e) => {
  const auth = { Authorization: `Bearer ${e.conta.token}` }
  const m = await e.f(`${PINTEREST}/media`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ media_type: 'video' }) })
  const md = await lerJson(m)
  const mediaId = str(md['media_id'])
  const uploadUrl = str(md['upload_url'])
  if (!m.ok || !mediaId || !/^https:\/\//.test(uploadUrl)) throw falhou('Pinterest', 'registar vídeo', md, m.status, e.conta.token)

  e.progresso(5)
  const corpo = new FormData()
  for (const [k, v] of Object.entries((md['upload_parameters'] ?? {}) as Record<string, unknown>)) corpo.append(k, str(v))
  corpo.append('file', await openAsBlob(e.caminho), basename(e.caminho))
  // o URL de upload é pré-assinado: sem o token do Pinterest
  const u = await e.f(uploadUrl, { method: 'POST', body: corpo })
  if (!u.ok) throw falhou('Pinterest', 'enviar vídeo', await lerJson(u), u.status, e.conta.token)
  e.progresso(100)

  e.progresso(100, 'a_processar')
  await sondar(
    e,
    async () => {
      const r = await e.f(`${PINTEREST}/media/${encodeURIComponent(mediaId)}`, { headers: auth })
      const d = await lerJson(r)
      const st = str(d['status'])
      if (st === 'succeeded') return true
      if (st === 'failed') throw new Error('Pinterest recusou o vídeo (falhou o processamento).')
      return null
    },
    { intervaloMs: 5000, maxTentativas: 120, erro: 'Pinterest: o vídeo ficou a processar mais de 10 minutos.' },
  )

  const o = e.opcoes.pinterest ?? {}
  const corpoPin: Record<string, unknown> = {
    board_id: o.boardId || e.conta.alvo,
    title: e.texto.titulo.slice(0, 100),
    description: e.texto.texto.slice(0, 800),
    media_source: { source_type: 'video_id', media_id: mediaId, cover_image_key_frame_time: e.thumb ? Math.max(1, Math.round(e.thumb.tempoSeg)) : 1 },
  }
  if (o.link && /^https:\/\//.test(o.link)) corpoPin['link'] = o.link.slice(0, 2048)
  const p = await e.f(`${PINTEREST}/pins`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(corpoPin) })
  const pd = await lerJson(p)
  const pinId = str(pd['id'])
  if (!p.ok || !pinId) throw falhou('Pinterest', 'criar pin', pd, p.status, e.conta.token)
  return { link: `https://www.pinterest.com/pin/${pinId}/` }
}
