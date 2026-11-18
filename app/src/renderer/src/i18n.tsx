import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { traduzir, type Lang } from './i18n-dic'

const CHAVE = 'asai-lang'
const inicial = (): Lang => {
  try {
    return localStorage.getItem(CHAVE) === 'en' ? 'en' : 'pt'
  } catch {
    return 'pt'
  }
}

interface Ctx {
  lang: Lang
  setLang: (l: Lang) => void
  t: (chave: string, vars?: Record<string, string | number>) => string
}
const I18n = createContext<Ctx>({ lang: 'pt', setLang: () => undefined, t: (c) => c })

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setL] = useState<Lang>(inicial)
  const setLang = useCallback((l: Lang) => {
    setL(l)
    try {
      localStorage.setItem(CHAVE, l)
    } catch {
      // sem armazenamento: a lingua vale so nesta sessao
    }
  }, [])
  const v = useMemo<Ctx>(() => ({ lang, setLang, t: (c, vars) => traduzir(lang, c, vars) }), [lang, setLang])
  return <I18n.Provider value={v}>{children}</I18n.Provider>
}

export const useT = (): Ctx => useContext(I18n)
