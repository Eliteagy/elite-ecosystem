import { falhou, lerJson, lerPedaco, sondar, str, type Publicador } from './comum'

const API = 'https://api.linkedin.com/rest'
/** YYYYMM. O LinkedIn desliga cada versão ~1 ano depois: atualizar quando der "is not active". */
export const VERSAO_LINKEDIN = '202609'

/**
 * O "commentary" do LinkedIn usa o formato little text: estes caracteres têm de ir com barra.
 * As hashtags passam a {hashtag|\#|palavra} para continuarem clicáveis.
 */
export function textoLinkedin(t: string): string {
  const partes = t.split(/(#[\p{L}\p{N}_]+)/u)
  return partes
    .map((p) => {
      const m = /^#([\p{L}\p{N}_]+)$/u.exec(p)
      if (m) return `{hashtag|\\#|${m[1]}}`
      return p.replace(/[\\|{}@[\]()<>#*_~]/g, (c) => `\\${c}`)
    })
    .join('')
}

/** Vídeo no perfil pessoal: initializeUpload → partes (ETag) → finalizeUpload → espera AVAILABLE → /rest/posts. */
export const publicarLinkedin: Publicador = async (e) => {
  const autor = e.conta.alvo
  const h = { Authorization: `Bearer ${e.conta.token}`, 'LinkedIn-Version': VERSAO_LINKEDIN, 'X-Restli-Protocol-Version': '2.0.0', 'Content-Type': 'application/json' }
  const ini = await e.f(`${API}/videos?action=initializeUpload`, { method: 'POST', headers: h, body: JSON.stringify({ initializeUploadRequest: { owner: autor, fileSizeBytes: e.bytes, uploadCaptions: false, uploadThumbnail: false } }) })
  const id = await lerJson(ini)
  const v = (id['value'] ?? {}) as Record<string, unknown>
  const video = str(v['video'])
  const partes = (v['uploadInstructions'] as Array<{ uploadUrl: string; firstByte: number; lastByte: number }>) ?? []
  if (!ini.ok || !video || !partes.length) throw falhou('LinkedIn', 'iniciar upload', id, ini.status, e.conta.token)

  const etags: string[] = []
  for (let i = 0; i < partes.length; i++) {
    const p = partes[i]!
    const b = await lerPedaco(e.caminho, p.firstByte, p.lastByte - p.firstByte + 1)
    const r = await e.f(p.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: new Uint8Array(b) })
    const etag = r.headers.get('etag')
    if (!r.ok || !etag) throw falhou('LinkedIn', `enviar parte ${i + 1}/${partes.length}`, await lerJson(r), r.status, e.conta.token)
    etags.push(etag)
    e.progresso(Math.round(((i + 1) / partes.length) * 100))
  }
  const fin = await e.f(`${API}/videos?action=finalizeUpload`, { method: 'POST', headers: h, body: JSON.stringify({ finalizeUploadRequest: { video, uploadToken: str(v['uploadToken']), uploadedPartIds: etags } }) })
  if (!fin.ok) throw falhou('LinkedIn', 'fechar upload', await lerJson(fin), fin.status, e.conta.token)

  e.progresso(100, 'a_processar')
  await sondar(
    e,
    async () => {
      const r = await e.f(`${API}/videos/${encodeURIComponent(video)}`, { headers: h })
      const d = await lerJson(r)
      const st = str(d['status'])
      if (st === 'AVAILABLE') return true
      if (st === 'PROCESSING_FAILED') throw new Error('LinkedIn recusou o vídeo (o processamento falhou).')
      return null
    },
    { intervaloMs: 5000, maxTentativas: 120, erro: 'LinkedIn: o vídeo ficou a processar mais de 10 minutos.' },
  )
  const corpo = {
    author: autor,
    commentary: textoLinkedin(e.texto.texto.slice(0, 3000)),
    visibility: e.opcoes.linkedin?.visibilidade ?? 'PUBLIC',
    distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
    content: { media: { title: (e.texto.titulo || 'Vídeo').slice(0, 200), id: video } },
    lifecycleState: 'PUBLISHED',
    isReshareDisabledByAuthor: false,
  }
  const p = await e.f(`${API}/posts`, { method: 'POST', headers: h, body: JSON.stringify(corpo) })
  if (!p.ok) throw falhou('LinkedIn', 'publicar post', await lerJson(p), p.status, e.conta.token)
  const urn = p.headers.get('x-restli-id') ?? ''
  return { link: urn ? `https://www.linkedin.com/feed/update/${urn}` : 'https://www.linkedin.com/in/me/recent-activity/all/' }
}
