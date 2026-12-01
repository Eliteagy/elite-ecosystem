import type { Carrossel } from './conteudo'

// ── Render 1080×1350 ──────────────────────────────────────────────────────────────────────────

const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** HTML de um slide (o mesmo para a pré-visualização e para o PNG). `img` = data URI ou vazio. */
export function htmlSlide(c: Pick<Carrossel, 'handle' | 'slides'>, i: number, img: string): string {
  const s = c.slides[i]!
  const total = c.slides.length
  const capa = i === 0
  const ultimo = i === total - 1
  const comImg = !!img
  const fundo = comImg
    ? `background:linear-gradient(180deg,rgba(5,5,5,.15) 0%,rgba(5,5,5,.55) 45%,rgba(5,5,5,.94) 100%),url('${img}') center/cover`
    : ultimo
      ? 'background:#16110b'
      : 'background:#0b0b0c'
  const tam = capa ? (s.titulo.length > 48 ? 88 : 104) : s.titulo.length > 42 ? 70 : 80
  return `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0}html,body{width:1080px;height:1350px;overflow:hidden}
body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,Helvetica,Arial,sans-serif;color:#fff}
.s{width:1080px;height:1350px;${fundo};display:flex;flex-direction:column;justify-content:${capa || comImg ? 'flex-end' : 'center'};padding:96px 92px 120px;position:relative;${ultimo ? 'border:6px solid #D6A369;' : ''}}
.n{position:absolute;top:72px;left:92px;font-size:30px;font-weight:600;color:rgba(255,255,255,.62)}
.h{position:absolute;bottom:56px;left:92px;font-size:30px;font-weight:600;color:#E3B77F}
.p{position:absolute;bottom:56px;right:92px;font-size:30px;font-weight:600;color:rgba(255,255,255,.62)}
h1{font-size:${tam}px;line-height:1.06;font-weight:800;letter-spacing:-.02em;text-wrap:balance}
p{margin-top:34px;font-size:42px;line-height:1.32;font-weight:500;color:rgba(255,255,255,.86);text-wrap:pretty}
${ultimo ? 'h1{color:#fff}h1 b{color:#E3B77F}' : ''}
</style></head><body><div class="s">
<span class="n">${i + 1} / ${total}</span>
<h1>${esc(s.titulo)}</h1>${s.texto ? `<p>${esc(s.texto)}</p>` : ''}
${c.handle ? `<span class="h">${esc(c.handle)}</span>` : ''}${!ultimo ? '<span class="p">→</span>' : ''}
</div></body></html>`
}

