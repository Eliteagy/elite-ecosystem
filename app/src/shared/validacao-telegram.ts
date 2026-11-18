import type { Dimensao, Veredicto } from './tipos'
import { CODIGOS_DIMENSAO } from './validacao'

/** Um veredicto lido de uma linha "ADS: ...". `codigo` vem do mapa de numeracao do lote. */
export interface VeredictoLido {
  numero: number
  codigo: string
  dimensao: Dimensao
  veredicto: Veredicto
  motivo?: string
}
export interface LinhaLida {
  linha: string
  /** Vazio quando a linha gerou uma pergunta (nada dela se grava). */
  veredictos: VeredictoLido[]
  pergunta?: string
}
export interface ResultadoParse {
  linhas: LinhaLida[]
  veredictos: VeredictoLido[]
  perguntas: string[]
}

const PREFIXO = /^\s*ADS\s*:\s*/i
const OK_TUDO = /^(ok|✓|✔|✅|👍)(\s+tudo)?\s*$/i
// letra da dimensao + marca obrigatoria. "x" so conta como marca quando nao e o inicio de uma palavra ("c x", "cx", "xx").
const DIM = /^([iecdxr])\s*(✗|✘|✖|✕|×|❌|x(?![a-zà-ÿ])|nao(?![a-z])|não(?![a-zà-ÿ])|ok(?![a-z])|✓|✔|✅)\s*/i
const MARCA_OK = /^(ok|✓|✔|✅)$/i

const pergunta = (linha: string, porque: string): LinhaLida => ({ linha, veredictos: [], pergunta: `"${linha.trim()}": ${porque}` })

function lerLinha(texto: string, mapa: Record<string, string>): LinhaLida {
  const corpo = texto.replace(PREFIXO, '').trim()
  const m = /^(\d+)\s*[:.\-)]?\s*(.*)$/.exec(corpo)
  if (!m) return pergunta(texto, 'não percebi o número do anúncio no início da linha')
  const numero = Number(m[1])
  const codigo = mapa[String(numero)]
  if (!codigo) return pergunta(texto, `o número ${numero} não está no último lote`)
  const resto = (m[2] ?? '').trim()
  if (!resto) return pergunta(texto, 'faltou o veredicto (ok, ou uma dimensão com ✓/✗ e o motivo)')
  if (OK_TUDO.test(resto)) return { linha: texto, veredictos: CODIGOS_DIMENSAO.map((dimensao) => ({ numero, codigo, dimensao, veredicto: 'ok' as const })) }

  // Segmentos separados por virgula/ponto e virgula; um segmento sem dimensao continua o motivo do anterior ("d✗ ilegível, de longe").
  const segs: Array<{ dimensao: Dimensao | 'tudo'; veredicto: Veredicto; motivo: string }> = []
  for (const bruto of resto.split(/[,;]/)) {
    const seg = bruto.trim()
    if (!seg) continue
    const d = DIM.exec(seg)
    if (d) {
      const marca = (d[2] as string).toLowerCase()
      segs.push({ dimensao: (d[1] as string).toLowerCase() as Dimensao, veredicto: MARCA_OK.test(marca) ? 'ok' : 'nao', motivo: seg.slice(d[0].length).trim() })
    } else if (OK_TUDO.test(seg)) {
      segs.push({ dimensao: 'tudo', veredicto: 'ok', motivo: '' })
    } else if (segs.length > 0 && segs[segs.length - 1]!.veredicto === 'nao') {
      const ult = segs[segs.length - 1]!
      ult.motivo = `${ult.motivo}, ${seg}`.replace(/^, /, '')
    } else {
      return pergunta(texto, `não percebi "${seg}" (esperava uma dimensão i/e/c/d/x/r com ✓ ou ✗, e o motivo no ✗)`)
    }
  }
  if (segs.length === 0) return pergunta(texto, 'não percebi o veredicto')

  const final = new Map<Dimensao, VeredictoLido>()
  for (const s of segs) {
    const alvos = s.dimensao === 'tudo' ? CODIGOS_DIMENSAO : [s.dimensao]
    for (const dimensao of alvos) {
      if (s.veredicto === 'nao' && !s.motivo) return pergunta(texto, `a dimensão ${dimensao}✗ precisa de motivo (um toque basta: "fraca", "ilegível"...)`)
      const anterior = final.get(dimensao)
      if (anterior && s.dimensao !== 'tudo' && anterior.veredicto !== s.veredicto) return pergunta(texto, `a dimensão ${dimensao} aparece com ✓ e ✗ na mesma linha`)
      if (s.dimensao === 'tudo' && anterior) continue
      final.set(dimensao, { numero, codigo, dimensao, veredicto: s.veredicto, ...(s.veredicto === 'nao' ? { motivo: s.motivo } : {}) })
    }
  }
  return { linha: texto, veredictos: [...final.values()] }
}

/**
 * Le as linhas "ADS: 2 c✗ não sou eu" de um texto. `mapa` = numeracao do lote ({"1": "VET_VEN_161", ...}).
 * Nunca adivinha: uma linha duvidosa nao grava nada e volta como pergunta.
 * Linhas sem o prefixo ADS: so contam depois da primeira linha com prefixo no mesmo texto (resposta em varias linhas).
 */
export function lerLinhasTelegram(texto: string, mapa: Record<string, string>): ResultadoParse {
  const linhas: LinhaLida[] = []
  let emADS = false
  for (const l of texto.split(/\r?\n/)) {
    if (!l.trim()) continue
    if (PREFIXO.test(l)) emADS = true
    else if (!emADS || !/^\s*\d/.test(l)) continue
    linhas.push(lerLinha(l, mapa))
  }
  return { linhas, veredictos: linhas.flatMap((l) => l.veredictos), perguntas: linhas.flatMap((l) => (l.pergunta ? [l.pergunta] : [])) }
}
