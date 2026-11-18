// Scripts que correm DENTRO do <webview> (pagina da Meta, nao confiavel). Sao texto fixo: nada da pagina entra aqui, e o que
// devolvem e so DADOS (texto, numeros) que o processo principal/renderer le com as funcoes de shared/spy.ts, sem eval.

/** Espera um clique num cartao de anuncio. Realca o cartao ao passar. Devolve {rect, text, libraryId, hasVideo} ou null (Esc / cancelado). */
export const SCRIPT_ESCOLHER = `(() => new Promise((resolve) => {
  if (window.__asaiCancel) window.__asaiCancel();
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;border:2px solid #C8F03C;background:rgba(200,240,60,.14);border-radius:6px;display:none';
  document.documentElement.appendChild(box);
  const ID = /(library id|id da biblioteca|identifica[cç][aã]o da biblioteca)\\s*:?\\s*\\d+/gi;
  const nIds = (n) => ((n.innerText || '').match(ID) || []).length;
  const cartao = (el) => { let best = null; for (let n = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) { const c = nIds(n); if (c >= 2) break; if (c === 1) best = n; } return best; };
  const clampa = (r) => { const x = Math.max(0, r.left), y = Math.max(0, r.top); return { x: Math.floor(x), y: Math.floor(y), width: Math.max(1, Math.floor(Math.min(r.right, innerWidth) - x)), height: Math.max(1, Math.floor(Math.min(r.bottom, innerHeight) - y)) }; };
  let atual = null;
  const mexe = (e) => { atual = cartao(e.target); if (!atual) { box.style.display = 'none'; return; } const r = clampa(atual.getBoundingClientRect()); box.style.cssText += ';display:block;left:' + r.x + 'px;top:' + r.y + 'px;width:' + r.width + 'px;height:' + r.height + 'px'; };
  const limpa = () => { document.removeEventListener('mousemove', mexe, true); document.removeEventListener('click', clica, true); document.removeEventListener('keydown', tecla, true); box.remove(); window.__asaiCancel = null; document.documentElement.style.cursor = ''; };
  const clica = (e) => {
    const c = cartao(e.target); if (!c) return;
    e.preventDefault(); e.stopPropagation();
    c.scrollIntoView({ block: 'start' });
    box.style.display = 'none';
    setTimeout(() => {
      // o cabecalho colado da pagina tapa o topo do cartao: mede-se ate onde (primeiro ponto onde o cartao e o elemento de cima) e desce-se o cartao
      const r0 = c.getBoundingClientRect(); const cx = Math.floor(r0.left + r0.width / 2); let h = 0;
      while (h < innerHeight / 2) { const el = document.elementFromPoint(cx, h + 1); if (el && c.contains(el)) break; h += 8; }
      if (h > 0 && h < innerHeight / 2) window.scrollBy(0, -h);
      setTimeout(() => {
      const texto = (c.innerText || '').slice(0, 4000);
      const m = /(?:library id|id da biblioteca|identifica[cç][aã]o da biblioteca)\\s*:?\\s*(\\d+)/i.exec(texto);
      const out = { rect: clampa(c.getBoundingClientRect()), text: texto, libraryId: m ? m[1] : '', hasVideo: !!c.querySelector('video') };
      setTimeout(() => { limpa(); resolve(out); }, 60);
      }, 250);
    }, 180);
  };
  const tecla = (e) => { if (e.key === 'Escape') { limpa(); resolve(null); } };
  window.__asaiCancel = () => { limpa(); resolve(null); };
  document.documentElement.style.cursor = 'crosshair';
  document.addEventListener('mousemove', mexe, true); document.addEventListener('click', clica, true); document.addEventListener('keydown', tecla, true);
}))()`

export const SCRIPT_CANCELAR = `(() => { if (window.__asaiCancel) window.__asaiCancel(); return true })()`

/** Texto de cada anuncio visivel (cortado em cada "Library ID"): chega para ler a data de inicio. */
export const SCRIPT_COLETAR = `(() => {
  const t = document.body ? document.body.innerText : '';
  return t.split(/(?=(?:library id|id da biblioteca|identifica[cç][aã]o da biblioteca)\\s*:?\\s*\\d+)/i).slice(1, 400).map((s) => s.slice(0, 400));
})()`
