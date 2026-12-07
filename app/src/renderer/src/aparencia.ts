// Aparência (como no Cinemex): cor de destaque e vidro. Guardado por PC em localStorage.

export const CORES: Array<{ id: string; nome: string; rgb: string; tinta: string }> = [
  { id: 'dourado', nome: 'Dourado Elite', rgb: '214, 163, 105', tinta: '#1d1d1f' },
  { id: 'roxo', nome: 'Roxo', rgb: '139, 92, 246', tinta: '#ffffff' },
  { id: 'azul', nome: 'Azul', rgb: '43, 114, 230', tinta: '#ffffff' },
  { id: 'verde', nome: 'Verde', rgb: '48, 190, 110', tinta: '#0b1a10' },
  { id: 'rosa', nome: 'Rosa', rgb: '236, 72, 153', tinta: '#ffffff' },
]

const ler = (k: string): string | null => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const gravar = (k: string, v: string): void => {
  try {
    localStorage.setItem(k, v)
  } catch {
    // modo privado: vale só nesta sessão
  }
}

export const corGuardada = (): string => (CORES.some((c) => c.id === ler('elite.cor')) ? ler('elite.cor')! : 'dourado')
export const vidroGuardado = (): boolean => ler('elite.vidro') !== 'off'

export function aplicarCor(id: string, guardar = true): void {
  const c = CORES.find((x) => x.id === id) ?? CORES[0]!
  const s = document.documentElement.style
  s.setProperty('--accent-rgb', c.rgb)
  s.setProperty('--accent-ink', c.tinta)
  if (guardar) gravar('elite.cor', c.id)
}

export function aplicarVidro(on: boolean, guardar = true): void {
  document.body.classList.toggle('glass', on)
  if (guardar) gravar('elite.vidro', on ? 'on' : 'off')
}

export function aplicarAparencia(): void {
  aplicarCor(corGuardada(), false)
  aplicarVidro(vidroGuardado(), false)
  aplicarFundo(fundoGuardado(), false)
}

// Fundo da app (Definições → Aparência → Fundo): preto por defeito, fundos prontos ou uma imagem tua.
export const FUNDOS: Array<{ id: string; nome: string; css: string }> = [
  { id: 'preto', nome: 'Preto', css: '#000' },
  { id: 'grafite', nome: 'Grafite', css: 'radial-gradient(70% 60% at 15% 0%, #2a2a2e 0%, transparent 70%), radial-gradient(60% 60% at 100% 100%, #1c1c20 0%, transparent 70%), #000' },
  { id: 'dourado', nome: 'Dourado Elite', css: 'radial-gradient(55% 50% at 0% 0%, rgba(214,163,105,.38) 0%, transparent 70%), radial-gradient(45% 55% at 100% 100%, rgba(214,163,105,.22) 0%, transparent 70%), #000' },
  { id: 'aurora', nome: 'Aurora', css: 'radial-gradient(50% 55% at 10% 10%, rgba(139,92,246,.42) 0%, transparent 70%), radial-gradient(50% 50% at 90% 20%, rgba(56,189,248,.28) 0%, transparent 70%), radial-gradient(60% 50% at 60% 100%, rgba(236,72,153,.22) 0%, transparent 70%), #000' },
  { id: 'oceano', nome: 'Oceano', css: 'radial-gradient(70% 60% at 20% 0%, rgba(37,99,235,.42) 0%, transparent 70%), radial-gradient(60% 60% at 100% 100%, rgba(14,165,233,.25) 0%, transparent 70%), #000' },
  { id: 'floresta', nome: 'Floresta', css: 'radial-gradient(65% 60% at 0% 100%, rgba(16,185,129,.35) 0%, transparent 70%), radial-gradient(55% 55% at 100% 0%, rgba(132,204,22,.18) 0%, transparent 70%), #000' },
  { id: 'por-do-sol', nome: 'Pôr do sol', css: 'radial-gradient(60% 55% at 100% 0%, rgba(249,115,22,.40) 0%, transparent 70%), radial-gradient(55% 60% at 0% 100%, rgba(225,29,72,.30) 0%, transparent 70%), #000' },
  { id: 'imagem', nome: 'A minha imagem', css: '' },
]

export const fundoGuardado = (): string => (FUNDOS.some((f) => f.id === ler('elite.fundo')) ? ler('elite.fundo')! : 'preto')
export const imagemGuardada = (): string | null => ler('elite.fundo.img')
export const escuroGuardado = (): number => {
  const n = Number(ler('elite.fundo.escuro'))
  return Number.isFinite(n) && ler('elite.fundo.escuro') !== null ? Math.min(90, Math.max(0, n)) : 40
}

export function aplicarFundo(id: string, guardar = true): void {
  const img = imagemGuardada()
  const f = FUNDOS.find((x) => x.id === id && (x.id !== 'imagem' || img)) ?? FUNDOS[0]!
  const s = document.documentElement.style
  const esc = escuroGuardado() / 100
  const css = f.id === 'imagem' ? `linear-gradient(rgba(0,0,0,${esc}), rgba(0,0,0,${esc})), url("${img}") center / cover no-repeat` : f.css
  s.setProperty('--app-bg', css)
  // Com um fundo que não é preto, os painéis ficam translúcidos para o fundo se ver.
  document.body.classList.toggle('fundo-on', f.id !== 'preto')
  if (guardar) gravar('elite.fundo', f.id)
}

export function guardarEscuro(n: number): void {
  gravar('elite.fundo.escuro', String(n))
  aplicarFundo(fundoGuardado(), false)
}

/** Lê a imagem escolhida, reduz para 2560 px de largura em JPEG e guarda neste PC. */
export async function guardarImagem(ficheiro: File): Promise<void> {
  if (!ficheiro.type.startsWith('image/')) throw new Error('Escolhe um ficheiro de imagem (JPG, PNG ou WebP).')
  const url = URL.createObjectURL(ficheiro)
  try {
    const im = new Image()
    im.src = url
    await im.decode()
    const k = Math.min(1, 2560 / im.naturalWidth)
    const c = document.createElement('canvas')
    c.width = Math.round(im.naturalWidth * k)
    c.height = Math.round(im.naturalHeight * k)
    c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height)
    let q = 0.86
    let dados = c.toDataURL('image/jpeg', q)
    while (dados.length > 3_500_000 && q > 0.4) dados = c.toDataURL('image/jpeg', (q -= 0.12))
    try {
      localStorage.setItem('elite.fundo.img', dados)
    } catch {
      throw new Error('A imagem é grande demais para guardar. Experimenta uma mais pequena.')
    }
  } finally {
    URL.revokeObjectURL(url)
  }
  aplicarFundo('imagem')
}
