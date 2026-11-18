import { describe, expect, it } from 'vitest'
import { argsClaude, lerClaude } from '../src/main/motor/claude'
import { correr } from '../src/main/motor/motor'
import { claudeJson, criarDeps, PEDIDO, resolverFalso, spawnerFixo } from './ajuda'

describe('lerClaude', () => {
  it('sucesso: structured_output, custo e tokens', () => {
    const r = lerClaude(claudeJson())
    expect(r.saida).toEqual({ ok: true, gancho: 'ola' })
    expect(r.custoUsd).toBe(0.008)
    expect(r.tokens).toMatchObject({ entrada: 2, cacheCriacao: 1800, saida: 50, total: 1852 })
  })
  it('is_error sem sessao -> sem_sessao', () => {
    const r = lerClaude(claudeJson({ is_error: true, result: 'Not logged in · Please run /login', structured_output: undefined }))
    expect(r.erro?.tipo).toBe('sem_sessao')
    expect(r.erro?.mensagem).toMatch(/log in/)
  })
  it('is_error limite -> limite', () => {
    expect(lerClaude(claudeJson({ is_error: true, result: 'You have hit your usage limit' })).erro?.tipo).toBe('limite')
  })
  it('is_error generico -> falha_processo', () => {
    expect(lerClaude(claudeJson({ is_error: true, result: 'boom' })).erro?.tipo).toBe('falha_processo')
  })
  it('sem structured_output -> sem_saida (nao inventa)', () => {
    expect(lerClaude(claudeJson({ structured_output: undefined })).erro?.tipo).toBe('sem_saida')
  })
  it('lixo -> sem_saida', () => {
    expect(lerClaude('<<<garbage').erro?.tipo).toBe('sem_saida')
    expect(lerClaude('[1,2]').erro?.tipo).toBe('sem_saida')
  })
  it('args: sem --bare, com system prompt proprio e login de projecto', () => {
    const a = argsClaude(PEDIDO)
    expect(a).not.toContain('--bare')
    expect(a).toEqual(expect.arrayContaining(['-p', '--no-session-persistence', '--setting-sources', 'project', '--system-prompt', 's']))
    expect(a[a.indexOf('--tools') + 1]).toBe('')
  })
  it('args: --strict-mcp-config sem --mcp-config (nao carrega os conectores da conta)', () => {
    const a = argsClaude(PEDIDO)
    expect(a).toContain('--strict-mcp-config')
    expect(a).not.toContain('--mcp-config')
  })
})

describe('correr (claude, spawner falso)', () => {
  it('ok e regista a chamada', async () => {
    const { deps, registos } = criarDeps(spawnerFixo({ stdout: claudeJson() }))
    const r = await correr(PEDIDO, deps)
    expect(r.ok).toBe(true)
    expect(registos).toHaveLength(1)
    expect(registos[0]).toMatchObject({ motor: 'claude', ok: true, tokensCacheCreate: 1800 })
  })
  it('exit != 0 sem JSON -> falha_processo', async () => {
    const { deps } = criarDeps(spawnerFixo({ code: 1, stderr: 'kaboom' }))
    const r = await correr(PEDIDO, deps)
    expect(r.erro?.tipo).toBe('falha_processo')
  })
  it('binario inexistente (resolver) e ENOENT -> binario_nao_encontrado', async () => {
    const a = criarDeps(spawnerFixo({}), { claude: () => null, codex: () => null })
    expect((await correr(PEDIDO, a.deps)).erro?.tipo).toBe('binario_nao_encontrado')
    const b = criarDeps(spawnerFixo({ code: null, erroSpawn: 'ENOENT' }), resolverFalso)
    expect((await correr(PEDIDO, b.deps)).erro?.tipo).toBe('binario_nao_encontrado')
  })
})
