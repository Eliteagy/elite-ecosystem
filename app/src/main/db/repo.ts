import type { RegistoVeredicto } from '../../shared/biblioteca'
import type { Ficha } from '../../shared/ficha'
import type { EntradaVeredicto } from '../criativos/validacao'
import type { EntradaMeuTemplate, MeuTemplate, VersaoCriativo, EstadoValidacao, FiltroFila, LinhaPlacar, Validacao, Criativo, CriativoEntrada, EstadoCriativo, Espaco, Marca, NovoRegistoMotor, Prova, RegistoMotor, Script, ScriptEntrada, Tarefa } from '../../shared/tipos'

/** Toda a persistência passa por aqui: o motor SQLite pode trocar-se sem mexer no resto. */
export interface Repo {
  migrar(): void
  semear(): void
  listarEspacos(): Espaco[]
  listarMarcas(espacoId: number): Marca[]
  listarProvas(marcaId: number): Prova[]
  /** Ficha do negocio do espaco (a marca unica do espaco). Campos em falta voltam vazios. */
  lerFicha(espacoId: number): Ficha
  /** Valida (so as 15 chaves, strings, aparadas) e grava; devolve o que ficou guardado. */
  guardarFicha(espacoId: number, entrada: unknown): Ficha
  /** Veredictos do dono sobre os vencedores, por nome de pasta. */
  lerVeredictos(): Record<string, RegistoVeredicto>
  /** Valida e grava (substitui o anterior da mesma pasta); devolve o registo guardado. */
  guardarVeredicto(pasta: unknown, veredicto: unknown, nota: unknown): RegistoVeredicto
  registarMotor(r: NovoRegistoMotor): number
  ultimosRegistos(n: number): RegistoMotor[]
  criarTarefa(tipo: string, payload: unknown): Tarefa
  obterTarefa(id: number): Tarefa | null
  /** fila -> a_correr, atomico; devolve null se a fila esta vazia. */
  reclamarProxima(): Tarefa | null
  marcarFeita(id: number, resultado: unknown): void
  marcarFalhou(id: number, erro: string, resultado?: unknown): void
  /** a_correr orfas (processo morreu) voltam a fila; devolve quantas. */
  retomarOrfas(): number
  contarTarefas(estado: Tarefa['estado']): number
  listarScripts(espacoId: number): Script[]
  obterScript(id: number): Script | null
  /** Sem id cria; com id actualiza (nunca toca no video_path). */
  guardarScript(s: ScriptEntrada): Script
  ligarVideo(id: number, caminho: string | null): Script | null
  /** Liga (ou com null desliga) o video montado de uma variante; null se o script ou a variante nao existem. */
  ligarVideoVariante(id: number, codigo: string, caminho: string | null): Script | null
  listarCriativos(espacoId: number): Criativo[]
  obterCriativo(id: number): Criativo | null
  guardarCriativo(c: CriativoEntrada): Criativo
  duplicarCriativo(id: number): Criativo | null
  guardarVersao(criativoId: number, rotulo?: string): void
  listarVersoes(criativoId: number): VersaoCriativo[]
  listarMeusTemplates(espacoId: number): MeuTemplate[]
  guardarMeuTemplate(t: EntradaMeuTemplate): MeuTemplate
  definirEstadoCriativo(id: number, estado: EstadoCriativo): Criativo | null
  ligarPngCriativo(id: number, caminho: string | null): void
  registarVeredicto(e: EntradaVeredicto): { validacao: Validacao; estado: EstadoValidacao }
  historicoValidacao(criativoId: number): Validacao[]
  estadoValidacao(criativoId: number): EstadoValidacao
  estadosValidacao(espacoId: number): Record<number, EstadoValidacao>
  filaValidacao(f: FiltroFila): Criativo[]
  placarValidacao(espacoId: number): LinhaPlacar[]
  /** Gate do Export: so um criativo Aprovado se exporta. */
  podeExportar(criativoId: number): { ok: true } | { ok: false; erro: string }
  escreverAprendizagem(ficheiro: string): string
  fechar(): void
}
