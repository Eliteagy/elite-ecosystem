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
}
