import type { BlocoScript, CorpoScript, CtaScript, GanchoScript, VarianteScript } from '../../shared/tipos'

/** Forma minima de banco.json (campanhas/banco): so o que o import le. Texto PT-PT copiado verbatim, nunca reescrito. */
export interface BancoNicho {
  nome: string
  sigla: string
  primario: string
  ganchos: Array<{ id: string; angulo: string; fala: string; motion: string }>
  corpos: Array<{ id: string; blocos: BlocoScript[] }>
  ctas: Array<{ id: string; fala: string; motion: string }>
  form: Array<{ pergunta: string; tipo: string; opcoes: string[] }>
}
export interface Banco {
  nichos: Record<string, BancoNicho>
}

export interface ScriptDoBanco {
  chave: string
  titulo: string
  prefixo: string
  ganchos: GanchoScript[]
  corpos: CorpoScript[]
  ctas: CtaScript[]
  variantes: VarianteScript[]
  notas: string
}

/** Prefixo do codigo (e do nome do anuncio na Meta) e titulo por nicho, na ordem de importacao. */
export const NICHOS_IMPORTADOS: Array<{ chave: string; prefixo: string; titulo: string }> = [
  { chave: 'oficinas', prefixo: 'OFI', titulo: 'Oficinas — vídeo split (anúncio)' },
  { chave: 'oticas', prefixo: 'OTI', titulo: 'Óticas — vídeo split (anúncio)' },
  { chave: 'fisio', prefixo: 'FIS', titulo: 'Fisioterapia — vídeo split (anúncio)' },
  { chave: 'ginasios', prefixo: 'GIN', titulo: 'Ginásios — vídeo split (anúncio)' },
  { chave: 'seguros', prefixo: 'SEG', titulo: 'Seguros — vídeo split (anúncio)' },
]

export const NOTA_RONDA_BANCO = 'Ronda 1: 3 ganchos com B1 e C1. Ronda 2: o gancho vencedor com C1 vs C2.'

export function notasDoNicho(n: BancoNicho): string {
  const perguntas = n.form.map((f, i) => `${i + 1}. ${f.pergunta} — ${f.opcoes.join(' | ')}`).join('\n')
  return `Texto principal\n${n.primario}\n\nPerguntas do formulário\n${perguntas}\n\nRonda\n${NOTA_RONDA_BANCO}`
}

export function scriptsDoBanco(banco: Banco): ScriptDoBanco[] {
  return NICHOS_IMPORTADOS.flatMap((m) => {
    const n = banco.nichos[m.chave]
    if (!n) return []
    return [
      {
        chave: m.chave,
        titulo: m.titulo,
        prefixo: m.prefixo,
        ganchos: n.ganchos.map((g) => ({ id: g.id, texto: g.fala, angulo: g.angulo, motion: g.motion })),
        corpos: n.corpos.map((c) => ({ id: c.id, nome: 'Corpo principal', blocos: c.blocos.map((b) => ({ tempo: b.tempo, fala: b.fala, motion: b.motion })) })),
        ctas: n.ctas.map((c) => ({ id: c.id, texto: c.fala, motion: c.motion })),
        variantes: n.ganchos.slice(0, 3).map((g) => ({
          codigo: `${m.prefixo}_${g.id}_B1_C1`, gancho: g.id, corpo: 'B1', cta: 'C1', estado: 'to-record' as const, testar: true, videoPath: null, notas: '',
        })),
        notas: notasDoNicho(n),
      },
    ]
  })
}
