export const TIMEOUT_DEFEITO_MS = 120_000

export type ComTimeout<T> = { timedOut: false; valor: T } | { timedOut: true }

/** Defesa 2: tempo maximo por chamada. Ao expirar corre `aoExpirar` (mata o processo) e devolve timedOut. */
export function comTimeout<T>(p: Promise<T>, ms: number, aoExpirar: () => void): Promise<ComTimeout<T>> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      aoExpirar()
      resolve({ timedOut: true })
    }, ms)
    p.then(
      (valor) => {
        clearTimeout(t)
        resolve({ timedOut: false, valor })
      },
      (e: unknown) => {
        clearTimeout(t)
        reject(e)
      },
    )
  })
}
