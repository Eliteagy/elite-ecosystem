import Database from 'better-sqlite3'
import type {
  Criativo,
  CriativoEntrada,
  EntradaMeuTemplate,
  MeuTemplate,
  VersaoCriativo,
  EstadoValidacao,
  FiltroFila,
  LinhaPlacar,
  Validacao,
  AutorCriativo,
  EstadoCriativo,
  Espaco,
  EstadoProva,
  Marca,
  NomeMotor,
  NovoRegistoMotor,
  Prova,
  RegistoMotor,
  Script,
  ScriptEntrada,
  Tarefa,
} from '../../shared/tipos'
import type { EntradaRec, EstadoRec, Recomendacao, Seguido } from '../../shared/spy'
import type { MensagemCopiloto, ResumoCustos } from '../../shared/copiloto'
import type { Repo } from './repo'
import { MIGRACOES } from './migracoes'
import { lerAcoes, type AcaoMeta } from '../../shared/meta'
import type { EntradaPainel, LinhaInsightExtra } from '../../shared/painel'
import { validarVeredicto, type RegistoVeredicto, type VeredictoVencedor } from '../../shared/biblioteca'
import { contarPreenchidos, fichaDeJson, validarFicha, type CampoFicha, type Ficha } from '../../shared/ficha'
import { FICHA_SEMENTE } from './ficha-semente'
import { SEMENTE } from './semente'
import { notasCompletas, SEMENTE_SCRIPTS, type SementeScript } from './semente-scripts'
import { ESTADOS_VARIANTE, legadoParaMatriz } from '../../shared/scripts'
import { scriptsDoBanco, type Banco } from './banco-import'
import banco from './banco-criativos.json'
import { criativosSemente } from '../criativos/semente'
import * as dominioValidacao from '../criativos/validacao'

type Linha = Record<string, unknown>

const tarefaDe = (l: Linha): Tarefa => ({
  id: l.id as number,
  tipo: l.tipo as string,
  payload: l.payload as string,
  estado: l.estado as Tarefa['estado'],
  tentativas: l.tentativas as number,
  resultado: (l.resultado as string | null) ?? null,
  erro: (l.erro as string | null) ?? null,
})

const ESTADOS_SCRIPT: Script['estado'][] = ['draft', 'recorded', 'edited']

const txt = (v: unknown): string => (typeof v === 'string' ? v : v == null ? '' : String(v))
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const marca = (o: { gravado?: unknown }): { gravado?: true } => (o.gravado === true ? { gravado: true } : {})
const blocosDe = (v: unknown): Script['blocos'] =>
  lista(v).map((b) => {
    const x = b as Record<string, unknown>
    return { tempo: txt(x.tempo), fala: txt(x.fala), motion: txt(x.motion) }
  })

/** Normaliza o que vem do renderer; o video de cada variante vem sempre da base (so muda por ligar/desligar). */
function normalizar(s: ScriptEntrada, videos: Map<string, string | null>) {
  const ganchos = lista(s.ganchos).map((g) => {
    const x = g as Record<string, unknown>
    return { id: txt(x.id), texto: txt(x.texto), ...(txt(x.angulo) ? { angulo: txt(x.angulo) } : {}), ...(txt(x.motion) ? { motion: txt(x.motion) } : {}), ...marca(x) }
  })
  const corpos = lista(s.corpos).map((c) => {
    const x = c as Record<string, unknown>
    return { id: txt(x.id), nome: txt(x.nome), blocos: blocosDe(x.blocos), ...marca(x) }
  })
  const ctas = lista(s.ctas).map((c) => {
    const x = c as Record<string, unknown>
    return { id: txt(x.id), texto: txt(x.texto), motion: txt(x.motion), ...marca(x) }
  })
  const variantes = lista(s.variantes).map((v) => {
    const x = v as Record<string, unknown>
    const codigo = txt(x.codigo)
    const estado = ESTADOS_VARIANTE.find((e) => e === x.estado) ?? 'idea'
    return { codigo, gancho: txt(x.gancho), corpo: txt(x.corpo), cta: txt(x.cta), estado, testar: x.testar === true, videoPath: videos.get(codigo) ?? null, notas: txt(x.notas) }
  })
  return {
    prefixo: txt(s.prefixo).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8),
    ganchos,
    corpos,
    ctas,
    variantes,
    blocos: corpos[0]?.blocos ?? [],
  }
}

const scriptDe = (l: Linha): Script => ({
  id: l.id as number,
  espacoId: l.espaco_id as number,
  titulo: l.titulo as string,
  formato: l.formato as string,
  estado: l.estado as Script['estado'],
  ganchos: JSON.parse(l.ganchos as string) as Script['ganchos'],
  blocos: JSON.parse(l.blocos as string) as Script['blocos'],
  prefixo: l.prefixo as string,
  corpos: JSON.parse(l.corpos as string) as Script['corpos'],
  ctas: JSON.parse(l.ctas as string) as Script['ctas'],
  variantes: JSON.parse(l.variantes as string) as Script['variantes'],
  videoPath: (l.video_path as string | null) ?? null,
  notas: l.notas as string,
  createdAt: l.created_at as string,
  updatedAt: l.updated_at as string,
})

export class SqliteRepo implements Repo {
  private readonly db: Database.Database

  constructor(ficheiro: string) {
    this.db = new Database(ficheiro)
    this.db.pragma('journal_mode = WAL')
    this.db.pragma('foreign_keys = ON')
  }

  /** A mesma ligação para os repositórios de módulos novos (Conteúdo, Pesquisa, Engenharia reversa). */
  get conexao(): Database.Database {
    return this.db
  }

  migrar(): void {
    this.db.exec(
      `CREATE TABLE IF NOT EXISTS _migracao (versao INTEGER PRIMARY KEY, nome TEXT NOT NULL, aplicada_em TEXT NOT NULL DEFAULT (datetime('now')))`,
    )
    const aplicadas = new Set(
      (this.db.prepare('SELECT versao FROM _migracao').all() as Array<{ versao: number }>).map((r) => r.versao),
    )
    const registar = this.db.prepare('INSERT INTO _migracao (versao, nome) VALUES (?, ?)')
    for (const m of MIGRACOES) {
      if (aplicadas.has(m.versao)) continue
      this.db.transaction(() => {
        this.db.exec(m.sql)
        registar.run(m.versao, m.nome)
      })()
    }
    this.converterScriptsLegados()
  }

  /** Scripts do formato antigo (corpo unico em `blocos`) passam a matriz: B1 = todos menos o ultimo, o ultimo bloco vira o CTA C1. Idempotente. */
  private converterScriptsLegados(): void {
    const ls = this.db.prepare("SELECT id, blocos FROM scripts WHERE corpos = '[]' AND blocos <> '[]'").all() as Linha[]
    const upd = this.db.prepare("UPDATE scripts SET corpos = ?, ctas = ?, blocos = ?, updated_at = datetime('now') WHERE id = ?")
    for (const l of ls) {
      const { corpos, ctas } = legadoParaMatriz(blocosDe(JSON.parse(l.blocos as string)))
      upd.run(JSON.stringify(corpos), JSON.stringify(ctas), JSON.stringify(corpos[0]?.blocos ?? []), l.id)
    }
  }

  /** Banco criativo (5 nichos) no espaco Espaço Exemplo. Chave = prefixo: quem ja existe (mesmo editado) nunca e tocado. */
  private importarBanco(): void {
    const existe = this.db.prepare('SELECT 1 FROM scripts WHERE espaco_id = (SELECT id FROM espaco WHERE nome = ?) AND prefixo = ?')
    const ins = this.db.prepare(
      `INSERT OR IGNORE INTO scripts (espaco_id, titulo, formato, estado, ganchos, blocos, notas, prefixo, corpos, ctas, variantes, semente_v3)
       VALUES ((SELECT id FROM espaco WHERE nome = ?), ?, 'video-split', 'draft', ?, ?, ?, ?, ?, ?, ?, 1)`,
    )
    for (const s of scriptsDoBanco(banco as unknown as Banco)) {
      if (existe.get('Espaço Exemplo', s.prefixo)) continue
      ins.run('Espaço Exemplo', s.titulo, JSON.stringify(s.ganchos), JSON.stringify(s.corpos[0]?.blocos ?? []), s.notas, s.prefixo, JSON.stringify(s.corpos), JSON.stringify(s.ctas), JSON.stringify(s.variantes))
    }
  }

  /** Acrescenta ao script semeado so o que falta (C2, C3, variantes, nota da ronda), uma unica vez: nunca apaga edicoes. */
  private enriquecerSemente(s: SementeScript): void {
    const l = this.db
      .prepare('SELECT * FROM scripts WHERE espaco_id = (SELECT id FROM espaco WHERE nome = ?) AND titulo = ?')
      .get(s.espaco, s.titulo) as Linha | undefined
    if (!l || l.semente_v3 === 1) return
    const a = scriptDe(l)
    const ctas = [...a.ctas]
    for (const c of s.ctas) if (!ctas.some((x) => x.id === c.id)) ctas.push({ ...c })
    ctas.sort((x, y) => x.id.localeCompare(y.id, 'en', { numeric: true }))
    const corpos = a.corpos.length ? a.corpos : s.corpos.map((c) => ({ ...c }))
    const ganchos = a.ganchos.length ? a.ganchos : s.ganchos.map((g) => ({ ...g }))
    const variantes = [...a.variantes]
    for (const v of s.variantes) if (!variantes.some((x) => x.codigo === v.codigo)) variantes.push({ ...v })
    const sep = a.notas ? '\n\n' : ''
    const notas = a.notas.includes(s.notaRonda) ? a.notas : a.notas + sep + s.notaRonda
    this.db
      .prepare(
        `UPDATE scripts SET prefixo = ?, ganchos = ?, corpos = ?, ctas = ?, variantes = ?, blocos = ?, notas = ?, semente_v3 = 1, updated_at = datetime('now') WHERE id = ?`,
      )
      .run(a.prefixo || s.prefixo, JSON.stringify(ganchos), JSON.stringify(corpos), JSON.stringify(ctas), JSON.stringify(variantes), JSON.stringify(corpos[0]?.blocos ?? []), notas, a.id)
  }

  semear(): void {
    this.db.transaction(() => {
      const espaco = this.db.prepare('INSERT OR IGNORE INTO espaco (nome, sigla) VALUES (?, ?)')
      for (const e of SEMENTE.espacos) espaco.run(e.nome, e.sigla)
      const marca = this.db.prepare(
        `INSERT OR IGNORE INTO marca (espaco_id, nome, lingua, descricao, cores, logo)
         VALUES ((SELECT id FROM espaco WHERE nome = ?), ?, ?, ?, ?, ?)`,
      )
      for (const m of SEMENTE.marcas) marca.run(m.espaco, m.nome, m.lingua, m.descricao, 'cores' in m ? m.cores : null, 'logo' in m ? m.logo : null)
      this.semearFichas()
      const prova = this.db.prepare(
        `INSERT OR IGNORE INTO prova (marca_id, afirmacao, fonte, cliente, estado, nota)
         VALUES ((SELECT id FROM marca WHERE nome = ?), ?, ?, ?, ?, ?)`,
      )
      for (const p of SEMENTE.provas) prova.run(p.marca, p.afirmacao, p.fonte, p.cliente, p.estado, p.nota)
      const script = this.db.prepare(
        `INSERT OR IGNORE INTO scripts (espaco_id, titulo, formato, estado, ganchos, blocos, notas, prefixo, corpos, ctas, variantes, semente_v3)
         VALUES ((SELECT id FROM espaco WHERE nome = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      for (const s of SEMENTE_SCRIPTS)
        script.run(
          s.espaco, s.titulo, s.formato, s.estado, JSON.stringify(s.ganchos), JSON.stringify(s.corpos[0]?.blocos ?? []), notasCompletas(s),
          s.prefixo, JSON.stringify(s.corpos), JSON.stringify(s.ctas), JSON.stringify(s.variantes),
        )
      for (const s of SEMENTE_SCRIPTS) this.enriquecerSemente(s)
      this.importarBanco()
      this.semearCriativos()
    })()
  }

  listarEspacos(): Espaco[] {
    const ls = this.db.prepare('SELECT id, nome, sigla FROM espaco WHERE arquivado_em IS NULL ORDER BY id').all() as Linha[]
    return ls.map((l) => ({ id: l.id as number, nome: l.nome as string, sigla: l.sigla as string }))
  }

  /** Novo espaço (e a marca com o mesmo nome). Nome único, 2 a 40 caracteres. */
  criarEspaco(nomeBruto: string): Espaco {
    const nome = nomeBruto.replace(/\s+/g, ' ').trim()
    if (nome.length < 2 || nome.length > 40) throw new Error('O nome tem de ter entre 2 e 40 caracteres.')
    if (this.db.prepare('SELECT 1 FROM espaco WHERE nome = ? COLLATE NOCASE').get(nome)) throw new Error('Já existe um espaço com esse nome.')
    const sigla = nome.split(' ').filter(Boolean).map((p) => p[0]!.toUpperCase()).join('').slice(0, 3) || nome.slice(0, 2).toUpperCase()
    const id = this.db.transaction(() => {
      const r = this.db.prepare('INSERT INTO espaco (nome, sigla) VALUES (?, ?)').run(nome, sigla)
      this.db.prepare("INSERT INTO marca (espaco_id, nome, lingua, descricao) VALUES (?, ?, 'pt-PT', '')").run(r.lastInsertRowid, nome)
      return Number(r.lastInsertRowid)
    })()
    return { id, nome, sigla }
  }

  listarMarcas(espacoId: number): Marca[] {
    const ls = this.db
      .prepare('SELECT id, espaco_id, nome, lingua, descricao FROM marca WHERE espaco_id = ? AND arquivado_em IS NULL ORDER BY id')
      .all(espacoId) as Linha[]
    return ls.map((l) => ({
      id: l.id as number,
      espacoId: l.espaco_id as number,
      nome: l.nome as string,
      lingua: l.lingua as string,
      descricao: l.descricao as string,
    }))
  }

  /** A ficha mostra as cores/fontes da marca como ponto de partida do campo "visual" enquanto o dono nao o preencher (nao grava). */
  lerFicha(espacoId: number): Ficha {
    const l = this.db.prepare('SELECT ficha, cores, fontes FROM marca WHERE espaco_id = ? AND arquivado_em IS NULL ORDER BY id LIMIT 1').get(espacoId) as Linha | undefined
    const f = fichaDeJson(l?.ficha as string | undefined)
    if (!f.visual) {
      const partes = [l?.cores ? `Cores: ${txt(l.cores)}` : '', l?.fontes ? `Letra: ${txt(l.fontes)}` : ''].filter(Boolean)
      f.visual = partes.join('. ')
    }
    return f
  }

  guardarFicha(espacoId: number, entrada: unknown): Ficha {
    const f = validarFicha(entrada)
    const r = this.db.prepare("UPDATE marca SET ficha = ?, ficha_semeada = 1 WHERE id = (SELECT id FROM marca WHERE espaco_id = ? AND arquivado_em IS NULL ORDER BY id LIMIT 1)").run(JSON.stringify(f), espacoId)
    if (r.changes === 0) throw new Error('no brand for this space')
    return this.lerFicha(espacoId)
  }

  lerVeredictos(): Record<string, RegistoVeredicto> {
    const ls = this.db.prepare('SELECT pasta, veredicto, nota, atualizado_em FROM vencedor_veredicto').all() as Array<{ pasta: string; veredicto: VeredictoVencedor; nota: string; atualizado_em: string }>
    return Object.fromEntries(ls.map((l) => [l.pasta, { pasta: l.pasta, veredicto: l.veredicto, nota: l.nota, atualizadoEm: l.atualizado_em }]))
  }

  guardarVeredicto(pasta: unknown, veredicto: unknown, nota: unknown): RegistoVeredicto {
    const v = validarVeredicto(pasta, veredicto, nota)
    const atualizadoEm = new Date().toISOString()
    this.db
      .prepare('INSERT INTO vencedor_veredicto (pasta, veredicto, nota, atualizado_em) VALUES (?, ?, ?, ?) ON CONFLICT(pasta) DO UPDATE SET veredicto = excluded.veredicto, nota = excluded.nota, atualizado_em = excluded.atualizado_em')
      .run(v.pasta, v.veredicto, v.nota, atualizadoEm)
    return { ...v, atualizadoEm }
  }

  /** Semente da ficha: uma so vez por marca e so se estiver vazia; o que o dono escreveu nunca e sobreposto. */
  private semearFichas(): void {
    const ls = this.db.prepare('SELECT m.id, m.ficha, m.ficha_semeada, e.nome AS espaco FROM marca m JOIN espaco e ON e.id = m.espaco_id').all() as Linha[]
    const up = this.db.prepare('UPDATE marca SET ficha = ?, ficha_semeada = 1 WHERE id = ?')
    for (const l of ls) {
      if (l.ficha_semeada === 1) continue
      const atual = fichaDeJson(l.ficha as string)
      const semente = FICHA_SEMENTE[l.espaco as string]
      if (contarPreenchidos(atual) === 0 && semente) for (const [k, v] of Object.entries(semente)) atual[k as CampoFicha] = v
      up.run(JSON.stringify(atual), l.id)
    }
  }

  listarProvas(marcaId: number): Prova[] {
    const ls = this.db
      .prepare(
        'SELECT id, marca_id, afirmacao, fonte, cliente, estado, nota FROM prova WHERE marca_id = ? AND arquivado_em IS NULL ORDER BY id',
      )
      .all(marcaId) as Linha[]
    return ls.map((l) => ({
      id: l.id as number,
      marcaId: l.marca_id as number,
      afirmacao: l.afirmacao as string,
      fonte: l.fonte as string,
      cliente: (l.cliente as string | null) ?? null,
      estado: l.estado as EstadoProva,
      nota: (l.nota as string | null) ?? null,
    }))
  }

  registarMotor(r: NovoRegistoMotor): number {
    const info = this.db
      .prepare(
        `INSERT INTO registo_motor (motor, papel, ms, tokens_in, tokens_cache_create, tokens_cache_read, tokens_out, tokens_total, custo_usd, ok, erro, alarme_custo, espaco_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        r.motor,
        r.papel,
        r.ms,
        r.tokensIn,
        r.tokensCacheCreate,
        r.tokensCacheRead,
        r.tokensOut,
        r.tokensTotal,
        r.custoUsd,
        r.ok ? 1 : 0,
        r.erro,
        r.alarmeCusto ? 1 : 0,
        r.espacoId ?? null,
      )
    return Number(info.lastInsertRowid)
  }

  ultimosRegistos(n: number): RegistoMotor[] {
    const ls = this.db.prepare('SELECT * FROM registo_motor ORDER BY id DESC LIMIT ?').all(n) as Linha[]
    return ls.map((l) => ({
      id: l.id as number,
      quando: l.quando as string,
      motor: l.motor as NomeMotor,
      papel: l.papel as string,
      ms: l.ms as number,
      tokensIn: l.tokens_in as number,
      tokensCacheCreate: l.tokens_cache_create as number,
      tokensCacheRead: l.tokens_cache_read as number,
      tokensOut: l.tokens_out as number,
      tokensTotal: l.tokens_total as number,
      custoUsd: (l.custo_usd as number | null) ?? null,
      ok: l.ok === 1,
      erro: (l.erro as string | null) ?? null,
      alarmeCusto: l.alarme_custo === 1,
      espacoId: (l.espaco_id as number | null) ?? null,
    }))
  }

  // ---- Ligacoes a Meta (Fase F): linha por espaco, chave so cifrada, registo e snapshots de metricas ----
  static preenchidoMeta: Record<string, { business: string; conta: string | null }> = {}
  /** Garante uma linha por espaco (vazias numa instalacao nova: cada utilizador liga a sua conta na app). Nunca sobrepoe o que o utilizador editou. */
  garantirLigacoesMeta(): void {
    const ins = this.db.prepare('INSERT OR IGNORE INTO ligacao_meta (espaco_id, business_id, conta_id) VALUES (?, ?, ?)')
    // Linhas criadas antes de haver ids conhecidos: preenche SO o que esta vazio (nunca sobrepoe o que o utilizador editou).
    const preencher = this.db.prepare('UPDATE ligacao_meta SET business_id = COALESCE(business_id, ?), conta_id = COALESCE(conta_id, ?) WHERE espaco_id = ? AND (business_id IS NULL OR conta_id IS NULL)')
    for (const e of this.db.prepare('SELECT id, nome FROM espaco').all() as Array<{ id: number; nome: string }>) {
      const p = SqliteRepo.preenchidoMeta[e.nome]
      ins.run(e.id, p?.business ?? null, p?.conta ?? null)
      if (p) preencher.run(p.business, p.conta, e.id)
    }
  }
  listarLigacoesMetaRaw(): Array<Record<string, unknown> & { espaco: string }> {
    this.garantirLigacoesMeta()
    return this.db.prepare('SELECT l.*, e.nome AS espaco FROM ligacao_meta l JOIN espaco e ON e.id = l.espaco_id ORDER BY e.id').all() as Array<Record<string, unknown> & { espaco: string }>
  }
  obterLigacaoMetaRaw(espacoId: number): (Record<string, unknown> & { espaco: string }) | null {
    this.garantirLigacoesMeta()
    return (this.db.prepare('SELECT l.*, e.nome AS espaco FROM ligacao_meta l JOIN espaco e ON e.id = l.espaco_id WHERE l.espaco_id = ?').get(espacoId) as (Record<string, unknown> & { espaco: string }) | undefined) ?? null
  }
  /** Mudar ids invalida o teste anterior. */
  guardarIdsMeta(espacoId: number, i: { businessId: string | null; contaId: string | null; paginaId: string | null; instagramId: string | null; pixelId: string | null }): void {
    this.db
      .prepare(`UPDATE ligacao_meta SET business_id=?, conta_id=?, pagina_id=?, instagram_id=?, pixel_id=?, teste=NULL, erro=NULL, atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE espaco_id=?`)
      .run(i.businessId, i.contaId, i.paginaId, i.instagramId, i.pixelId, espacoId)
  }
  guardarTokenCifradoMeta(espacoId: number, cifrado: Buffer | null): void {
    this.db.prepare(`UPDATE ligacao_meta SET token_cifrado=?, teste=NULL, erro=NULL, scopes='[]', atualizado_em=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE espaco_id=?`).run(cifrado, espacoId)
  }
  guardarTesteMeta(espacoId: number, t: { teste: 'ligada' | 'erro'; contaNome: string | null; contaEstado: string | null; moeda: string | null; scopes: string[]; erro: string | null; quando: string }): void {
    this.db
      .prepare('UPDATE ligacao_meta SET teste=?, conta_nome=?, conta_estado=?, moeda=?, scopes=?, erro=?, testada_em=? WHERE espaco_id=?')
      .run(t.teste, t.contaNome, t.contaEstado, t.moeda, JSON.stringify(t.scopes), t.erro, t.quando, espacoId)
  }
  marcarLeituraMeta(espacoId: number, quando: string): void {
    this.db.prepare('UPDATE ligacao_meta SET ultima_leitura=? WHERE espaco_id=?').run(quando, espacoId)
  }
  registarMeta(r: { quem: string; espacoId: number | null; metodo: string; caminho: string; status: number; ok: boolean; nota: string | null }): void {
    this.db.prepare('INSERT INTO registo_meta (quem, espaco_id, metodo, caminho, status, ok, nota) VALUES (?, ?, ?, ?, ?, ?, ?)').run(r.quem, r.espacoId, r.metodo, r.caminho, r.status, r.ok ? 1 : 0, r.nota)
  }
  listarRegistoMeta(n: number): Array<{ quando: string; quem: string; espacoId: number | null; metodo: string; caminho: string; status: number; ok: boolean; nota: string | null }> {
    return (this.db.prepare('SELECT * FROM registo_meta ORDER BY id DESC LIMIT ?').all(n) as Linha[]).map((l) => ({ quando: l.quando as string, quem: l.quem as string, espacoId: (l.espaco_id as number | null) ?? null, metodo: l.metodo as string, caminho: l.caminho as string, status: l.status as number, ok: l.ok === 1, nota: (l.nota as string | null) ?? null }))
  }
  gravarMetricasAnuncios(lidoEm: string, espacoId: number, moeda: string | null, linhas: Array<{ anuncioId: string; anuncioNome: string; codigo: string | null; gasto: number; impressoes: number; cliques: number; ctr: number | null; leads: number }>): void {
    const ins = this.db.prepare('INSERT INTO metricas_anuncio (lido_em, espaco_id, anuncio_id, anuncio_nome, codigo, gasto, impressoes, cliques, ctr, leads, cpl, moeda) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    this.db.transaction(() => {
      for (const l of linhas) ins.run(lidoEm, espacoId, l.anuncioId, l.anuncioNome, l.codigo, l.gasto, l.impressoes, l.cliques, l.ctr, l.leads, l.leads > 0 ? l.gasto / l.leads : null, moeda)
    })()
  }
  /** Ultimo snapshot do espaco (a leitura mais recente). */
  ultimasMetricasAnuncios(espacoId: number): Array<{ codigo: string | null; gasto: number; impressoes: number; cliques: number; leads: number; moeda: string | null; lidoEm: string }> {
    return (this.db.prepare('SELECT codigo, gasto, impressoes, cliques, leads, moeda, lido_em FROM metricas_anuncio WHERE espaco_id = ? AND lido_em = (SELECT MAX(lido_em) FROM metricas_anuncio WHERE espaco_id = ?)').all(espacoId, espacoId) as Linha[]).map((l) => ({
      codigo: (l.codigo as string | null) ?? null, gasto: l.gasto as number, impressoes: l.impressoes as number, cliques: l.cliques as number, leads: l.leads as number, moeda: (l.moeda as string | null) ?? null, lidoEm: l.lido_em as string,
    }))
  }

  /**
   * Cache da leitura completa da Meta (migracao v12). SUBSTITUI as linhas DESTE espaco, tudo numa transaccao
   * (apaga e insere; nunca toca noutro espaco nem noutra tabela). E cache da Meta, nao dados do utilizador.
   */
  substituirMetaPainel(espacoId: number, lidoEm: string, d: Pick<EntradaPainel, 'campanhas' | 'conjuntos' | 'anuncios' | 'totais' | 'dias'>): void {
    const db = this.db
    const insCamp = db.prepare('INSERT INTO meta_campanha (espaco_id, lido_em, id, nome, objetivo, estado, estado_efetivo, orcamento_diario, orcamento_total, inicio, fim, criada_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    const insConj = db.prepare('INSERT INTO meta_conjunto (espaco_id, lido_em, id, nome, campanha_id, estado, estado_efetivo, meta_otimizacao, tipo_destino, orcamento_diario, orcamento_total, inicio, fim) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    const insAn = db.prepare('INSERT INTO meta_anuncio (espaco_id, lido_em, id, nome, conjunto_id, campanha_id, estado, estado_efetivo, criada_em, criativo_id, criativo_titulo, criativo_texto, criativo_miniatura, criativo_tipo, criativo_cta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    const colsIns = 'anuncio_id, anuncio_nome, conjunto_id, conjunto_nome, campanha_id, campanha_nome, gasto, impressoes, alcance, frequencia, cliques, cliques_link, ctr, cpc, cpm, leads, acoes, custos_acao'
    const insTot = db.prepare(`INSERT OR REPLACE INTO meta_insight_total (espaco_id, lido_em, ${colsIns}) VALUES (?, ?, ${colsIns.split(',').map(() => '?').join(', ')})`)
    const insDia = db.prepare(`INSERT OR REPLACE INTO meta_insight_dia (espaco_id, lido_em, dia, ${colsIns}) VALUES (?, ?, ?, ${colsIns.split(',').map(() => '?').join(', ')})`)
    const valores = (l: LinhaInsightExtra): unknown[] => [l.anuncioId, l.anuncioNome, l.conjuntoId, l.conjuntoNome, l.campanhaId, l.campanhaNome, l.gasto, l.impressoes, l.alcance, l.frequencia, l.cliques, l.cliquesLink, l.ctr, l.cpc, l.cpm, l.leads, JSON.stringify(l.acoes.map((a) => ({ action_type: a.tipo, value: String(a.valor) }))), JSON.stringify(l.custosAcao.map((a) => ({ action_type: a.tipo, value: String(a.valor) })))]
    db.transaction(() => {
      for (const t of ['meta_campanha', 'meta_conjunto', 'meta_anuncio', 'meta_insight_total', 'meta_insight_dia']) db.prepare(`DELETE FROM ${t} WHERE espaco_id = ?`).run(espacoId)
      for (const c of d.campanhas) insCamp.run(espacoId, lidoEm, c.id, c.nome, c.objetivo, c.estado, c.estadoEfetivo, c.orcamentoDiario, c.orcamentoTotal, c.inicio, c.fim, c.criadaEm)
      for (const j of d.conjuntos) insConj.run(espacoId, lidoEm, j.id, j.nome, j.campanhaId, j.estado, j.estadoEfetivo, j.metaOtimizacao, j.tipoDestino, j.orcamentoDiario, j.orcamentoTotal, j.inicio, j.fim)
      for (const a of d.anuncios) insAn.run(espacoId, lidoEm, a.id, a.nome, a.conjuntoId, a.campanhaId, a.estado, a.estadoEfetivo, a.criadaEm, a.criativo.id, a.criativo.titulo, a.criativo.texto, a.criativo.miniatura, a.criativo.tipo, a.criativo.cta)
      for (const l of d.totais) insTot.run(espacoId, lidoEm, ...valores(l))
      for (const l of d.dias) if (l.dia) insDia.run(espacoId, lidoEm, l.dia, ...valores(l))
    })()
  }
  /** Le a cache do painel de UM espaco. `lidoEm` e null se nunca houve leitura completa. */
  lerMetaPainel(espacoId: number): Omit<EntradaPainel, 'conta'> {
    const q = (t: string): Linha[] => this.db.prepare(`SELECT * FROM ${t} WHERE espaco_id = ?`).all(espacoId) as Linha[]
    const s = (v: unknown): string | null => (v as string | null) ?? null
    const n = (v: unknown): number | null => (v as number | null) ?? null
    const acoes = (v: unknown): AcaoMeta[] => lerAcoes(JSON.parse((v as string) || '[]'))
    const insight = (l: Linha): LinhaInsightExtra => ({
      anuncioId: l.anuncio_id as string, anuncioNome: l.anuncio_nome as string, conjuntoId: s(l.conjunto_id), conjuntoNome: s(l.conjunto_nome), campanhaId: s(l.campanha_id), campanhaNome: s(l.campanha_nome), dia: s(l.dia),
      gasto: l.gasto as number, impressoes: l.impressoes as number, alcance: l.alcance as number, frequencia: n(l.frequencia), cliques: l.cliques as number, cliquesLink: l.cliques_link as number,
      ctr: n(l.ctr), cpc: n(l.cpc), cpm: n(l.cpm), leads: l.leads as number, acoes: acoes(l.acoes), custosAcao: acoes(l.custos_acao),
    })
    const lido = (this.db.prepare('SELECT MAX(lido_em) AS m FROM meta_insight_total WHERE espaco_id = ?').get(espacoId) as { m: string | null }).m
      ?? (this.db.prepare('SELECT MAX(lido_em) AS m FROM meta_campanha WHERE espaco_id = ?').get(espacoId) as { m: string | null }).m
    return {
      lidoEm: lido ?? null,
      campanhas: q('meta_campanha').map((l) => ({ id: l.id as string, nome: l.nome as string, objetivo: s(l.objetivo), estado: s(l.estado), estadoEfetivo: s(l.estado_efetivo), orcamentoDiario: n(l.orcamento_diario), orcamentoTotal: n(l.orcamento_total), inicio: s(l.inicio), fim: s(l.fim), criadaEm: s(l.criada_em) })),
      conjuntos: q('meta_conjunto').map((l) => ({ id: l.id as string, nome: l.nome as string, campanhaId: s(l.campanha_id), estado: s(l.estado), estadoEfetivo: s(l.estado_efetivo), metaOtimizacao: s(l.meta_otimizacao), tipoDestino: s(l.tipo_destino), orcamentoDiario: n(l.orcamento_diario), orcamentoTotal: n(l.orcamento_total), inicio: s(l.inicio), fim: s(l.fim) })),
      anuncios: q('meta_anuncio').map((l) => ({ id: l.id as string, nome: l.nome as string, conjuntoId: s(l.conjunto_id), campanhaId: s(l.campanha_id), estado: s(l.estado), estadoEfetivo: s(l.estado_efetivo), criadaEm: s(l.criada_em), criativo: { id: s(l.criativo_id), titulo: s(l.criativo_titulo), texto: s(l.criativo_texto), miniatura: s(l.criativo_miniatura), tipo: s(l.criativo_tipo), cta: s(l.criativo_cta) } })),
      totais: q('meta_insight_total').map(insight),
      dias: q('meta_insight_dia').map(insight),
    }
  }

  // ---- Copiloto (C3): conversa por espaco, configuracao simples e custos ----
  // ---- Spy (Fase E): recomendacoes e anunciantes seguidos, sempre por espaco ----
  private static recDe(l: Linha): Recomendacao {
    return {
      id: l.id as string,
      espacoId: l.espaco_id as number,
      origem: l.origem as Recomendacao['origem'],
      url: l.url as string,
      anunciante: l.anunciante as string,
      inicio: (l.inicio as string | null) ?? null,
      dias: (l.dias as number | null) ?? null,
      tipo: l.tipo as Recomendacao['tipo'],
      estilos: JSON.parse(l.estilos as string) as string[],
      nota: l.nota as string,
      estado: l.estado as EstadoRec,
      ficheiros: JSON.parse(l.ficheiros as string) as string[],
      criadoEm: l.criado_em as string,
    }
  }
  /** Devolve null se a chave de dedupe ja existe (nao cria duplicado). */
  inserirRecomendacao(id: string, e: EntradaRec, criadoEm: string): Recomendacao | null {
    const r = this.db
      .prepare(
        `INSERT OR IGNORE INTO recomendacao (id, espaco_id, origem, url, anunciante, inicio, dias, tipo, estilos, nota, estado, ficheiros, chave, criado_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'novo', ?, ?, ?)`,
      )
      .run(id, e.espacoId, e.origem, e.url ?? '', e.anunciante ?? '', e.inicio ?? null, e.dias ?? null, e.tipo ?? 'estatico', JSON.stringify(e.estilos ?? []), e.nota ?? '', JSON.stringify(e.ficheiros ?? []), e.chave ?? null, criadoEm)
    return r.changes ? this.obterRecomendacao(id) : null
  }
  obterRecomendacao(id: string): Recomendacao | null {
    const l = this.db.prepare('SELECT * FROM recomendacao WHERE id = ?').get(id) as Linha | undefined
    return l ? SqliteRepo.recDe(l) : null
  }
  listarRecomendacoes(espacoId: number): Recomendacao[] {
    return (this.db.prepare('SELECT * FROM recomendacao WHERE espaco_id = ? ORDER BY criado_em DESC, id DESC').all(espacoId) as Linha[]).map(SqliteRepo.recDe)
  }
  /** So muda se a recomendacao e DESTE espaco. */
  estadoRecomendacao(espacoId: number, id: string, estado: EstadoRec): Recomendacao | null {
    const r = this.db.prepare('UPDATE recomendacao SET estado = ? WHERE id = ? AND espaco_id = ?').run(estado, id, espacoId)
    return r.changes ? this.obterRecomendacao(id) : null
  }
  private static seguidoDe(l: Linha): Seguido {
    return { id: l.id as number, espacoId: l.espaco_id as number, nome: l.nome as string, url: l.url as string, ultimaVisita: (l.ultima_visita as string | null) ?? null, ultimosNovos: (l.ultimos_novos as number | null) ?? null }
  }
  listarSeguidos(espacoId: number): Seguido[] {
    return (this.db.prepare('SELECT * FROM anunciante_seguido WHERE espaco_id = ? AND ativo = 1 ORDER BY id').all(espacoId) as Linha[]).map(SqliteRepo.seguidoDe)
  }
  /** Idempotente; um seguido arquivado volta a ficar activo. */
  seguirAnunciante(espacoId: number, nome: string, url: string): void {
    this.db.prepare('INSERT INTO anunciante_seguido (espaco_id, nome, url) VALUES (?, ?, ?) ON CONFLICT(espaco_id, nome) DO UPDATE SET ativo = 1').run(espacoId, nome, url)
  }
  /** Nao apaga: desactiva. */
  arquivarSeguido(espacoId: number, id: number): void {
    this.db.prepare('UPDATE anunciante_seguido SET ativo = 0 WHERE id = ? AND espaco_id = ?').run(id, espacoId)
  }
  visitarSeguido(espacoId: number, id: number, quando: string, novos: number | null): void {
    this.db.prepare('UPDATE anunciante_seguido SET ultima_visita = ?, ultimos_novos = ? WHERE id = ? AND espaco_id = ?').run(quando, novos, id, espacoId)
  }
  espacoPorNome(nome: string): number | null {
    return (this.db.prepare('SELECT id FROM espaco WHERE nome = ?').get(nome) as { id: number } | undefined)?.id ?? null
  }

  lerConfig(chave: string): string | null {
    const l = this.db.prepare('SELECT valor FROM config_app WHERE chave = ?').get(chave) as Linha | undefined
    return l ? (l.valor as string) : null
  }
  gravarConfig(chave: string, valor: string): void {
    this.db.prepare('INSERT INTO config_app (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor').run(chave, valor)
  }
  guardarMensagemCopiloto(espacoId: number, papel: MensagemCopiloto['papel'], conteudo: string, extra: string | null = null, custoUsd: number | null = null, tokens: number | null = null): number {
    const info = this.db.prepare('INSERT INTO copiloto_msg (espaco_id, papel, conteudo, extra, custo_usd, tokens) VALUES (?, ?, ?, ?, ?, ?)').run(espacoId, papel, conteudo, extra, custoUsd, tokens)
    return Number(info.lastInsertRowid)
  }
  listarMensagensCopiloto(espacoId: number): MensagemCopiloto[] {
    return (this.db.prepare('SELECT * FROM copiloto_msg WHERE espaco_id = ? ORDER BY id').all(espacoId) as Linha[]).map((l) => ({
      id: l.id as number,
      papel: l.papel as MensagemCopiloto['papel'],
      conteudo: l.conteudo as string,
      extra: (l.extra as string | null) ?? null,
      custoUsd: (l.custo_usd as number | null) ?? null,
      tokens: (l.tokens as number | null) ?? null,
      criadoEm: l.criado_em as string,
    }))
  }
  atualizarExtraMensagem(id: number, extra: string): void {
    this.db.prepare('UPDATE copiloto_msg SET extra = ? WHERE id = ?').run(extra, id)
  }
  /** Confirmacoes por decidir que sobreviveram a um reinicio ja nao existem na ponte: ficam marcadas como expiradas. */
  expirarConfirmacoes(): void {
    this.db.prepare("UPDATE copiloto_msg SET extra = json_set(extra, '$.estado', 'expirado') WHERE papel = 'confirm' AND json_extract(extra, '$.estado') = 'pending'").run()
  }
  /** Gasto do dia local (US$), para o limite diario. */
  gastoHoje(): number {
    const l = this.db.prepare("SELECT COALESCE(SUM(custo_usd),0) AS s FROM registo_motor WHERE date(quando,'localtime') = date('now','localtime')").get() as Linha
    return l.s as number
  }
  resumoCustos(): ResumoCustos {
    const soma = (dias: number): number => {
      const l = this.db.prepare(`SELECT COALESCE(SUM(custo_usd),0) AS s FROM registo_motor WHERE quando >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-${dias} days')`).get() as Linha
      return l.s as number
    }
    const grupo = (col: string): Linha[] =>
      this.db.prepare(`SELECT ${col} AS k, COALESCE(SUM(custo_usd),0) AS usd, COUNT(*) AS n FROM registo_motor GROUP BY ${col} ORDER BY usd DESC`).all() as Linha[]
    const espNome = new Map(this.listarEspacos().map((e) => [e.id, e.nome]))
    const porEspaco = (this.db.prepare('SELECT espaco_id AS k, COALESCE(SUM(custo_usd),0) AS usd, COUNT(*) AS n FROM registo_motor GROUP BY espaco_id ORDER BY usd DESC').all() as Linha[]).map((l) => ({
      espaco: l.k === null ? '' : (espNome.get(l.k as number) ?? `#${String(l.k)}`),
      usd: l.usd as number,
      n: l.n as number,
    }))
    const total = (this.db.prepare('SELECT COALESCE(SUM(custo_usd),0) AS s FROM registo_motor').get() as Linha).s as number
    const aprovados = this.listarEspacos().reduce((n, e) => n + Object.values(dominioValidacao.estadosValidacao(this.db, e.id)).filter((v) => v === 'aprovado').length, 0)
    const lim = this.lerConfig('limite_diario_usd')
    return {
      hoje: this.gastoHoje(),
      d7: soma(7),
      d30: soma(30),
      porEspaco,
      porTipo: grupo('papel').map((l) => ({ tipo: l.k as string, usd: l.usd as number, n: l.n as number })),
      porMotor: grupo('motor').map((l) => ({ motor: l.k as string, usd: l.usd as number, n: l.n as number })),
      aprovados,
      custoPorAprovado: aprovados > 0 ? total / aprovados : null,
      ultimas: this.ultimosRegistos(50).map((r) => ({ id: r.id, quando: r.quando, motor: r.motor, tipo: r.papel, espaco: r.espacoId ? (espNome.get(r.espacoId) ?? null) : null, tokens: r.tokensTotal, usd: r.custoUsd, ok: r.ok })),
      limiteDiario: lim !== null && Number(lim) > 0 ? Number(lim) : null,
    }
  }

  criarTarefa(tipo: string, payload: unknown): Tarefa {
    const info = this.db.prepare('INSERT INTO tarefa (tipo, payload) VALUES (?, ?)').run(tipo, JSON.stringify(payload ?? {}))
    return this.obterTarefa(Number(info.lastInsertRowid)) as Tarefa
  }

  obterTarefa(id: number): Tarefa | null {
    const l = this.db.prepare('SELECT * FROM tarefa WHERE id = ?').get(id) as Linha | undefined
    return l ? tarefaDe(l) : null
  }

  reclamarProxima(): Tarefa | null {
    return this.db.transaction((): Tarefa | null => {
      const l = this.db.prepare("SELECT id FROM tarefa WHERE estado = 'fila' ORDER BY id LIMIT 1").get() as Linha | undefined
      if (!l) return null
      this.db
        .prepare("UPDATE tarefa SET estado = 'a_correr', tentativas = tentativas + 1, iniciado_em = datetime('now') WHERE id = ?")
        .run(l.id)
      return this.obterTarefa(l.id as number)
    })()
  }

  marcarFeita(id: number, resultado: unknown): void {
    this.db
      .prepare("UPDATE tarefa SET estado = 'feita', resultado = ?, erro = NULL, terminado_em = datetime('now') WHERE id = ?")
      .run(JSON.stringify(resultado ?? null), id)
  }

  marcarFalhou(id: number, erro: string, resultado?: unknown): void {
    this.db
      .prepare("UPDATE tarefa SET estado = 'falhou', erro = ?, resultado = ?, terminado_em = datetime('now') WHERE id = ?")
      .run(erro, resultado === undefined ? null : JSON.stringify(resultado), id)
  }

  retomarOrfas(): number {
    return this.db.prepare("UPDATE tarefa SET estado = 'fila', iniciado_em = NULL WHERE estado = 'a_correr'").run().changes
  }

  contarTarefas(estado: Tarefa['estado']): number {
    return (this.db.prepare('SELECT COUNT(*) AS c FROM tarefa WHERE estado = ?').get(estado) as { c: number }).c
  }

  listarScripts(espacoId: number): Script[] {
    const ls = this.db.prepare('SELECT * FROM scripts WHERE espaco_id = ? ORDER BY id').all(espacoId) as Linha[]
    return ls.map(scriptDe)
  }

  obterScript(id: number): Script | null {
    const l = this.db.prepare('SELECT * FROM scripts WHERE id = ?').get(id) as Linha | undefined
    return l ? scriptDe(l) : null
  }

  guardarScript(s: ScriptEntrada): Script {
    const estado = ESTADOS_SCRIPT.includes(s.estado) ? s.estado : 'draft'
    const atual = s.id === undefined ? null : this.obterScript(s.id)
    if (s.id !== undefined && !atual) throw new Error(`script ${s.id} not found`)
    const videos = new Map((atual?.variantes ?? []).map((v) => [v.codigo, v.videoPath] as const))
    const n = normalizar(s, videos)
    const comuns = [s.titulo, s.formato, estado, JSON.stringify(n.ganchos), JSON.stringify(n.blocos), txt(s.notas), n.prefixo, JSON.stringify(n.corpos), JSON.stringify(n.ctas), JSON.stringify(n.variantes)]
    if (s.id === undefined) {
      const info = this.db
        .prepare(
          'INSERT INTO scripts (espaco_id, titulo, formato, estado, ganchos, blocos, notas, prefixo, corpos, ctas, variantes, semente_v3) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)',
        )
        .run(s.espacoId, ...comuns)
      return this.obterScript(Number(info.lastInsertRowid))!
    }
    this.db
      .prepare(
        `UPDATE scripts SET titulo = ?, formato = ?, estado = ?, ganchos = ?, blocos = ?, notas = ?, prefixo = ?, corpos = ?, ctas = ?, variantes = ?, updated_at = datetime('now') WHERE id = ?`,
      )
      .run(...comuns, s.id)
    return this.obterScript(s.id)!
  }

  ligarVideoVariante(id: number, codigo: string, caminho: string | null): Script | null {
    const a = this.obterScript(id)
    if (!a || !a.variantes.some((v) => v.codigo === codigo)) return null
    const variantes = a.variantes.map((v) => (v.codigo === codigo ? { ...v, videoPath: caminho } : v))
    this.db.prepare("UPDATE scripts SET variantes = ?, updated_at = datetime('now') WHERE id = ?").run(JSON.stringify(variantes), id)
    return this.obterScript(id)
  }

  ligarVideo(id: number, caminho: string | null): Script | null {
    this.db.prepare("UPDATE scripts SET video_path = ?, updated_at = datetime('now') WHERE id = ?").run(caminho, id)
    return this.obterScript(id)
  }

  // ---- criativos ----
  private criativoDe(l: Linha): Criativo {
    return {
      id: l.id as number, espacoId: l.espaco_id as number, nicho: l.nicho as string, codigo: l.codigo as string, modelo: l.modelo as string,
      formato: l.formato as Criativo['formato'], campos: JSON.parse(l.campos as string) as Criativo['campos'], estado: l.estado as EstadoCriativo,
      pngPath: (l.png_path as string | null) ?? null, notas: l.notas as string, createdAt: l.created_at as string, updatedAt: l.updated_at as string,
      autor: l.autor as AutorCriativo, paiId: (l.pai_id as number | null) ?? null,
    }
  }

  /** Idempotente: a chave e (espaco, codigo); o que ja existe, mesmo editado, nunca e tocado. */
  private semearCriativos(): void {
    const ins = this.db.prepare(
      `INSERT OR IGNORE INTO criativos (espaco_id, nicho, codigo, modelo, formato, campos, estado, notas)
       VALUES ((SELECT id FROM espaco WHERE nome = ?), ?, ?, ?, ?, ?, ?, ?)`,
    )
    // Revisao da semente: linhas que o utilizador nunca editou (editado = 0) acompanham o texto/modelo/formato actual da semente.
    const rev = this.db.prepare(
      `UPDATE criativos SET modelo = ?, formato = ?, campos = ?, updated_at = datetime('now')
       WHERE espaco_id = (SELECT id FROM espaco WHERE nome = ?) AND codigo = ? AND editado = 0 AND (campos <> ? OR modelo <> ? OR formato <> ?)`,
    )
    for (const c of criativosSemente()) {
      const campos = JSON.stringify(c.campos)
      ins.run(c.espaco, c.nicho, c.codigo, c.modelo, c.formato, campos, c.estado, c.notas)
      rev.run(c.modelo, c.formato, campos, c.espaco, c.codigo, campos, c.modelo, c.formato)
    }
  }

  listarCriativos(espacoId: number): Criativo[] {
    return (this.db.prepare('SELECT * FROM criativos WHERE espaco_id = ? ORDER BY nicho, codigo').all(espacoId) as Linha[]).map((l) => this.criativoDe(l))
  }

  obterCriativo(id: number): Criativo | null {
    const l = this.db.prepare('SELECT * FROM criativos WHERE id = ?').get(id) as Linha | undefined
    return l ? this.criativoDe(l) : null
  }

  guardarCriativo(c: CriativoEntrada): Criativo {
    const campos = JSON.stringify(c.campos ?? {})
    if (typeof c.id === 'number') {
      this.db
        .prepare("UPDATE criativos SET nicho = ?, codigo = ?, modelo = ?, formato = ?, campos = ?, estado = ?, notas = ?, editado = 1, updated_at = datetime('now') WHERE id = ?")
        .run(c.nicho, c.codigo, c.modelo, c.formato, campos, c.estado, c.notas, c.id)
      const r = this.obterCriativo(c.id)
      if (!r) throw new Error('criativo not found')
      return r
    }
    const info = this.db
      .prepare('INSERT INTO criativos (espaco_id, nicho, codigo, modelo, formato, campos, estado, notas) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(c.espacoId, c.nicho, c.codigo, c.modelo, c.formato, campos, c.estado, c.notas)
    const novoId = Number(info.lastInsertRowid)
    if (c.autor || typeof c.paiId === 'number') this.db.prepare('UPDATE criativos SET autor = COALESCE(?, autor), pai_id = COALESCE(?, pai_id) WHERE id = ?').run(c.autor ?? null, c.paiId ?? null, novoId)
    return this.obterCriativo(novoId) as Criativo
  }

  guardarVersao(criativoId: number, rotulo = ''): void {
    const c = this.obterCriativo(criativoId)
    if (!c) return
    this.db.prepare('INSERT INTO criativo_versoes (criativo_id, modelo, formato, campos, rotulo) VALUES (?, ?, ?, ?, ?)').run(criativoId, c.modelo, c.formato, JSON.stringify(c.campos), rotulo)
  }

  listarVersoes(criativoId: number): VersaoCriativo[] {
    return (this.db.prepare('SELECT * FROM criativo_versoes WHERE criativo_id = ? ORDER BY id DESC LIMIT 60').all(criativoId) as Linha[]).map((l) => ({
      id: l.id as number, criativoId: l.criativo_id as number, rotulo: l.rotulo as string, em: l.created_at as string, modelo: l.modelo as string,
      formato: l.formato as VersaoCriativo['formato'], campos: JSON.parse(l.campos as string) as VersaoCriativo['campos'],
    }))
  }

  private meuTemplateDe(l: Linha): MeuTemplate {
    return { id: l.id as number, espacoId: l.espaco_id as number, nome: l.nome as string, modelo: l.modelo as string, formato: l.formato as MeuTemplate['formato'], campos: JSON.parse(l.campos as string) as MeuTemplate['campos'], em: l.created_at as string }
  }

  listarMeusTemplates(espacoId: number): MeuTemplate[] {
    return (this.db.prepare('SELECT * FROM templates_meus WHERE espaco_id = ? ORDER BY id DESC').all(espacoId) as Linha[]).map((l) => this.meuTemplateDe(l))
  }

  guardarMeuTemplate(t: EntradaMeuTemplate): MeuTemplate {
    const info = this.db.prepare('INSERT INTO templates_meus (espaco_id, nome, modelo, formato, campos) VALUES (?, ?, ?, ?, ?)').run(t.espacoId, t.nome, t.modelo, t.formato, JSON.stringify(t.campos))
    return this.meuTemplateDe(this.db.prepare('SELECT * FROM templates_meus WHERE id = ?').get(Number(info.lastInsertRowid)) as Linha)
  }

  /** Nova variante com o codigo seguinte (VET_EST_A1 -> VET_EST_A2); nasce draft e sem PNG. */
  duplicarCriativo(id: number): Criativo | null {
    const o = this.obterCriativo(id)
    if (!o) return null
    const m = /^(.*?)(\d+)$/.exec(o.codigo)
    const prefixo = m ? (m[1] as string) : o.codigo
    let n = m ? Number(m[2]) + 1 : 2
    const existe = this.db.prepare('SELECT 1 FROM criativos WHERE espaco_id = ? AND codigo = ?')
    while (existe.get(o.espacoId, `${prefixo}${n}`)) n++
    const novo = this.guardarCriativo({ espacoId: o.espacoId, nicho: o.nicho, codigo: `${prefixo}${n}`, modelo: o.modelo, formato: o.formato, campos: o.campos, estado: 'draft', notas: o.notas })
    this.db.prepare('UPDATE criativos SET pai_id = ?, autor = ? WHERE id = ?').run(o.id, o.autor, novo.id)
    return this.obterCriativo(novo.id)
  }

  definirEstadoCriativo(id: number, estado: EstadoCriativo): Criativo | null {
    this.db.prepare("UPDATE criativos SET estado = ?, updated_at = datetime('now') WHERE id = ?").run(estado, id)
    return this.obterCriativo(id)
  }

  ligarPngCriativo(id: number, caminho: string | null): void {
    this.db.prepare('UPDATE criativos SET png_path = ? WHERE id = ?').run(caminho, id)
  }

  // ---- validacao (dominio em ../criativos/validacao.ts; aqui so liga a esta ligacao) ----
  registarVeredicto(e: dominioValidacao.EntradaVeredicto): { validacao: Validacao; estado: EstadoValidacao } {
    return dominioValidacao.registarVeredicto(this.db, e)
  }

  historicoValidacao(criativoId: number): Validacao[] {
    return dominioValidacao.historicoValidacao(this.db, criativoId)
  }

  estadoValidacao(criativoId: number): EstadoValidacao {
    return dominioValidacao.estadoValidacao(this.db, criativoId)
  }

  estadosValidacao(espacoId: number): Record<number, EstadoValidacao> {
    return dominioValidacao.estadosValidacao(this.db, espacoId)
  }

  filaValidacao(f: FiltroFila): Criativo[] {
    return dominioValidacao.filaValidacao(this.db, f, (l) => this.criativoDe(l))
  }

  placarValidacao(espacoId: number): LinhaPlacar[] {
    return dominioValidacao.placarValidacao(this.db, espacoId)
  }

  podeExportar(criativoId: number): { ok: true } | { ok: false; erro: string } {
    return dominioValidacao.podeExportar(this.db, criativoId)
  }

  escreverAprendizagem(ficheiro: string): string {
    return dominioValidacao.escreverAprendizagem(this.db, ficheiro)
  }

  fechar(): void {
    this.db.close()
  }
}
