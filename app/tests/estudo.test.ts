import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { blocoRegras, framePerto, limparFicha, temposFrames } from '../src/shared/estudo'
import { duracaoDoFfmpeg, fichaCurta, padroesAprendidos, registarEstudo, videoNaPasta, type DepsEstudo } from '../src/main/estudo/servico'
import { SqliteRepo } from '../src/main/db/sqlite'
import type { Analise } from '../src/shared/pesquisa'

describe('estudo: funções puras', () => {
  it('limparFicha corta textos, limita listas e descarta categorias desconhecidas', () => {
    const f = limparFicha({
      resumo: 'x'.repeat(900),
      gancho: { texto: 'Pergunta', tipo: 'pergunta', ateSeg: 99 },
      blocos: Array.from({ length: 20 }, (_, i) => ({ inicioSeg: i, fimSeg: i + 1, nome: `B${i}`, descricao: 'd' })),
      cortesPorMinuto: 9999,
      licoes: [{ titulo: '', porque: 'sem título' }, { titulo: 'Corta cedo', porque: 'retém', segundo: 3 }],
      categorias: ['ganchos', 'inventada', 'ganchos', 'cta'],
    }, 30)
    expect(f.resumo.length).toBe(400)
    expect(f.gancho.ateSeg).toBe(30)
    expect(f.blocos).toHaveLength(12)
    expect(f.cortesPorMinuto).toBe(400)
    expect(f.licoes).toEqual([{ titulo: 'Corta cedo', porque: 'retém', segundo: 3 }])
    expect(f.categorias).toEqual(['ganchos', 'cta'])
  })

  it('limparFicha aguenta lixo sem inventar nada', () => {
    const f = limparFicha(null, 10)
    expect(f.gancho.texto).toBe('')
    expect(f.blocos).toEqual([])
    expect(f.licoes).toEqual([])
  })

  it('temposFrames espalha os frames e respeita vídeos curtos', () => {
    const t = temposFrames(32, 16)
    expect(t).toHaveLength(16)
    expect(t[0]).toBe(1)
    expect(t[15]).toBe(31)
    expect(temposFrames(3, 16)).toHaveLength(4)
    expect(temposFrames(0, 16)).toEqual([0])
  })

  it('framePerto escolhe o frame mais perto do segundo', () => {
    expect(framePerto([1, 3, 5, 7], 4.2)).toBe(2)
    expect(framePerto([1, 3, 5, 7], 0)).toBe(0)
  })

  it('blocoRegras só junta regras ativas do alvo e respeita o limite', () => {
    const regras = [
      { texto: 'Gancho em 2 s', alvo: 'guioes' as const, ativa: true },
      { texto: 'Desligada', alvo: 'guioes' as const, ativa: false },
      { texto: 'Só storyboard', alvo: 'storyboard' as const, ativa: true },
      { texto: 'y'.repeat(2000), alvo: 'guioes' as const, ativa: true },
    ]
    const b = blocoRegras(regras, 'guioes')
    expect(b).toContain('- Gancho em 2 s')
    expect(b).not.toContain('Desligada')
    expect(b).not.toContain('Só storyboard')
    expect(b).not.toContain('yyyy')
    expect(blocoRegras(regras, 'criativos')).toBe('')
  })

  it('duracaoDoFfmpeg lê a duração do stderr', () => {
    expect(duracaoDoFfmpeg('  Duration: 00:01:02.50, start: 0')).toBeCloseTo(62.5)
    expect(duracaoDoFfmpeg('nada')).toBe(0)
  })

  it('videoNaPasta prefere video.mp4 e aceita outro vídeo', () => {
    const d = mkdtempSync(join(tmpdir(), 'estudo-'))
    expect(videoNaPasta(d)).toBeNull()
    writeFileSync(join(d, 'clip.mov'), 'x')
    expect(videoNaPasta(d)).toBe(join(d, 'clip.mov'))
    writeFileSync(join(d, 'video.mp4'), 'x')
    expect(videoNaPasta(d)).toBe(join(d, 'video.mp4'))
    expect(videoNaPasta(join(d, 'nao-existe'))).toBeNull()
  })

  it('fichaCurta resume a ficha numa linha por campo', () => {
    const f = limparFicha({ gancho: { texto: 'Olá', tipo: 'pergunta', ateSeg: 2 }, blocos: [{ inicioSeg: 0, fimSeg: 3, nome: 'Gancho', descricao: '' }], cortesPorMinuto: 30 }, 60)
    const s = fichaCurta(7, 'Vídeo', f)
    expect(s).toContain('### id 7: Vídeo')
    expect(s).toContain('Gancho 0-3s')
    expect(s).toContain('cortes/min: 30')
  })
})

describe('estudo: síntese e regras nos prompts', () => {
  it('grava só padrões com vídeos reais, mantém lições aprendidas e alimenta padroesAprendidos', async () => {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    const db = repo.conexao
    const ins = db.prepare("INSERT INTO reverse_analise (id, alvo, tipo, nome, estado, pasta_video, origem) VALUES (?, ?, 'video', ?, 'pronto', ?, 'importada')")
    const pasta = mkdtempSync(join(tmpdir(), 'estudo-db-'))
    for (const id of [1, 2, 3]) {
      mkdirSync(join(pasta, String(id)))
      ins.run(id, `v${id}`, `Vídeo ${id}`, join(pasta, String(id)))
      db.prepare("INSERT INTO estudo_video (analise_id, estado, dados, tempos, duracao) VALUES (?, 'pronto', ?, '[1,2]', 10)").run(id, JSON.stringify({ gancho: { texto: 'g', tipo: 't', ateSeg: 1 } }))
    }
    db.prepare("INSERT INTO estudo_licao (titulo, porque, aprendida) VALUES ('Corta cedo', 'x', 1)").run()
    const handlers = new Map<string, (...a: unknown[]) => unknown>()
    const analises: Analise[] = [1, 2, 3].map((id) => ({ id, alvo: `v${id}`, tipo: 'video', nome: `Vídeo ${id}`, foco: '', estado: 'pronto', passo: '', relatorio: '', pasta: null, erro: null, custoUsd: null, criadoEm: '', acabadoEm: null, pastaVideo: join(pasta, String(id)), origem: 'importada', capa: null, duracaoSeg: null, descricao: '' }))
    const deps: DepsEstudo = {
      ipcMain: { handle: (c: string, h: (...a: unknown[]) => unknown) => handlers.set(c, h) } as unknown as DepsEstudo['ipcMain'],
      db,
      pasta: join(pasta, 'estudo'),
      ffmpeg: 'ffmpeg',
      chaveGemini: async () => null,
      analises: () => analises,
      claude: async () => ({
        ok: true,
        erro: null,
        saida: {
          padroes: [
            { categoria: 'ganchos', titulo: 'Pergunta nos 2 s', como: 'Faz a pergunta logo.', ids: [1, 2, 99], exemplos: [{ id: 1, segundo: 1 }, { id: 99, segundo: 1 }] },
            { categoria: 'cta', titulo: 'Só num vídeo', como: '', ids: [3], exemplos: [] },
            { categoria: 'inventada', titulo: 'Fora', como: '', ids: [1, 2], exemplos: [] },
          ],
          licoes: [{ titulo: 'Corta cedo', porque: 'retém', id: 2, segundo: 1 }, { titulo: 'Nova', porque: 'y', id: 42, segundo: 0 }],
          regras: [{ texto: 'Abre com uma pergunta', alvo: 'guioes', suporte: 2 }, { texto: 'Alvo mau', alvo: 'x', suporte: 1 }],
        },
      }),
      emitir: () => undefined,
      lerConfig: () => '1',
      gravarConfig: () => undefined,
    }
    registarEstudo(deps)
    await handlers.get('estudo:sintetizar')!({})
    await new Promise((r) => setTimeout(r, 20))
    const padroes = (await handlers.get('estudo:padroes')!({})) as Array<{ titulo: string; frequencia: number; exemplos: Array<{ analiseId: number }> }>
    expect(padroes.map((p) => p.titulo)).toEqual(['Pergunta nos 2 s'])
    expect(padroes[0]!.frequencia).toBe(2)
    expect(padroes[0]!.exemplos.map((e) => e.analiseId)).toEqual([1])
    const licoes = (await handlers.get('estudo:licoes')!({})) as Array<{ titulo: string; aprendida: boolean; exemplo: unknown }>
    expect(licoes.find((l) => l.titulo === 'Corta cedo')!.aprendida).toBe(true)
    expect(licoes.find((l) => l.titulo === 'Nova')!.exemplo).toBeNull()
    expect(padroesAprendidos('guioes')).toContain('Abre com uma pergunta')
    expect(padroesAprendidos('storyboard')).toBe('')
    const regras = (await handlers.get('estudo:regras')!({})) as Array<{ id: number }>
    expect(regras).toHaveLength(1)
    await handlers.get('estudo:ativarRegra')!({}, regras[0]!.id, false)
    expect(padroesAprendidos('guioes')).toBe('')
  })
})
