import { describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { extrairFontes, promptComHistorico, RepoPesquisa } from '../src/main/pesquisa/servico'
import { detetarTipo, nomeDoAlvo, RepoReverse, validarAlvo, REA_APP, REA_SITE } from '../src/main/reverse/servico'
import { argsAgente } from '../src/main/agente/claude-agente'
import { OBSCURA_LEITURA, OBSCURA_REVERSE } from '../src/main/agente/ferramentas'
import { MIGRACOES } from '../src/main/db/migracoes'

describe('pesquisa', () => {
  it('extrai fontes sem repetidos nem pontuação final', () => {
    expect(extrairFontes('Ver https://a.pt/x. e https://a.pt/x e (https://b.com/y)')).toEqual(['https://a.pt/x', 'https://b.com/y'])
  })
  it('histórico vai no prompt, só as últimas 8', () => {
    const m = (i: number) => ({ id: i, conversa: 'c', papel: (i % 2 ? 'assistant' : 'user') as 'user' | 'assistant', texto: `m${i}`, ferramentas: [], fontes: [], custoUsd: null, criadoEm: '' })
    const p = promptComHistorico(Array.from({ length: 10 }, (_, i) => m(i)), 'nova')
    expect(p).not.toContain('m1\n')
    expect(p).toContain('m9')
    expect(p.endsWith('Nova pergunta: nova')).toBe(true)
    expect(promptComHistorico([], 'só')).toBe('só')
  })
  it('guarda e lista conversas', () => {
    const r = new SqliteRepo(':memory:')
    r.migrar()
    const p = new RepoPesquisa(r.conexao)
    p.guardar({ conversa: 'conv-123', papel: 'user', texto: 'Olá mundo', ferramentas: [], fontes: [], custoUsd: null })
    p.guardar({ conversa: 'conv-123', papel: 'assistant', texto: 'Resposta', ferramentas: ['WebSearch'], fontes: ['https://x.pt'], custoUsd: 0.01 })
    expect(p.conversas()[0]).toMatchObject({ id: 'conv-123', titulo: 'Olá mundo', n: 2 })
    expect(p.mensagens('conv-123')[1]!.fontes).toEqual(['https://x.pt'])
    expect(p.apagar('conv-123')).toBe(true)
  })
})

describe('agente claude: só leitura', () => {
  it('args fecham MCP, hooks e sessão', () => {
    const a = argsAgente('mcp.json', { sistema: 's', permitidas: ['WebSearch'], nativas: ['WebSearch'] })
    expect(a).toContain('--strict-mcp-config')
    expect(a[a.indexOf('--setting-sources') + 1]).toBe('project')
    expect(a).toContain('--no-session-persistence')
    expect(a.join(' ')).not.toMatch(/Bash|Edit|Write|dangerously/)
  })
  it('a Pesquisa não preenche formulários nem mexe em cookies ou JS', () => {
    expect(OBSCURA_LEITURA.some((t) => /fill|type|cookie|storage|evaluate|form/.test(t))).toBe(false)
    expect(OBSCURA_REVERSE.some((t) => /fill|type|cookie|storage/.test(t))).toBe(false)
  })
  it('o REA nunca corre nem instala o alvo', () => {
    expect([...REA_APP, ...REA_SITE].some((t) => /frida|gdb|adb|install|push|start_|instrument|debug/.test(t))).toBe(false)
  })
})

describe('engenharia reversa', () => {
  it('deteta o tipo', () => {
    expect(detetarTipo('https://www.instagram.com/p/Df8OLByCbCX/')).toBe('video')
    expect(detetarTipo('https://www.tiktok.com/@x/video/1')).toBe('video')
    expect(detetarTipo('https://youtu.be/abc')).toBe('video')
    expect(detetarTipo('https://eliteagency.digital')).toBe('site')
    expect(detetarTipo('C:/pasta/app.exe')).toBe('app')
    expect(detetarTipo('C:/pasta/filme.mp4')).toBe('video')
    expect(detetarTipo('olá')).toBeNull()
  })
  it('recusa alvos internos e caminhos que não existem', () => {
    for (const a of ['http://localhost:3000', 'http://127.0.0.1', 'http://192.168.1.2/x', 'http://10.0.0.1', 'file:///C:/x', 'C:/nao/existe.exe', 'javascript:alert(1)']) expect(() => validarAlvo(a)).toThrow()
    expect(validarAlvo('https://eliteagency.digital')).toBe('https://eliteagency.digital/')
  })
  it('nomes legíveis', () => {
    expect(nomeDoAlvo('https://www.instagram.com/p/Df8OLByCbCX/')).toBe('instagram.com Df8OLByCbCX')
    expect(nomeDoAlvo('https://eliteagency.digital/')).toBe('eliteagency.digital')
  })
  it('fila: criar, mudar, retomar o que ficou a meio', () => {
    const r = new SqliteRepo(':memory:')
    r.migrar()
    const rv = new RepoReverse(r.conexao)
    const a = rv.criar({ alvo: 'https://x.pt/', tipo: 'site', nome: 'x.pt', foco: '' })
    rv.mudar(a.id, { estado: 'a-correr', passo: 'A abrir' })
    expect(rv.retomar()).toEqual([a.id])
    expect(rv.obter(a.id)!.estado).toBe('fila')
    const b = rv.mudar(a.id, { estado: 'pronto', relatorio: '## Resumo', acabado: true })
    expect(b.acabadoEm).not.toBeNull()
  })
  it('migração 15 é a última e só cria tabelas', () => {
    const m = MIGRACOES[MIGRACOES.length - 1]!
    expect(m.versao).toBe(15)
    expect(m.sql).not.toMatch(/ALTER|DROP|DELETE/i)
  })
})
