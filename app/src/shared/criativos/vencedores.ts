import type { CamposCriativo, FormatoCriativo } from '../tipos'
import type { Campo, Contexto, Modelo } from './templates'

/**
 * 6 templates copiados "a risca" de anuncios vencedores da Biblioteca da Meta
 * (referencias/vencedores/{16,20,09,12,11,18}). Layout, proporcoes, pesos, paleta: do original.
 * Marca do anunciante -> texto "Espaço Exemplo". Sem logos de plataformas, sem interface clicavel.
 * Recebe os ajudantes de templates.ts (sem import circular em tempo de execucao).
 */
export interface Ajudas {
  txt(c: CamposCriativo, id: string): string
  lst(c: CamposCriativo, id: string): string[]
  D(cls: string, html: string, extra?: string): string
  fotoImg(c: CamposCriativo, id: string, x: Contexto, cls: string): string
  campoFoto(id: string, rotulo: string, extra?: Partial<Campo>): Campo[]
  ICO: Record<string, string>
  pagina(m: string, x: Contexto, css: string, corpo: string, attrs?: string, estilo?: string): string
  esc(t: string): string
  rico(t: string): string
}

// y em % do original -> u do formato (janela segura em story; 4:5 nativo usa a altura toda)
const Y = (p: number): string => `calc(var(--u)*(var(--t) + var(--k)*${p}))`
const HH = (p: number): string => `calc(var(--u)*var(--k)*${p})`
const grade = (x: Contexto, nativo45 = false): string => (x.formato === 'story' ? '--t:23.15;--k:1.223' : nativo45 ? '--t:2.5;--k:1.2' : '--t:5.93;--k:1.124')

const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'

export function criarVencedores(h: Ajudas): Modelo[] {
  const { txt, lst, D, fotoImg, campoFoto, ICO, pagina, esc, rico } = h
  const S = 'data-safe'

  /** Telemovel desenhado em CSS com conversa tipo WhatsApp (generica, sem logo). '>' = mensagem do negocio (esquerda). */
  const telemovel = (cls: string, contacto: string, msgs: string[], cartao = ''): string => {
    const bol = msgs
      .map((m, i) =>
        m.startsWith('>')
          ? `<div class="bb i">${esc(m.slice(1).trim())}<span class="hr">09:${10 + i}</span></div>`
          : `<div class="bb o">${esc(m)}<span class="hr">09:${10 + i} ${ICO.ticks}</span></div>`,
      )
      .join('')
    return `<div class="clip" data-bleed><div class="ph ${cls}"><div class="sc"><div class="nt"></div><div class="sb"><span>9:41</span><i></i></div><div class="wh">${ICO.back}<span class="wa">${esc(contacto.slice(0, 1).toUpperCase())}</span><span class="wn"><b>${esc(contacto)}</b><small>online</small></span></div><div class="cv">${bol}${cartao}</div></div></div></div>`
  }
  const PHONE_CSS = `.clip{position:absolute;inset:0;overflow:hidden}`+`
.ph{position:absolute;background:#2E3A46;border-radius:2.7em;padding:.42em;box-shadow:0 1.4u 4u rgba(0,0,0,.38)}
.ph .sc{position:relative;height:100%;background:#E5DDD5;border-radius:2.3em;overflow:hidden;display:flex;flex-direction:column}
.ph .nt{position:absolute;top:.38em;left:50%;transform:translateX(-50%);width:34%;height:.95em;border-radius:.6em;background:#2E3A46;z-index:2}
.ph .sb{flex:none;display:flex;justify-content:space-between;align-items:center;padding:.62em 1.5em .5em;background:#0F7A6E;color:#fff;font-size:.66em;font-weight:700}
.ph .sb i{width:1.7em;height:.8em;border:.12em solid #fff;border-radius:.2em;display:block;position:relative}
.ph .sb i:after{content:'';position:absolute;inset:.1em;right:.45em;background:#fff;border-radius:.06em}
.ph .wh{flex:none;display:flex;align-items:center;gap:.5em;background:#0F7A6E;color:#fff;padding:.2em .8em .7em}
.ph .wh svg{width:1em;height:1em;flex:none}
.ph .wa{width:1.9em;height:1.9em;border-radius:50%;background:#B8D8D3;color:#0B4F47;font-weight:800;font-size:.9em;display:flex;align-items:center;justify-content:center;flex:none}
.ph .wn{display:flex;flex-direction:column;line-height:1.15}
.ph .wn b{font-size:.92em;font-weight:700}
.ph .wn small{font-size:.62em;opacity:.85}
.ph .cv{flex:1;display:flex;flex-direction:column;gap:.55em;padding:.85em .7em;background:#E5DDD5}
.ph .bb{max-width:84%;padding:.5em .7em .35em;border-radius:.65em;font-size:.92em;line-height:1.26;color:#111;font-weight:500;box-shadow:0 .06em .1em rgba(0,0,0,.14)}
.ph .bb.i{align-self:flex-start;background:#fff;border-top-left-radius:.15em}
.ph .bb.o{align-self:flex-end;background:#D9FDD3;border-top-right-radius:.15em}
.ph .hr{display:flex;justify-content:flex-end;align-items:center;gap:.2em;font-size:.6em;color:#667781;margin-top:.15em}
.ph .hr svg{width:1.2em;height:1.2em;color:#34B7F1}
.ph .ok{align-self:center;margin-top:.3em;width:78%;background:#fff;border-radius:.9em;padding:.9em .6em;text-align:center;box-shadow:0 .1em .4em rgba(0,0,0,.18);font-size:.9em;font-weight:700;color:#111;line-height:1.25}
.ph .ok .ck{width:3.4em;height:3.4em;border-radius:50%;border:.3em solid #0B5FD0;color:#0B5FD0;margin:0 auto .5em;display:flex;align-items:center;justify-content:center}
.ph .ok .ck svg{width:2em;height:2em}
.ph .ok small{display:block;font-weight:500;font-size:.8em;color:#555;margin-top:.2em}
`
  const campoMsgs = (): Campo[] => [
    { id: 'contacto', tipo: 'texto', rotulo: 'Contacto no telemovel', max: 20 },
    { id: 'msgs', tipo: 'lista', rotulo: 'Conversa no telemovel (> = negocio)', max: 90, itens: 4 },
  ]
  const wm = (c: CamposCriativo): string => D('wm', esc(txt(c, 'logo') || 'Espaço Exemplo'), S)

  // ------------------------------------------------------------ 16 titulo + telemovel + pilula
  const m16: Modelo = {
    id: 'ven-16-telemovel',
    nome: 'Vencedor 16: titulo + telemovel (azul)',
    formatos: ['feed', 'story'],
    campos: [
      { id: 'logo', tipo: 'texto', rotulo: 'Marca (texto)', max: 30, padrao: 'Espaço Exemplo' },
      { id: 'h', tipo: 'texto-rico', rotulo: 'Titulo (2 linhas)', max: 40 },
      { id: 'sub', tipo: 'texto-rico', rotulo: 'Subtitulo ({{ }} = amarelo)', max: 90 },
      ...campoMsgs(),
      { id: 'cta', tipo: 'texto', rotulo: 'Pilula amarela', max: 30 },
    ],
    render(c, x) {
      const css = `
.m-ven-16{background:radial-gradient(90u 60u at 0 100%,rgba(110,190,255,.30),rgba(0,0,0,0) 70%),linear-gradient(158deg,#003173 0%,#0A58C8 100%);--ac:#FFB81C;color:#fff}
.m-ven-16 .wm{position:absolute;left:6u;top:${Y(5)};font-size:3.4u;font-weight:700;letter-spacing:-.01em}
.m-ven-16 .h{position:absolute;left:6u;top:${Y(14)};width:46u;font-size:7.4u;font-weight:800;line-height:1.03;letter-spacing:-.025em}
.m-ven-16 .s2{position:absolute;left:6.4u;top:${Y(38)};width:41u;font-size:4.5u;font-weight:500;line-height:1.28}
.m-ven-16 .ac{color:var(--ac)}
.m-ven-16 .ph{left:49u;width:38u;top:${Y(8)};bottom:-4u;font-size:2.35u}
.m-ven-16 .il{position:absolute;left:9u;top:${Y(63)};width:23u;height:${HH(32)}}
.m-ven-16 .ar{position:absolute;left:30u;top:${Y(70)};width:25u}
.m-ven-16 .cta{position:absolute;left:52u;top:${Y(76)};width:44u;height:${HH(12)};border-radius:99px;background:var(--ac);color:#111;display:flex;align-items:center;justify-content:center;font-size:3.4u;font-weight:800;box-shadow:0 .8u 2.4u rgba(0,0,0,.3)}
`
      const il = `<svg class="il" viewBox="0 0 200 230" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><rect x="38" y="22" width="108" height="132" rx="10" transform="rotate(-8 90 90)"/><rect x="52" y="34" width="108" height="132" rx="10" fill="#0A4AA8"/><path d="M52 66h108"/><path d="M72 28v14M140 28v14"/><g fill="#fff" stroke="none"><circle cx="76" cy="92" r="5"/><circle cx="106" cy="92" r="5"/><circle cx="136" cy="92" r="5"/><circle cx="76" cy="120" r="5"/><circle cx="106" cy="120" r="5"/></g><path d="M126 112l20 20M146 112l-20 20" stroke="#FFB81C" stroke-width="6"/><rect x="20" y="168" width="130" height="46" rx="8" fill="#0A4AA8" transform="rotate(-6 85 190)"/><path d="M36 192h70" transform="rotate(-6 85 190)"/><circle cx="46" cy="128" r="22" fill="#E91E63" stroke="none"/><path d="M38 120l16 16M54 120l-16 16" stroke="#fff" stroke-width="5"/></svg>`
      const ar = `<svg class="ar" viewBox="0 0 250 120" fill="none"><path d="M6 104C70 120 160 98 206 34" stroke="#FFB81C" stroke-width="15" stroke-linecap="round"/><path d="M186 16l44 0 -6 46z" fill="#FFB81C" transform="rotate(8 208 38)"/></svg>`
      const corpo = `${wm(c)}${D('h', rico(txt(c, 'h')), S)}${D('s2', rico(txt(c, 'sub')), S)}${il}${ar}${telemovel('', txt(c, 'contacto'), lst(c, 'msgs'))}${txt(c, 'cta') ? D('cta barra', esc(txt(c, 'cta')), S) : ''}`
      return pagina('ven-16', x, css + PHONE_CSS, corpo, '', grade(x))
    },
  }

  // ------------------------------------------------------------ 20 pergunta + resposta + telemovel cortado
  const m20: Modelo = {
    id: 'ven-20-pergunta-telemovel',
    nome: 'Vencedor 20: pergunta + telemovel cortado (azul)',
    formatos: ['story', 'feed'],
    campos: [
      { id: 'logo', tipo: 'texto', rotulo: 'Marca (texto)', max: 30, padrao: 'Espaço Exemplo' },
      { id: 'h', tipo: 'texto-rico', rotulo: 'Pergunta', max: 80 },
      { id: 'resp', tipo: 'texto', rotulo: 'Resposta (amarelo)', max: 40 },
      { id: 'cta', tipo: 'texto', rotulo: 'Pilula amarela', max: 30 },
      ...campoMsgs(),
      { id: 'cartao', tipo: 'texto', rotulo: 'Cartao de confirmacao', max: 30 },
      { id: 'cartao2', tipo: 'texto', rotulo: 'Cartao: linha pequena', max: 40 },
    ],
    render(c, x) {
      const css = `
.m-ven-20{background:linear-gradient(112deg,rgba(255,255,255,0) 38%,rgba(70,150,255,.20) 52%,rgba(255,255,255,0) 66%),linear-gradient(176deg,#01163E 0%,#0159CA 100%);color:#fff;--ac:#FFB81C}
.m-ven-20 .wm{position:absolute;left:6u;top:${Y(5)};font-size:3.3u;font-weight:600}
.m-ven-20 .h{position:absolute;left:7u;top:${Y(10)};width:86u;font-size:5.8u;font-weight:600;line-height:1.12;letter-spacing:-.015em}
.m-ven-20 .s2{position:absolute;left:7u;top:${Y(30)};font-size:4.6u;font-weight:600;color:var(--ac)}
.m-ven-20 .cta{position:absolute;left:7u;top:${Y(56)};height:${HH(6.8)};padding:0 4.6u;border-radius:99px;background:var(--ac);color:#111;display:flex;align-items:center;font-size:3.2u;font-weight:800;box-shadow:0 .8u 2u rgba(0,0,0,.3)}
.m-ven-20 .ph{left:49u;width:46u;top:${Y(58)};bottom:-6u;font-size:2.45u;border-radius:2.7em}
.m-ven-20[data-story="0"] .h{font-size:5.2u}.m-ven-20[data-story="0"] .ph{font-size:2.05u}
`
      const cartao = txt(c, 'cartao') ? `<div class="ok"><div class="ck">${CHECK}</div>${esc(txt(c, 'cartao'))}<small>${esc(txt(c, 'cartao2'))}</small></div>` : ''
      const corpo = `${wm(c)}${D('h', rico(txt(c, 'h')), S)}${D('s2', esc(txt(c, 'resp')), S)}${txt(c, 'cta') ? D('cta barra', esc(txt(c, 'cta')), S) : ''}${telemovel('', txt(c, 'contacto'), lst(c, 'msgs'), cartao)}`
      return pagina('ven-20', x, css + PHONE_CSS, corpo, '', grade(x))
    },
  }

  // fundo de foto escurecido e tingido (09, 11)
  const FOTO_CSS = `
.fx img.bg{filter:brightness(.62) saturate(.75) contrast(1.05)}
.fx .tint{position:absolute;inset:0}
`
  /** Etiqueta de estado (sem interruptor desenhado) */
  const estado = (t: string, cls = 'et'): string => (t ? D(cls, `<span class="dot"></span>${esc(t)}`, S) : '')
  const icone = (cls = 'ic'): string => `<span class="${cls}">${CHECK}</span>`

  // ------------------------------------------------------------ 09 titulo + foto + bolhas + cartao "marcado"
  const m09: Modelo = {
    id: 'ven-09-chat-foto',
    nome: 'Vencedor 09: titulo sublinhado + foto + bolhas',
    formatos: ['feed', 'story'],
    campos: [
      { id: 'h', tipo: 'texto-rico', rotulo: 'Titulo (==sublinhado lima==)', max: 90 },
      { id: 'nota', tipo: 'texto', rotulo: 'Linha por baixo do titulo', max: 70 },
      ...campoFoto('foto', 'Foto'),
      { id: 'estado', tipo: 'texto', rotulo: 'Etiqueta (estado)', max: 30 },
      { id: 'b1', tipo: 'texto', rotulo: 'Bolha 1 (dono)', max: 60 },
      { id: 'b2', tipo: 'texto', rotulo: 'Bolha 2 (negocio)', max: 60 },
      { id: 'notif', tipo: 'texto', rotulo: 'Cartao branco', max: 50 },
      { id: 'logo', tipo: 'texto', rotulo: 'Marca (texto)', max: 30, padrao: 'Espaço Exemplo' },
    ],
    render(c, x) {
      const css = `${FOTO_CSS}
.m-ven-09{background:#182025;color:#F2F3EE;--lm:#B8F02A}
.m-ven-09 .fx img.bg{filter:brightness(1.05) saturate(.9) contrast(1.02);top:19%;height:81%;transform:scaleX(-1);object-position:50% 0;-webkit-mask-image:linear-gradient(transparent,#000 14%);mask-image:linear-gradient(transparent,#000 14%)}
.m-ven-09 .tint{background:linear-gradient(rgba(20,44,56,.80),rgba(24,44,54,.0) 34%,rgba(24,44,54,.0) 62%,rgba(14,30,38,.55));opacity:1}
.m-ven-09 .h{position:absolute;left:7u;top:${Y(5)};width:88u;font-size:6.4u;font-weight:800;line-height:1.1;letter-spacing:-.025em}
.m-ven-09 mark.hy{background:none;color:inherit;padding:0;border-radius:0;text-decoration:underline;text-decoration-color:var(--lm);text-decoration-thickness:.55u;text-underline-offset:.7u}
.m-ven-09 .nt2{position:absolute;left:7.2u;top:${Y(19.2)};font-size:2.3u;font-weight:600;opacity:.82}
.m-ven-09 .et{position:absolute;left:49u;top:${Y(37)};display:flex;align-items:center;gap:1.4u;font-size:3u;font-weight:800;background:rgba(14,30,38,.78);padding:.6u 2u;border-radius:99px}
.dot{width:1.7u;height:1.7u;border-radius:50%;background:var(--lm);display:inline-block}
.m-ven-09 .bu{position:absolute;border:.12u solid rgba(255,255,255,.55);border-radius:1.5u;padding:1.5u 2.2u;font-size:3u;font-weight:600;line-height:1.28;box-shadow:0 .6u 1.6u rgba(0,0,0,.25)}
.m-ven-09 .b1{left:54u;top:${Y(43)};width:34u;background:#2B7F95}
.m-ven-09 .b2{left:47u;top:${Y(55)};width:38u;background:#1E5F73}
.m-ven-09 .av{position:absolute;width:4.6u;height:4.6u;border-radius:50%;background:#E8D5C4;color:#6B4A36;display:flex;align-items:center;justify-content:center;font-size:2.4u;font-weight:800}
.m-ven-09 .nf{position:absolute;left:47u;top:${Y(68.5)};width:46u;background:#fff;color:#14202A;border-radius:1.4u;padding:2u 2.4u;display:flex;align-items:center;gap:2u;font-size:3.1u;font-weight:600;line-height:1.25;box-shadow:0 1u 3u rgba(0,0,0,.4)}
.ic{flex:none;width:5.4u;height:5.4u;border-radius:1.3u;background:#14202A;color:var(--lm);display:flex;align-items:center;justify-content:center;border:.4u solid #14202A;box-shadow:inset 0 0 0 .35u var(--lm)}
.ic svg{width:3.2u;height:3.2u}
.m-ven-09 .wm{position:absolute;right:9u;top:${Y(87.5)};font-size:4.4u;font-weight:900;letter-spacing:-.02em;color:var(--lm)}
`
      const corpo = `<div class="fx" data-bleed style="position:absolute;inset:0">${fotoImg(c, 'foto', x, 'bg')}<div class="tint"></div></div>${D('h', rico(txt(c, 'h')), S)}${D('nt2', esc(txt(c, 'nota')), S)}${estado(txt(c, 'estado'))}<div class="bu b1" data-box ${S}>${esc(txt(c, 'b1'))}</div><div class="bu b2" data-box ${S}>${esc(txt(c, 'b2'))}</div><div class="nf" data-box ${S}>${icone()}<span>${esc(txt(c, 'notif'))}</span></div>${wm(c)}`
      return pagina('ven-09', x, css, corpo, '', grade(x))
    },
  }

  // ------------------------------------------------------------ 12 titulo + subtitulo + foto + 3 notificacoes + barra lima
  const m12: Modelo = {
    id: 'ven-12-notificacoes',
    nome: 'Vencedor 12: foto + 3 notificacoes (azul-marinho)',
    formatos: ['feed', 'story'],
    campos: [
      { id: 'h', tipo: 'texto-rico', rotulo: 'Titulo (==sublinhado lima==)', max: 110 },
      { id: 'sub', tipo: 'texto', rotulo: 'Subtitulo', max: 70 },
      ...campoFoto('foto', 'Foto'),
      { id: 'chips', tipo: 'lista', rotulo: 'Notificacoes (3)', max: 40, itens: 3 },
      { id: 'cta', tipo: 'texto', rotulo: 'Barra lima', max: 30 },
      { id: 'logo', tipo: 'texto', rotulo: 'Marca (texto)', max: 30, padrao: 'Espaço Exemplo' },
    ],
    render(c, x) {
      const grao = `url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .07 0'/></filter><rect width='160' height='160' filter='url(%23n)'/></svg>")`
      const css = `
.m-ven-12{background:${grao},#0C3042;color:#fff;--lm:#B8F02A}
.m-ven-12 .h{position:absolute;left:9u;top:${Y(8)};width:84u;font-size:5.3u;font-weight:800;line-height:1.12;letter-spacing:-.02em}
.m-ven-12 mark.hy{background:none;color:inherit;padding:0;border-radius:0;text-decoration:underline;text-decoration-color:var(--lm);text-decoration-thickness:.5u;text-underline-offset:.7u}
.m-ven-12 .s2{position:absolute;left:9u;top:${Y(25)};width:70u;font-size:3.1u;font-weight:700;line-height:1.25}
.m-ven-12 .fb{position:absolute;left:5u;width:90u;top:${Y(38)};height:${HH(42)};overflow:hidden;background:#12384A}
.m-ven-12 .st{position:absolute;left:8u;top:${Y(41)};width:33u;display:flex;flex-direction:column;gap:1.5u}
.m-ven-12 .nc{background:#fff;color:#14202A;border-radius:.9u;padding:1.3u 1.7u;display:flex;align-items:center;gap:1.5u;font-size:2.6u;font-weight:600;line-height:1.2;box-shadow:0 .5u 1.4u rgba(0,0,0,.25)}
.ic{flex:none}
.m-ven-12 .ic{width:4.4u;height:4.4u;border-radius:1.1u;background:#14202A;color:var(--lm);box-shadow:inset 0 0 0 .3u var(--lm);border:0}
.m-ven-12 .ic svg{width:2.6u;height:2.6u}
.m-ven-12 .cta{position:absolute;left:9u;top:${Y(91)};height:${HH(4.4)};padding:0 2.4u;background:var(--lm);color:#0C1A12;font-size:2.7u;font-weight:800;letter-spacing:.01em;display:flex;align-items:center;white-space:nowrap}
.m-ven-12 .wm{position:absolute;right:8u;top:${Y(91)};height:${HH(4.4)};display:flex;align-items:center;font-size:3.6u;font-weight:800;letter-spacing:-.02em}
`
      const chips = lst(c, 'chips').slice(0, 3).map((t) => `<div class="nc" data-box ${S}>${icone()}<span>${esc(t)}</span></div>`).join('')
      const corpo = `${D('h', rico(txt(c, 'h')), S)}${D('s2', esc(txt(c, 'sub')), S)}<div class="fb" data-bleed>${fotoImg(c, 'foto', x, 'bg')}</div><div class="st">${chips}</div>${txt(c, 'cta') ? D('cta barra', esc(txt(c, 'cta')), S) : ''}${wm(c)}`
      return pagina('ven-12', x, css, corpo, '', grade(x, true))
    },
  }

  // ------------------------------------------------------------ 11 "X = Y." em 2 cores + foto + bolha + cartao
  const m11: Modelo = {
    id: 'ven-11-igual',
    nome: 'Vencedor 11: "X = Y." + foto + mensagem automatica',
    formatos: ['feed', 'story'],
    campos: [
      { id: 'h1', tipo: 'texto', rotulo: 'Linha 1 (branco): X = Y.', max: 60 },
      { id: 'h2', tipo: 'texto', rotulo: 'Linha 2 (lima)', max: 40 },
      ...campoFoto('foto', 'Foto'),
      { id: 'estado', tipo: 'texto', rotulo: 'Etiqueta (estado)', max: 30 },
      { id: 'bolha', tipo: 'texto', rotulo: 'Mensagem automatica', max: 90 },
      { id: 'notif1', tipo: 'texto', rotulo: 'Cartao: titulo', max: 30 },
      { id: 'notif2', tipo: 'texto', rotulo: 'Cartao: linha', max: 50 },
      { id: 'cta', tipo: 'texto', rotulo: 'Chamada (lima, 2 linhas)', max: 30 },
      { id: 'logo', tipo: 'texto', rotulo: 'Marca (texto)', max: 30, padrao: 'Espaço Exemplo' },
    ],
    render(c, x) {
      const css = `${FOTO_CSS}
.m-ven-11{background:#1E2A2F;color:#fff;--lm:#B8F02A}
.m-ven-11 .tint{background:linear-gradient(rgba(10,18,22,.62),rgba(20,30,34,.12) 28%,rgba(10,18,22,0) 55%,rgba(8,14,18,.72));}
.m-ven-11 .hb{position:absolute;left:4u;top:${Y(2.5)};width:94u}.m-ven-11 .h1{font-size:5.2u;font-weight:800;letter-spacing:-.02em;line-height:1.08}
.m-ven-11 .h2{font-size:5.2u;font-weight:800;letter-spacing:-.02em;color:var(--lm)}
.m-ven-11 .et{position:absolute;left:49u;top:${Y(25)};display:flex;align-items:center;gap:1.4u;font-size:2.7u;font-weight:700;background:rgba(10,18,22,.55);padding:.6u 1.8u;border-radius:99px}
.dot{width:1.7u;height:1.7u;border-radius:50%;background:var(--lm);display:inline-block}
.m-ven-11 .bo{position:absolute;left:49u;top:${Y(32)};width:34u;background:#fff;color:#14202A;border-radius:1u;padding:1.9u 2.2u;font-size:2.9u;font-weight:500;line-height:1.3;box-shadow:0 .8u 2.4u rgba(0,0,0,.35)}
.m-ven-11 .nf{position:absolute;left:49u;top:${Y(49)};width:44u;background:#fff;color:#14202A;border-radius:1u;padding:1.8u 2.2u;display:flex;align-items:center;gap:2u;font-size:2.8u;font-weight:500;line-height:1.25;box-shadow:0 1u 3u rgba(0,0,0,.4)}
.m-ven-11 .nf b{display:block;font-weight:800;font-size:3u}
.ic{flex:none;width:5.2u;height:5.2u;border-radius:1.2u;background:#14202A;color:var(--lm);display:flex;align-items:center;justify-content:center;box-shadow:inset 0 0 0 .3u var(--lm)}
.ic svg{width:3.2u;height:3.2u}
.m-ven-11 .cf{position:absolute;left:84u;top:${Y(44)};width:8u;height:6u}
.m-ven-11 .wm{position:absolute;left:5u;top:${Y(88)};font-size:4.4u;font-weight:900;letter-spacing:-.02em}
.m-ven-11 .cta{position:absolute;right:6u;top:${Y(88)};width:28u;text-align:right;font-size:3.5u;font-weight:900;line-height:1.15;color:var(--lm);letter-spacing:.01em}
`
      const cf = `<svg class="cf" viewBox="0 0 80 60" stroke="#B8F02A" stroke-width="5" stroke-linecap="round"><path d="M40 4v16M14 14l12 10M66 14L54 24"/></svg>`
      const corpo = `<div class="fx" data-bleed style="position:absolute;inset:0">${fotoImg(c, 'foto', x, 'bg')}<div class="tint"></div></div><div class="hb">${D('h1 h', esc(txt(c, 'h1')), S)}${D('h2 h', esc(txt(c, 'h2')), S)}</div>${estado(txt(c, 'estado'))}<div class="bo" data-box ${S}>${esc(txt(c, 'bolha'))}</div><div class="nf" data-box ${S}>${icone()}<span><b>${esc(txt(c, 'notif1'))}</b>${esc(txt(c, 'notif2'))}</span></div>${cf}${wm(c)}${txt(c, 'cta') ? D('cta barra', esc(txt(c, 'cta')), S) : ''}`
      return pagina('ven-11', x, css, corpo, '', grade(x))
    },
  }

  // ------------------------------------------------------------ 18 pergunta em CAPS condensadas + telemovel + pilula laranja
  const m18: Modelo = {
    id: 'ven-18-caps-telemovel',
    nome: 'Vencedor 18: pergunta em CAPS condensadas + telemovel',
    formatos: ['story', 'feed'],
    campos: [
      ...campoFoto('foto', 'Foto de fundo'),
      { id: 'h', tipo: 'texto-rico', rotulo: 'Pergunta em CAPS ({{ }} = laranja)', max: 70 },
      { id: 'sub', tipo: 'texto', rotulo: 'Subtitulo', max: 120 },
      { id: 'cta', tipo: 'texto', rotulo: 'Pilula laranja', max: 30 },
      { id: 'logo', tipo: 'texto', rotulo: 'Marca (texto)', max: 30, padrao: 'Espaço Exemplo' },
      ...campoMsgs(),
    ],
    render(c, x) {
      const css = `${FOTO_CSS}
.m-ven-18{background:#2a1a0c;color:#fff;--ac:#F7941D}
.m-ven-18 .fx img.bg{filter:brightness(.78) saturate(1.1)}
.m-ven-18 .tint{background:radial-gradient(60u 40u at 62% 8%,rgba(255,196,110,.55),rgba(0,0,0,0)),linear-gradient(rgba(60,30,8,.25),rgba(20,12,6,.1) 40%,rgba(10,6,3,.9) 66%,#070402)}
.m-ven-18 .ph{left:28u;width:40u;top:${Y(9)};height:${HH(52)};font-size:2.45u;transform:rotate(-3.2deg);box-shadow:0 2u 6u rgba(0,0,0,.5)}
.m-ven-18 .hw{position:absolute;left:5u;top:${Y(55)};width:92u}
.m-ven-18 .h{width:122%;transform:scaleX(.82);transform-origin:0 0;font-size:9.4u;font-weight:900;line-height:.95;letter-spacing:-.005em;text-transform:uppercase}
.m-ven-18 .s2{position:absolute;left:5u;top:${Y(84.5)};width:88u;font-size:3.1u;font-weight:400;line-height:1.3}
.m-ven-18 .ft{position:absolute;left:5u;right:5u;top:${Y(94)};height:${HH(4.6)};display:flex;align-items:center;justify-content:space-between}
.m-ven-18 .wm{background:#000;border:.15u solid #6b6b6b;border-radius:1.2u;padding:0 2.2u;height:100%;display:flex;align-items:center;font-size:2.8u;font-weight:700}
.m-ven-18 .cta{background:var(--ac);color:#111;border-radius:99px;height:100%;padding:0 3.4u;display:flex;align-items:center;font-size:3u;font-weight:800}
.m-ven-18 .ac{color:var(--ac)}
.m-ven-18[data-story="0"] .h{font-size:7.4u}
`
      const ft = `<div class="ft">${D('wm', esc(txt(c, 'logo') || 'Espaço Exemplo'), S)}${txt(c, 'cta') ? D('cta barra', esc(txt(c, 'cta')), S) : ''}</div>`
      const corpo = `<div class="fx" data-bleed style="position:absolute;inset:0">${fotoImg(c, 'foto', x, 'bg')}<div class="tint"></div></div>${telemovel('', txt(c, 'contacto'), lst(c, 'msgs'))}<div class="hw">${D('h', rico(txt(c, 'h')), S)}</div>${D('s2', esc(txt(c, 'sub')), S)}${ft}`
      return pagina('ven-18', x, css + PHONE_CSS, corpo, '', grade(x))
    },
  }

  return [m16, m20, m09, m12, m11, m18]
}

export type { FormatoCriativo }
