import type { ApiStoryboard } from './storyboard'
import type { ApiEstudo } from './estudo'
import type { ApiIA, ApiSkills } from './ia'
import type { Ficha } from './ficha'
import type { ApiConteudo } from './conteudo'
import type { ApiPesquisa } from './pesquisa'
import type { ApiEmails } from './emails'
import type { ApiPublicar } from './publicar'
import type { ApiDescarregar } from './descarregar'
import type { ApiNotion } from './notion'
import type { DadosBiblioteca, RegistoVeredicto, VeredictoVencedor } from './biblioteca'

export type NomeMotor = 'claude' | 'codex'

export interface ItemLote {
  id: number
  codigo: string
  ok: boolean
  erro?: string
}
export interface ResultadoLote {
  pasta: string | null
  itens: ItemLote[]
}

export type TipoErro =
  | 'sem_sessao'
  | 'limite'
  | 'binario_nao_encontrado'
  | 'timeout'
  | 'json_invalido'
  | 'sem_saida'
  | 'falha_processo'

export interface ErroMotor {
  tipo: TipoErro
  mensagem: string
}

export interface Tokens {
  entrada: number
  cacheCriacao: number
  cacheLeitura: number
  saida: number
  total: number
}

export interface PedidoMotor {
  motor: NomeMotor
  papel: string
  prompt: string
  esquema: object
  systemPrompt: string
  modelo?: string
  timeoutMs?: number
}

export interface ResultadoMotor {
  ok: boolean
  saida: unknown
  erro: ErroMotor | null
  ms: number
  custoUsd: number | null
  tokens: Tokens
  bruto: string
  alarmeCusto: boolean
  tentativas: number
}

export interface Espaco {
  id: number
  nome: string
  sigla: string
}

export interface Marca {
  id: number
  espacoId: number
  nome: string
  lingua: string
  descricao: string
}

export type EstadoProva = 'verificada' | 'pendente'

export interface Prova {
  id: number
  marcaId: number
  afirmacao: string
  fonte: string
  cliente: string | null
  estado: EstadoProva
  nota: string | null
}

export interface RegistoMotor {
  id: number
  quando: string
  motor: NomeMotor
  papel: string
  ms: number
  tokensIn: number
  tokensCacheCreate: number
  tokensCacheRead: number
  tokensOut: number
  tokensTotal: number
  custoUsd: number | null
  ok: boolean
  erro: string | null
  alarmeCusto: boolean
  /** Espaco ativo quando a chamada foi feita (Copiloto); null nas chamadas antigas. */
  espacoId?: number | null | undefined
}

export type NovoRegistoMotor = Omit<RegistoMotor, 'id' | 'quando'>

export type EstadoTarefa = 'fila' | 'a_correr' | 'feita' | 'falhou'

export interface Tarefa {
  id: number
  tipo: string
  payload: string
  estado: EstadoTarefa
  tentativas: number
  resultado: string | null
  erro: string | null
}

export interface EventoOperario {
  tarefaId: number
  tipo: string
  estado: EstadoTarefa
}

export interface EstadoMotor {
  motor: NomeMotor
  encontrado: boolean
  caminho: string | null
  versao: string | null
  detalhe: string | null
}

export type EstadoScript = 'draft' | 'recorded' | 'edited'

export type EstadoVariante = 'idea' | 'to-record' | 'recorded' | 'edited' | 'live' | 'paused'

/** gravado: esta peca ja foi gravada (o dono grava pecas, nao variantes inteiras). */
export interface GanchoScript {
  id: string
  texto: string
  /** Angulo do gancho (ex.: pergunta de dor) e motion do topo; opcionais. */
  angulo?: string
  motion?: string
  gravado?: boolean
}

export interface BlocoScript {
  tempo: string
  fala: string
  motion: string
}

export interface CorpoScript {
  id: string
  nome: string
  blocos: BlocoScript[]
  gravado?: boolean
}

export interface CtaScript {
  id: string
  texto: string
  motion: string
  gravado?: boolean
}

/** codigo = prefixo_G_B_C; serve tambem de nome do anuncio na Meta. */
export interface VarianteScript {
  codigo: string
  gancho: string
  corpo: string
  cta: string
  estado: EstadoVariante
  testar: boolean
  videoPath: string | null
  notas: string
}

export interface Script {
  id: number
  espacoId: number
  titulo: string
  formato: string
  estado: EstadoScript
  ganchos: GanchoScript[]
  /** Legado: espelho dos blocos de B1, para leitores antigos. */
  blocos: BlocoScript[]
  prefixo: string
  corpos: CorpoScript[]
  ctas: CtaScript[]
  variantes: VarianteScript[]
  /** Gravacao em bruto (opcional); cada variante montada tem o seu proprio ficheiro. */
  videoPath: string | null
  notas: string
  createdAt: string
  updatedAt: string
}

/** O que o editor envia: sem id cria; o caminho do video so muda por linkVideo/unlinkVideo. */
export type ScriptEntrada = Omit<Script, 'id' | 'videoPath' | 'createdAt' | 'updatedAt' | 'blocos'> & { id?: number }

export interface AvisoFiltro {
  id: string
  categoria: string
  porque: string
  trocar?: string
}

/** O que o editor envia ao gerador: o rascunho actual (titulo, corpo B1, ganchos existentes), nao o que esta guardado. */
export interface PedidoGanchos {
  espacoId: number
  titulo: string
  corpo: string
  existentes: string[]
  motores: NomeMotor[]
  n: number
  angulo?: string
}

export interface CandidatoGancho {
  motor: NomeMotor
  texto: string
  angulo: string
  palavras: number
  avisos: AvisoFiltro[]
  bloqueios: AvisoFiltro[]
}

export interface RelatorioMotorGanchos {
  motor: NomeMotor
  ok: boolean
  erro: ErroMotor | null
  ms: number
  custoUsd: number | null
  tokens: number
  alarmeCusto: boolean
  recebidos: number
  duplicados: number
  aprovados: number
  bloqueados: number
}

export interface ResultadoGanchos {
  aprovados: CandidatoGancho[]
  bloqueados: CandidatoGancho[]
  motores: RelatorioMotorGanchos[]
  custoUsd: number | null
  alarmeCusto: boolean
}

import type { ContextoCopiloto, EventoCopiloto, MensagemCopiloto, ModoCopiloto, ResumoCustos } from './copiloto'

import type { IdsLigacao, LigacaoMeta, MetricaCriativo, ResultadoLeitura, ResultadoLogin, ResultadoTeste } from './meta'
import type { PainelMeta } from './painel'
import type { EntradaRec, Recomendacao, Seguido } from './spy'
import type { ChaveElite, EstadoChaves, PedidoAnuncio, PedidoGuiao, PedidoTendencias, ResultadoAnuncios, ResultadoFonte, ResultadoGuiao } from './elite'

export interface RetratoCaptura {
  capturaId: string
  /** Miniatura em data URI, so para mostrar no formulario. */
  preview: string
}
export interface AnexoRec {
  capturaId?: string
  /** Imagem colada/arrastada (data URI png/jpeg/webp). */
  dataUrl?: string
  /** Ficheiro arrastado (caminho dado pelo preload; o main revalida). */
  caminho?: string
}

export interface ApiAdscale extends ApiConteudo, ApiPesquisa, ApiEmails, ApiPublicar, ApiDescarregar, ApiNotion, ApiStoryboard, ApiEstudo {
  /** Área IA: Comando, 4 IAs, Guia e agentes ativos do Agent Floor (via main). */
  ia: ApiIA
  skills: ApiSkills
  /** Elite Ecosystem: Tendências, Guiões virais (Gemini), CRM e Agent Floor. As chaves só entram; nunca voltam. */
  elite: {
    chaves(): Promise<EstadoChaves>
    guardarChave(nome: ChaveElite, valor: string): Promise<EstadoChaves>
    removerChave(nome: ChaveElite): Promise<EstadoChaves>
    tendencias(p: PedidoTendencias): Promise<ResultadoFonte[]>
    gerarGuiao(p: PedidoGuiao): Promise<ResultadoGuiao>
    gerarAnuncios(p: PedidoAnuncio): Promise<ResultadoAnuncios>
    servicoLocal(nome: 'crm' | 'agentFloor'): Promise<boolean>
    abrirCrm(): Promise<boolean>
    /** Abre o copiloto de chamadas do Agent Floor (janela por cima do Meet). */
    abrirCall(): Promise<void>
    abrirAgentFloor(): Promise<void>
    /** Área IA: arranca o WhatsApp Pro (WA-AKG) ou as Automações (n8n) e devolve o endereço loopback. */
    ligarFerramentaIA(f: 'whatsapp' | 'automacoes' | 'inbox'): Promise<string>
    /** Liga o servidor do Agent Floor na bandeja, sem janela. */
    ligarAgentFloor(): Promise<void>
  }
  /** Agência > Telemóvel: o NectarLink para Windows pela API local dele. */
  telemovel: {
    estado(): Promise<EstadoTelemovel>
    ligar(): Promise<void>
    emparelhar(): Promise<void>
    confirmar(igual: boolean): Promise<void>
    cancelar(): Promise<void>
    /** Eventos do emparelhamento (QR, código, fim). Devolve a função para deixar de ouvir. */
    aoEmparelhar(cb: (e: EventoEmparelhar) => void): () => void
    clipboard(device: string, texto: string): Promise<void>
    ficheiros(device: string): Promise<number>
    tocar(device: string, ligar: boolean): Promise<void>
    desemparelhar(device: string): Promise<void>
    abrirPasta(): Promise<void>
  }
  spy: {
    estilos(): Promise<string[]>
    guardarEstilos(l: string[]): Promise<string[]>
    listar(espacoId: number): Promise<Recomendacao[]>
    contarNovos(espacoId: number): Promise<number>
    importarTelegram(espacoId: number): Promise<{ novos: number; total: number }>
    capturar(webContentsId: number, rect: { x: number; y: number; width: number; height: number }): Promise<RetratoCaptura>
    guardar(e: EntradaRec, anexo: AnexoRec): Promise<Recomendacao>
    estado(espacoId: number, id: string, estado: string): Promise<Recomendacao>
    seguidos(espacoId: number): Promise<Seguido[]>
    seguir(espacoId: number, nome: string): Promise<Seguido[]>
    arquivarSeguido(espacoId: number, id: number): Promise<Seguido[]>
    visitar(espacoId: number, id: number, novos: number | null): Promise<Seguido[]>
    caminhoDe(ficheiro: File): string
  }
  meta: {
    modo(): Promise<'real' | 'fixture'>
    ligacoes(): Promise<LigacaoMeta[]>
    guardarIds(espacoId: number, ids: Partial<IdsLigacao>): Promise<LigacaoMeta>
    /** A chave so entra; nunca volta. */
    guardarToken(espacoId: number, token: string): Promise<LigacaoMeta>
    removerToken(espacoId: number): Promise<LigacaoMeta>
    testar(espacoId: number): Promise<ResultadoTeste>
    lerAgora(espacoId: number): Promise<ResultadoLeitura>
    metricas(espacoId: number): Promise<MetricaCriativo[]>
    /** Painel de desempenho (campanhas > conjuntos > anuncios, totais e series diarias) a partir da ultima leitura completa. */
    painel(espacoId: number): Promise<PainelMeta>
    /** "Ligar com Facebook": abre o login, liga os espacos com conta. A chave nunca volta. */
    entrarComFacebook(): Promise<ResultadoLogin>
    /** Renova a chave expirada: janela escondida, so aparece se a Meta pedir algo. */
    renovar(): Promise<ResultadoLogin>
  }
  copiloto: {
    modo(): Promise<ModoCopiloto>
    definirModo(m: ModoCopiloto): Promise<ModoCopiloto>
    mensagens(espacoId: number): Promise<MensagemCopiloto[]>
    enviar(texto: string, contexto: ContextoCopiloto, aprovarLimite?: boolean): Promise<{ ok: boolean; erro?: string }>
    /** Aprova (ou recusa) uma acao que esperava OK no cartao. */
    confirmar(id: string, aprovar: boolean): Promise<{ ok: boolean; erro?: string }>
    parar(): Promise<void>
    aoEvento(cb: (e: EventoCopiloto) => void): () => void
  }
  custos: {
    resumo(): Promise<ResumoCustos>
    definirLimite(usd: number | null): Promise<ResumoCustos>
  }
  espacos(): Promise<Array<Espaco & { marcas: Marca[] }>>
  criarEspaco(nome: string): Promise<Espaco & { marcas: Marca[] }>
  provas(marcaId: number): Promise<Prova[]>
  ficha: {
    ler(espacoId: number): Promise<Ficha>
    guardar(espacoId: number, ficha: Ficha): Promise<Ficha>
  }
  motores: {
    estado(): Promise<EstadoMotor[]>
    testar(motor: NomeMotor): Promise<ResultadoMotor>
    registo(): Promise<RegistoMotor[]>
  }
  scripts: {
    list(espacoId: number): Promise<Script[]>
    get(id: number): Promise<Script | null>
    save(script: ScriptEntrada): Promise<Script>
    /** Abre o seletor nativo (.mp4/.mov); null se cancelado. */
    linkVideo(id: number): Promise<Script | null>
    unlinkVideo(id: number): Promise<Script | null>
    /** Seletor nativo para o video montado de uma variante; null se cancelado. */
    linkVariantVideo(id: number, codigo: string): Promise<Script | null>
    unlinkVariantVideo(id: number, codigo: string): Promise<Script | null>
  }
  ganchos: {
    gerar(pedido: PedidoGanchos): Promise<ResultadoGanchos>
  }
  criativos: {
    list(espacoId: number): Promise<Criativo[]>
    get(id: number): Promise<Criativo | null>
    save(c: CriativoEntrada): Promise<Criativo>
    duplicate(id: number): Promise<Criativo | null>
    setEstado(id: number, estado: EstadoCriativo): Promise<Criativo | null>
    /** Filtro PT-PT campo a campo (nao grava nada). */
    filtrar(espacoId: number, modelo: string, campos: CamposCriativo): Promise<FiltroCriativo>
    /** Grava e exporta o PNG; recusa se o filtro tem bloqueios. */
    exportarPng(id: number): Promise<ResultadoExport>
    /** Feed + story de varios criativos para <dados>/exportacoes/<carimbo>/; so Aprovados passam. */
    exportarLote(ids: number[]): Promise<ResultadoLote>
    abrirPasta(id: number): Promise<boolean>
    /** Fotos de imgs/ como data URI redimensionada (largura em px). */
    fotos(nomes: string[], largura: number): Promise<Record<string, string>>
    /** Fotos disponiveis em imgs/ (subpastas incluidas), caminhos relativos. */
    listarFotos(): Promise<string[]>
    /** Versoes guardadas (uma por Guardar), mais recente primeiro. */
    versoes(id: number): Promise<VersaoCriativo[]>
    meusTemplates(espacoId: number): Promise<MeuTemplate[]>
    guardarMeuTemplate(t: EntradaMeuTemplate): Promise<MeuTemplate>
    /** Frases aprovadas do dono (E1/E2 de copy-dono.md). */
    frases(espacoId?: number): Promise<string[]>
    /** Fotos (ou video -> 6 fotogramas) para imgs/<espaco>/uploads/. */
    upload(espacoNome: string, ficheiros: FicheiroUpload[]): Promise<ResultadoUpload>
  }
  biblioteca: {
    dados(): Promise<DadosBiblioteca>
    /** ref.jpg dos vencedores como data URI, por prefixo numerico da pasta. */
    refs(largura: number): Promise<Record<string, string>>
    /** Logo do espaco (espacos/<slug>/logo.png) ou null. */
    logo(nomeEspaco: string): Promise<string | null>
    /** Criativo em grande (data URI) do vencedor com prefixo `nn`; null se nao existe. */
    imagem(nn: string, largura: number): Promise<string | null>
    veredictos(): Promise<Record<string, RegistoVeredicto>>
    guardarVeredicto(pasta: string, veredicto: VeredictoVencedor, nota: string): Promise<RegistoVeredicto>
  }
  validacao: {
    /** Regista um veredicto (origem 'app'); 'nao' exige motivo. */
    validar(criativoId: number, dimensao: Dimensao, veredicto: Veredicto, motivo?: string, texto?: string): Promise<ResultadoValidar>
    historico(criativoId: number): Promise<Validacao[]>
    /** Criativos Por validar do espaco, filtraveis. */
    fila(f: FiltroFila): Promise<Criativo[]>
    placar(espacoId: number): Promise<LinhaPlacar[]>
    /** Estado calculado de todos os criativos do espaco (selo da Library). */
    estados(espacoId: number): Promise<Record<number, EstadoValidacao>>
  }
  aoEvento(cb: (e: EventoOperario) => void): () => void
}

// ---- Validacao do dono (VALIDACAO.md) ----
export type Dimensao = 'i' | 'e' | 'c' | 'd' | 'x' | 'r'
export type Veredicto = 'ok' | 'nao'
export type OrigemValidacao = 'app' | 'telegram'
export type EstadoValidacao = 'por_validar' | 'aprovado' | 'a_refazer' | 'morto'
export type AutorCriativo = 'dono' | 'claude' | 'codex' | 'motor'
export interface Validacao {
  id: number
  criativoId: number
  dimensao: Dimensao
  veredicto: Veredicto
  motivo: string | null
  texto: string | null
  origem: OrigemValidacao
  em: string
}
export interface FiltroFila {
  espacoId: number
  nicho?: string | undefined
  modelo?: string | undefined
  autor?: AutorCriativo | undefined
}
/** Taxa de aprovacao (ultimo veredicto de cada criativo) por dimensao x template x autor. */
export interface LinhaPlacar {
  dimensao: Dimensao
  modelo: string
  autor: AutorCriativo
  ok: number
  nao: number
  total: number
  taxa: number
}
export interface ResultadoValidar {
  validacao: Validacao
  estado: EstadoValidacao
  criativo: Criativo
}

// ---- Estudio de criativos ----
export type FormatoCriativo = 'feed' | 'story'
export type EstadoCriativo = 'draft' | 'ready' | 'live' | 'paused'
export type ValorCampo = string | string[]
export type CamposCriativo = Record<string, ValorCampo>

export interface Criativo {
  id: number
  espacoId: number
  nicho: string
  codigo: string
  modelo: string
  formato: FormatoCriativo
  campos: CamposCriativo
  estado: EstadoCriativo
  pngPath: string | null
  notas: string
  createdAt: string
  updatedAt: string
  /** Quem criou: dono | claude | codex | motor. */
  autor: AutorCriativo
  /** Variante refeita aponta para a anterior. */
  paiId: number | null
}
export interface CriativoEntrada {
  id?: number | undefined
  espacoId: number
  nicho: string
  codigo: string
  modelo: string
  formato: FormatoCriativo
  campos: CamposCriativo
  estado: EstadoCriativo
  notas: string
  /** So na criacao: quem faz (o Create grava 'dono') e a variante-mae. */
  autor?: AutorCriativo | undefined
  paiId?: number | null | undefined
}
export interface VersaoCriativo {
  id: number
  criativoId: number
  rotulo: string
  em: string
  modelo: string
  formato: FormatoCriativo
  campos: CamposCriativo
}
export interface MeuTemplate {
  id: number
  espacoId: number
  nome: string
  modelo: string
  formato: FormatoCriativo
  campos: CamposCriativo
  em: string
}
export interface ResultadoUpload {
  guardadas: string[]
  /** Video sem ffmpeg (ou ilegivel): a app pede um fotograma. */
  precisaFrame?: boolean
}
export interface FicheiroUpload {
  nome: string
  dados: Uint8Array
}
export interface EntradaMeuTemplate {
  espacoId: number
  nome: string
  modelo: string
  formato: FormatoCriativo
  campos: CamposCriativo
}
export interface ItemFiltroCampo {
  id: string
  categoria: string
  porque: string
  trocar?: string
}
export interface FiltroCampo {
  rotulo: string
  bloqueios: ItemFiltroCampo[]
  avisos: ItemFiltroCampo[]
  exclamacoes: number
  bloqueado: boolean
}
export interface FiltroCriativo {
  campos: Record<string, FiltroCampo>
  bloqueado: boolean
}
export interface ResultadoExport {
  ok: boolean
  caminho?: string
  erro?: string
  filtro?: FiltroCriativo
  /** Problemas de layout medidos na pagina renderizada (vazio = nada cortado). */
  transbordo?: string[]
}

export interface TelemovelDispositivo {
  id: string
  nome: string
  tipo: string
  ligacao: string
  online: boolean
}

export interface EstadoTelemovel {
  instalado: boolean
  aCorrer: boolean
  nomePc: string
  pasta: string
  dispositivos: TelemovelDispositivo[]
}

export type EventoEmparelhar =
  | { tipo: 'qr'; qr: string; link: string }
  | { tipo: 'codigo'; codigo: string }
  | { tipo: 'feito'; mensagem: string }
  | { tipo: 'erro'; mensagem: string }
