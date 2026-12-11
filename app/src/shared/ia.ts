/** Área IA da Elite Ecosystem: o que o servidor do Agent Floor devolve ao Comando, às 4 IAs e ao Guia. */

export interface TrabalhadorIA {
  id: string
  kind: 'gpt' | 'gemini' | 'deepseek' | 'claude' | 'agent'
  label: string
  description?: string
}

export interface PassoIA {
  n: number
  worker: string
  kind: TrabalhadorIA['kind']
  label: string
  task: string
  status: 'queued' | 'working' | 'done' | 'error' | 'cancelled'
  output: string
  error: string
  startedAt?: number
  endedAt?: number
}

export type ModoIA = 'diretor' | 'comparar'

export interface OrdemIA {
  id: string
  text: string
  mode?: ModoIA
  full?: boolean
  phase: 'planning' | 'working' | 'synth' | 'done' | 'error' | 'cancelled'
  plan: string
  open?: string[]
  attachments?: { path: string; kind: 'folder' | 'file' }[]
  steps: PassoIA[]
  final: string
  error: string
  startedAt: number
  endedAt?: number
  updatedAt: number
}

export interface EstadoComando {
  run: OrdemIA | null
  workers: TrabalhadorIA[]
}

/** url/local/repo/folder abrem no Brave ou no Explorador; app arranca o programa; chat abre o Claude Code na pasta. */
export type AlvoGuia = 'url' | 'local' | 'repo' | 'folder' | 'app' | 'chat'

export interface ProjetoGuia {
  id: string
  name: string
  type: 'site' | 'app' | 'video' | 'departamento'
  client: string
  status: string
  url: string
  local: string
  repo: string
  notes: string
  folder: string
  folderName: string
  /** Como abrir o programa: ficheiro de arranque na pasta ou "npm:<script>"; vazio = sem botão Abrir app. */
  start: string
}

export interface AgenteAtivo {
  id: string
  nome: string
  papel: string
  estado: string
  atividade: string
}

export interface HorarioRotina {
  type: 'diario' | 'intervalo'
  time?: string
  /** 0 = domingo … 6 = sábado; vazio = todos os dias. */
  days?: number[]
  hours?: number
}

export interface Rotina {
  id: string
  name: string
  text: string
  mode: ModoIA
  workers: string[]
  schedule: HorarioRotina
  enabled: boolean
  lastRunAt: number
  lastStatus: string
  nextAt?: number
  running?: boolean
}

export interface EstadoRotinas {
  routines: Rotina[]
  history: Array<OrdemIA & { source?: string; routineId?: string; name?: string }>
  usedToday: number
  maxPerDay: number
}

export interface ApiIA {
  rotinas(): Promise<EstadoRotinas>
  rotinaGuardar(r: Partial<Rotina> & { name: string; text: string; schedule: HorarioRotina }): Promise<{ routine: Rotina }>
  rotinaApagar(id: string): Promise<unknown>
  rotinaCorrer(id: string): Promise<unknown>
  comando(): Promise<EstadoComando>
  comandoEnviar(p: { text: string; workers: string[]; paths: string[]; mode: ModoIA; full: boolean }): Promise<{ run: OrdemIA }>
  comandoCancelar(): Promise<unknown>
  comandoAquecer(): Promise<unknown>
  transcrever(audioBase64: string): Promise<{ text: string }>
  escolherAnexos(tipo: 'pasta' | 'ficheiro'): Promise<string[]>
  guia(): Promise<{ projects: ProjetoGuia[] }>
  guiaAbrir(id: string, alvo: AlvoGuia): Promise<unknown>
  agentes(): Promise<AgenteAtivo[]>
}

// ── Skills (11/12/2026): biblioteca pública do skills.sh, só para procurar e ler ───────────────
export interface SkillCatalogo {
  /** dono/repo/skill, como no skills.sh */
  id: string
  source: string
  skillId: string
  name: string
  installs: number
  oficial: boolean
  /** já existe em ~/.claude/skills (mesmo nome) */
  instalada: boolean
}
export interface DetalheSkill {
  id: string
  descricao: string
  /** texto do SKILL.md sem o cabeçalho (pode vir vazio se o repo tiver outra estrutura) */
  corpo: string
  urlSkillsSh: string
  urlGithub: string
  comando: string
}
export interface ApiSkills {
  procurar(q: string): Promise<SkillCatalogo[]>
  detalhe(id: string): Promise<DetalheSkill>
  preparar(id: string): Promise<PreparacaoSkill>
  instalar(id: string, departamento: DepartamentoPredio): Promise<ResultadoInstalar>
}

/** Departamentos do prédio do Agent Floor (cada um tem um escritório "<Dept> Instaladas"). */
export const DEPARTAMENTOS_PREDIO = [
  { id: 'vendas', nome: 'Vendas' },
  { id: 'edicao', nome: 'Edição de Vídeo' },
  { id: 'social', nome: 'Redes Sociais' },
  { id: 'ads', nome: 'Meta e Google Ads' },
  { id: 'financas', nome: 'Finanças' },
  { id: 'trading', nome: 'Trading' },
  { id: 'prog', nome: 'Programação' },
  { id: 'direcao', nome: 'Direção' },
  { id: 'imob', nome: 'Imobiliário' },
  { id: 'geral', nome: 'Geral' },
] as const
export type DepartamentoPredio = (typeof DEPARTAMENTOS_PREDIO)[number]['id']
export const eDepartamentoPredio = (v: unknown): v is DepartamentoPredio => DEPARTAMENTOS_PREDIO.some((d) => d.id === v)

// Ordem importa: o primeiro que bate ganha (ads antes de social, imobiliário antes de vendas).
const PISTAS: Array<[DepartamentoPredio, RegExp]> = [
  ['imob', /imobili|real.?estate|property|propert(y|ies)|listing|realtor|housing/i],
  ['ads', /\bads?\b|advert|meta.?ads|google.?ads|ppc|paid|campaign|an[uú]ncio|tr[aá]fego/i],
  ['edicao', /video|v[ií]deo|\bedit|remotion|ffmpeg|caption|legenda|\bmotion|animat|premiere|after.?effects|davinci|blender|\baudio|\bmusic|\bvoice|thumbnail|\bshorts?\b|\breels?\b/i],
  ['social', /social|instagram|tiktok|linkedin|youtube|twitter|content|conte[uú]do|seo|newsletter|copywrit|hook|carousel|influenc/i],
  ['vendas', /sales|vendas|lead|prospect|cold.?(email|call)|crm|outbound|pipeline|proposal|proposta|objec|deal|follow.?up/i],
  ['financas', /financ|invoice|fatura|tax|fiscal|iva|accounting|contab|cash.?flow|pricing|budget/i],
  ['trading', /trading|trade|stock|crypto|backtest|portfolio|invest|market.?data|candlestick/i],
  ['prog', /code|coding|program|react|next\.?js|typescript|python|rust|\bgo\b|api|backend|frontend|database|sql|test|debug|security|deploy|git|docker|devops|refactor|lint/i],
  ['direcao', /strategy|estrat[eé]g|ceo|leadership|okr|planning|plano|management|gest[aã]o|team|decision/i],
]

/** Departamento sugerido a partir do nome e da descrição da skill (o Gui pode trocar). */
export function sugerirDepartamento(nome: string, descricao = ''): DepartamentoPredio {
  const t = `${nome.replace(/[-_]+/g, ' ')} ${descricao}`
  for (const [d, re] of PISTAS) if (re.test(t)) return d
  return 'geral'
}

export interface ResultadoInstalar {
  ok: true
  destinos: string[]
  /** sentada = já aparece no prédio; ja_estava = o prédio já a tinha; na_fila = o Agent Floor estava desligado, entra quando ligar */
  predio: { estado: 'sentada' | 'ja_estava' | 'na_fila'; departamento: DepartamentoPredio; erro?: string }
}

export interface PreparacaoSkill {
  id: string
  nome: string
  ficheiros: Array<{ caminho: string; bytes: number }>
  bytes: number
  /** coisas a rever antes de instalar (scripts, comandos de rede, apagar ficheiros…) */
  avisos: string[]
  /** razão para não deixar instalar (binários, já existe, demasiado grande) */
  bloqueio: string | null
  destinos: string[]
  /** departamento do prédio sugerido para esta skill */
  departamento: DepartamentoPredio
}
