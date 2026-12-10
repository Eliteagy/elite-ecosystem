// Elite Ecosystem: área Conteúdo (hooks de anúncios, estratégias de conteúdo, carrosséis).
// Tipos partilhados entre main, preload e renderer. Tudo o que vem do renderer é validado no main.

export const TIPOS_HOOK = ['resultado', 'curiosidade', 'dor', 'prova', 'contraste', 'pergunta'] as const
export type TipoHook = (typeof TIPOS_HOOK)[number]

export const NOME_TIPO_HOOK: Record<TipoHook, string> = {
  resultado: 'Resultado',
  curiosidade: 'Curiosidade',
  dor: 'Dor',
  prova: 'Prova',
  contraste: 'Contraste',
  pergunta: 'Pergunta',
}

export interface Hook {
  id: number
  texto: string
  tipo: TipoHook
  /** Ex.: "Hook 1", "Hook 2" de uma estrutura. Vazio quando é um hook solto. */
  papel: string
  nicho: string
  /** Para quem é (nome do cliente/perfil). Vazio = geral. */
  perfil: string
  /** De onde veio: "Vault · frameworks", "Reel Df8OL", "Gerado · Gemini"... */
  fonte: string
  funcionou: boolean
  /** Prova de que funcionou: "182 mil views", "41 leads", link do post. */
  nota: string
  criadoEm: string
}

export interface HookEntrada {
  id?: number
  texto: string
  tipo: TipoHook
  papel?: string
  nicho?: string
  perfil?: string
  fonte?: string
  funcionou?: boolean
  nota?: string
}

export interface PassoEstrutura {
  titulo: string
  exemplo: string
}

export interface EstruturaAnuncio {
  id: number
  nome: string
  resumo: string
  formato: string
  passos: PassoEstrutura[]
  fonte: string
}

export interface PedidoGerarHooks {
  tema: string
  tipo?: TipoHook
  nicho: string
  perfil: string
  publico: string
  oferta: string
  n: number
  /** Hook de partida ("gerar mais como este"). */
  base?: string
}

export interface PedidoAnuncioEstrutura {
  estruturaId: number
  cliente: string
  nicho: string
  publico: string
  oferta: string
  tema: string
  duracaoSeg: number
}

export interface AnuncioEstrutura {
  titulo: string
  partes: Array<{ passo: string; texto: string; ecra?: string }>
  modelo: string
}

// ── Estratégias ─────────────────────────────────────────────────────────────
export const TIPOS_DIA = ['mantra', 'interesse', 'ao-vivo', 'topo', 'meio', 'fundo'] as const
export type TipoDia = (typeof TIPOS_DIA)[number]
export const NOME_TIPO_DIA: Record<TipoDia, string> = {
  mantra: 'Mantra',
  interesse: 'Interesse',
  'ao-vivo': 'Ao vivo',
  topo: 'Topo de funil',
  meio: 'Meio de funil',
  fundo: 'Fundo de funil',
}

export interface ModeloEstrategia {
  id: string
  nome: string
  resumo: string
  /** Tipo de conteúdo de segunda a domingo. */
  semana: TipoDia[]
  fonte: string
}

/** Mantra 3-2-2 (reel Dexv8) e funil 70-20-10. Seg a dom. */
export const MODELOS_ESTRATEGIA: ModeloEstrategia[] = [
  {
    id: 'mantra-322',
    nome: 'Mantra 3-2-2',
    resumo: '3 dias o mantra (a ideia que torna a compra inevitável) em formatos diferentes, 2 dias interesses pessoais (ligação humana), 2 dias conteúdo ao vivo (o ofício a acontecer).',
    semana: ['mantra', 'ao-vivo', 'mantra', 'interesse', 'mantra', 'ao-vivo', 'interesse'],
    fonte: 'Reel Dexv8o1saF2',
  },
  {
    id: 'funil-70-20-10',
    nome: 'Funil 70-20-10',
    resumo: '70 % topo de funil (alcance), 20 % meio (confiança e prova), 10 % fundo (oferta e chamada à ação).',
    semana: ['topo', 'topo', 'meio', 'topo', 'topo', 'meio', 'fundo'],
    fonte: 'Elite Agency',
  },
]

export const DIAS_SEMANA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'] as const

export interface DiaEstrategia {
  dia: (typeof DIAS_SEMANA)[number]
  tipo: TipoDia
  formato: string
  ideia: string
  hook: string
}

export interface Estrategia {
  id: number
  modelo: string
  cliente: string
  mantra: string
  interesses: string[]
  aoVivo: string[]
  semana: DiaEstrategia[]
  criadoEm: string
}

export interface PedidoEstrategia {
  modelo: string
  cliente: string
  nicho: string
  publico: string
  oferta: string
  mantra: string
  interesses: string[]
  aoVivo: string[]
}

export interface PedidoMantra {
  cliente: string
  nicho: string
  publico: string
  oferta: string
}

// ── Carrosséis ──────────────────────────────────────────────────────────────
export const FUNIS = ['topo', 'meio', 'fundo'] as const
export type Funil = (typeof FUNIS)[number]

export interface TemplateCarrossel {
  id: string
  funil: Funil
  nome: string
  resumo: string
  slides: number
}

export const TEMPLATES_CARROSSEL: TemplateCarrossel[] = [
  { id: 'lista', funil: 'topo', nome: 'Lista', resumo: '“5 erros que…” um ponto por slide', slides: 7 },
  { id: 'mito-verdade', funil: 'topo', nome: 'Mito vs verdade', resumo: 'Desmonta crenças do público', slides: 7 },
  { id: 'erro-comum', funil: 'topo', nome: 'Erro comum', resumo: 'Dor, porquê e correção', slides: 6 },
  { id: 'opiniao', funil: 'topo', nome: 'Opinião forte', resumo: 'Uma tese que polariza, com argumentos', slides: 6 },
  { id: 'passo-a-passo', funil: 'meio', nome: 'Passo a passo', resumo: 'Método em passos, um por slide', slides: 7 },
  { id: 'caso', funil: 'meio', nome: 'Caso real', resumo: 'Situação, o que fizemos, resultado', slides: 6 },
  { id: 'antes-depois', funil: 'meio', nome: 'Antes / depois', resumo: 'Transformação com o mecanismo no meio', slides: 6 },
  { id: 'comparacao', funil: 'meio', nome: 'Comparação', resumo: 'Opção A vs opção B, quem ganha', slides: 6 },
  { id: 'prova-cta', funil: 'fundo', nome: 'Prova + oferta', resumo: 'Resultados, oferta, objeções e CTA', slides: 6 },
  { id: 'objecoes', funil: 'fundo', nome: 'Objeções', resumo: 'As dúvidas que travam a compra, respondidas', slides: 6 },
]

export interface Slide {
  titulo: string
  texto: string
  /** Imagem do slide: caminho relativo na pasta imgs/ ou vazio. */
  imagem: string
  /** Pesquisa de imagem em inglês (Openverse). Guardada para sobreviver a um reinício da app. */
  consulta?: string
}

export interface Carrossel {
  id: number
  template: string
  cliente: string
  tema: string
  handle: string
  slides: Slide[]
  exportadoEm: string | null
  pasta: string | null
  criadoEm: string
}

export interface PedidoCarrossel {
  template: string
  cliente: string
  nicho: string
  publico: string
  oferta: string
  tema: string
  handle: string
}

export interface ResultadoExport {
  pasta: string
  ficheiros: string[]
}

export interface ApiConteudo {
  hooks: {
    listar(): Promise<Hook[]>
    guardar(h: HookEntrada): Promise<Hook>
    apagar(id: number): Promise<boolean>
    marcar(id: number, funcionou: boolean, nota: string): Promise<Hook>
    gerar(p: PedidoGerarHooks): Promise<{ hooks: Hook[]; modelo: string }>
    estruturas(): Promise<EstruturaAnuncio[]>
    anuncio(p: PedidoAnuncioEstrutura): Promise<AnuncioEstrutura>
  }
  estrategias: {
    listar(): Promise<Estrategia[]>
    gerar(p: PedidoEstrategia): Promise<Estrategia>
    mantra(p: PedidoMantra): Promise<string[]>
    apagar(id: number): Promise<boolean>
    exportar(id: number): Promise<string>
  }
  carrosseis: {
    listar(): Promise<Carrossel[]>
    escrever(p: PedidoCarrossel): Promise<Carrossel>
    guardar(id: number, slides: Slide[], handle: string): Promise<Carrossel>
    preencherImagens(id: number): Promise<Carrossel>
    imagens(): Promise<Record<string, string>>
    exportar(id: number): Promise<ResultadoExport>
    abrirPasta(id: number): Promise<boolean>
    apagar(id: number): Promise<boolean>
  }
}
