import { falhou, lerJson, lerPedaco, str, type Publicador } from './comum'

/** Múltiplo de 256 KiB, como pede o upload resumable da Google. */
export const PEDACO_YT = 32 * 256 * 1024 // 8 MiB

/** YouTube Data API v3: upload resumable em pedaços; agendamento nativo (privado + publishAt). */
export const publicarYoutube: Publicador = async (e) => {
  const o = e.opcoes.youtube ?? { privacidade: 'public', paraCriancas: false, short: true }
  let titulo = (e.texto.titulo || e.texto.texto.split('\n')[0] || 'Vídeo').slice(0, 100)
  let descricao = e.texto.texto.slice(0, 5000)
  if (o.short && !/#shorts\b/i.test(titulo + descricao)) descricao = `${descricao}\n\n#Shorts`.trim().slice(0, 5000)
  titulo = titulo.replace(/[<>]/g, '') // a API rejeita < e > no título
  const status: Record<string, unknown> = { privacyStatus: e.agendadoPara ? 'private' : o.privacidade, selfDeclaredMadeForKids: o.paraCriancas }
  if (e.agendadoPara) status['publishAt'] = new Date(e.agendadoPara).toISOString()

  const ini = await e.f('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
    method: 'POST',
    headers: { Authorization: `Bearer ${e.conta.token}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(e.bytes), 'X-Upload-Content-Type': 'video/*' },
    body: JSON.stringify({ snippet: { title: titulo, description: descricao, categoryId: '22' }, status }),
  })
  const sessao = ini.headers.get('location')
  if (!ini.ok || !sessao) throw falhou('YouTube', 'iniciar upload', await lerJson(ini), ini.status, e.conta.token)

  let enviados = 0
  let id = ''
  while (enviados < e.bytes) {
    const tam = Math.min(PEDACO_YT, e.bytes - enviados)
    const b = await lerPedaco(e.caminho, enviados, tam)
    const r = await e.f(sessao, { method: 'PUT', headers: { 'Content-Length': String(b.length), 'Content-Range': `bytes ${enviados}-${enviados + b.length - 1}/${e.bytes}` }, body: new Uint8Array(b) })
    if (r.status === 308) {
      const range = r.headers.get('range') // "bytes=0-8388607"
      enviados = range ? Number(range.split('-')[1]) + 1 : enviados + b.length
    } else if (r.ok) {
      id = str((await lerJson(r))['id'])
      enviados = e.bytes
    } else throw falhou('YouTube', 'enviar vídeo', await lerJson(r), r.status, e.conta.token)
    e.progresso(Math.round((enviados / e.bytes) * 100))
  }
  if (!id) throw new Error('YouTube: o upload terminou sem ID do vídeo.')
  return { link: o.short ? `https://youtube.com/shorts/${id}` : `https://youtu.be/${id}` }
}
