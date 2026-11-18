import { beforeEach, describe, expect, it } from 'vitest'
import Database from 'better-sqlite3'
import { SqliteRepo } from '../src/main/db/sqlite'
import { MIGRACOES } from '../src/main/db/migracoes'
import { CAMPOS_FICHA, FICHA_MAX, fichaParaTexto, fichaVazia, validarFicha } from '../src/shared/ficha'
import { NucleoCopiloto } from '../src/main/copiloto/nucleo'
import { promptComContexto } from '../src/main/copiloto/claude-cop'
import { montarPrompt } from '../src/main/ganchos'
import { decidir } from '../src/shared/copiloto'

let repo: SqliteRepo
const id = (nome: string): number => repo.listarEspacos().find((e) => e.nome === nome)!.id
beforeEach(() => {
  repo = new SqliteRepo(':memory:')
  repo.migrar()
  repo.semear()
})

describe('ficha: migracao', () => {
  it('acrescenta a coluna sem tocar nos dados existentes', () => {
    const raw = new Database(':memory:')
    raw.exec("CREATE TABLE _migracao (versao INTEGER PRIMARY KEY, nome TEXT NOT NULL, aplicada_em TEXT NOT NULL DEFAULT (datetime('now')))")
    for (const m of MIGRACOES.filter((x) => x.versao <= 10)) {
      raw.exec(m.sql)
      raw.prepare('INSERT INTO _migracao (versao, nome) VALUES (?, ?)').run(m.versao, m.nome)
    }
    raw.exec("INSERT INTO espaco (nome, sigla) VALUES ('X','X'); INSERT INTO marca (espaco_id, nome, lingua, descricao, cores) VALUES (1,'X','pt-PT','desc antiga','#000')")
    raw.exec(MIGRACOES.find((m) => m.versao === 11)!.sql)
    const l = raw.prepare('SELECT nome, descricao, cores, ficha, ficha_semeada FROM marca').get() as Record<string, unknown>
    expect(l).toEqual({ nome: 'X', descricao: 'desc antiga', cores: '#000', ficha: '{}', ficha_semeada: 0 })
  })
})

describe('ficha: guardar e ler', () => {
  it('roundtrip aparado', () => {
    const e = id('Espaço Terceiro')
    const f = repo.guardarFicha(e, { oferta: '  Apps para laboratorios  ', preco: '1000' })
    expect(f.oferta).toBe('Apps para laboratorios')
    expect(repo.lerFicha(e).preco).toBe('1000')
    expect(repo.lerFicha(e).publico).toBe('')
  })
  it('rejeita chave desconhecida, tipo errado, excesso e nao-objecto', () => {
    const e = id('Espaço Terceiro')
    expect(() => repo.guardarFicha(e, { nada: 'x' })).toThrow(/unknown/)
    expect(() => repo.guardarFicha(e, { oferta: 3 })).toThrow(/string/)
    expect(() => repo.guardarFicha(e, { oferta: 'a'.repeat(FICHA_MAX + 1) })).toThrow(/longer/)
    expect(() => validarFicha(null)).toThrow()
    expect(() => validarFicha([])).toThrow()
  })
  it('espaco sem marca da erro', () => {
    expect(() => repo.guardarFicha(9999, {})).toThrow(/no brand/)
  })
})

describe('ficha: semente', () => {
  it('preenche as fichas vazias e deixa o preco da LR vazio', () => {
    const lr = repo.lerFicha(id('Espaço Exemplo'))
    expect(lr.publico).toContain('Descreve aqui quem compra')
    expect(lr.oferta).toContain('Descreve aqui o que vendes')
    expect(lr.preco).toBe('')
    expect(repo.lerFicha(id('Espaço Segundo')).provas).toContain('precisa de autorização antes de usar')
    expect(repo.lerFicha(id('Espaço Segundo')).preco).toBe('')
    expect(repo.lerFicha(id('Espaço Pessoal')).tom).toBe('tu')
    expect(repo.lerFicha(id('Espaço Pessoal')).objetivo).toContain('consultoria')
  })
  it('nao sobrepoe o que o dono escreveu, nem repoe o que ele apagou', () => {
    const e = id('Espaço Exemplo')
    repo.guardarFicha(e, { oferta: 'minha oferta' })
    repo.semear()
    expect(repo.lerFicha(e).oferta).toBe('minha oferta')
    expect(repo.lerFicha(e).publico).toBe('')
    repo.guardarFicha(e, {})
    repo.semear()
    expect(repo.lerFicha(e).oferta).toBe('')
  })
  it('ficha com texto escrito antes da semente fica intacta', () => {
    const raw = new SqliteRepo(':memory:')
    raw.migrar()
    raw.semear()
    const e = raw.listarEspacos()[1]!.id
    raw.guardarFicha(e, { tom: 'formal' })
    raw.semear()
    expect(raw.lerFicha(e).tom).toBe('formal')
  })
})

describe('ficha: chega ao gerador e ao Copiloto', () => {
  it('fichaParaTexto so inclui campos preenchidos', () => {
    const f = { ...fichaVazia(), oferta: 'Reels', proibido: 'ROI garantido\nnunca' }
    const t = fichaParaTexto(f)
    expect(t).toContain('Ficha do negócio')
    expect(t).toContain('Offer: Reels')
    expect(t).toContain('NEVER say: ROI garantido / nunca')
    expect(t).not.toContain('Price')
    expect(fichaParaTexto(fichaVazia())).toBe('')
    expect(CAMPOS_FICHA).toHaveLength(15)
  })
  it('prompt de ganchos e prompt do Copiloto levam o bloco', () => {
    const bloco = fichaParaTexto({ ...fichaVazia(), oferta: 'Reels' })
    expect(montarPrompt({ titulo: 't', corpo: 'c', existentes: [], n: 3, ficha: bloco })).toContain('Offer: Reels')
    expect(montarPrompt({ titulo: 't', corpo: 'c', existentes: [], n: 3 })).not.toContain('Ficha')
    const ctx = { espacoId: 1, espaco: 'LR', tela: 'brand', criativoId: null, criativoCodigo: null, modelo: null }
    expect(promptComContexto(ctx, 'ola', bloco)).toContain('Offer: Reels')
    expect(promptComContexto(ctx, 'ola')).toBe(promptComContexto(ctx, 'ola', ''))
  })
  it('get_business_profile devolve a ficha do espaco activo, em qualquer modo', async () => {
    const e = id('Espaço Terceiro')
    repo.guardarFicha(e, { oferta: 'Apps' })
    const nucleo = new NucleoCopiloto({
      repo, modo: () => 'ask', contexto: () => ({ espacoId: e, espaco: 'Espaço Terceiro', tela: 'brand', criativoId: null, criativoCodigo: null, modelo: null }),
      lerRegras: () => '', listarFotos: () => [], exportarLote: () => Promise.resolve({ pasta: null, itens: [] }), gravarRecomendacao: () => 'x', emitir: () => undefined,
    })
    expect(decidir('ask', 'get_business_profile')).toBe('executar')
    const r = await nucleo.chamar('get_business_profile', {})
    expect(r.status).toBe('ok')
    expect((r as { resultado: { oferta: string } }).resultado.oferta).toBe('Apps')
  })
})
