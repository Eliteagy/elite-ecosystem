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
  instalar(id: string): Promise<{ ok: true; destinos: string[] }>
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
}
