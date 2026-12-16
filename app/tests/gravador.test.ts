import { describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { SqliteRepo } from '../src/main/db/sqlite'
import { MIGRACOES } from '../src/main/db/migracoes'
import { deLinha, validarContacto } from '../src/main/chamadas/servico'
import { registarGravador, type Barra } from '../src/main/gravador/servico'
import { intervalo, responderFicheiro } from '../src/main/gravador/ficheiro'
import { juntarFalas, mmss, parecenca, textoDaChamada, validarMarca, validarPedido, type ComandoBarra } from '../src/shared/gravador'
import type { EventoChamadas } from '../src/shared/chamadas'

const LEAD = { tipo: 'lead', id: '716b6c20-8550-4867-be45-43e5cdb66a5e', nome: 'Ana Exemplo', empresa: null, email: null }

describe('gravador: regras puras', () => {
  it('migração 27 só acrescenta colunas', () => {
    const m = MIGRACOES.find((x) => x.versao === 27)!
    expect(m.nome).toBe('chamadas_gravador')
    expect(m.sql).not.toMatch(/DROP|DELETE|UPDATE/i)
  })

  it('mmss com e sem horas', () => {
    expect(mmss(0)).toBe('00:00')
    expect(mmss(768.9)).toBe('12:48')
    expect(mmss(3725)).toBe('1:02:05')
    expect(mmss(-5)).toBe('00:00')
  })

  it('junta as pistas pela ordem do tempo, com Gui e Cliente', () => {
    const f = juntarFalas(
      [{ de: 5, ate: 8, texto: 'Faz sentido. O que te mostravam?' }],
      [
        { de: 0, ate: 4, texto: 'Já trabalhei com uma agência.' },
        { de: 9, ate: 12, texto: 'Só visualizações.' },
      ],
    )
    expect(f.map((x) => `${x.quem}@${x.de}`)).toEqual(['cliente@0', 'gui@5', 'cliente@9'])
  })

  it('tira o eco: a voz do cliente que entrou no microfone ao mesmo tempo', () => {
    const f = juntarFalas(
      [
        { de: 10.2, ate: 14, texto: 'eu queria era saber quantas pessoas me ligaram' },
        { de: 20, ate: 22, texto: 'Então medimos contactos.' },
      ],
      [{ de: 10, ate: 14, texto: 'Eu queria era saber quantas pessoas me ligaram por causa disso.' }],
    )
    expect(f.filter((x) => x.quem === 'gui').map((x) => x.texto)).toEqual(['Então medimos contactos.'])
    expect(f).toHaveLength(2)
  })

  it('não confunde frases diferentes ao mesmo tempo com eco', () => {
    const f = juntarFalas([{ de: 1, ate: 3, texto: 'Sim, claro, combinado' }], [{ de: 1, ate: 3, texto: 'Então fica para janeiro' }])
    expect(f).toHaveLength(2)
    expect(parecenca('Sim, claro, combinado', 'Então fica para janeiro')).toBe(0)
  })

  it('ignora segmentos vazios ou com tempos inválidos', () => {
    expect(juntarFalas([{ de: Number.NaN, ate: 2, texto: 'x' }, { de: 1, ate: 2, texto: '   ' }], [])).toEqual([])
  })

  it('texto corrido com falas e notas pela ordem', () => {
    const t = textoDaChamada(
      [
        { de: 0, ate: 3, quem: 'cliente', texto: 'Olá.' },
        { de: 70, ate: 72, quem: 'gui', texto: 'Combinado.' },
      ],
      [{ t: 65, texto: 'Orçamento 400 €' }, { t: 66, texto: null }],
    )
    expect(t).toBe('[00:00] Cliente: Olá.\n[01:05] Nota do Gui: Orçamento 400 €\n[01:10] Gui: Combinado.')
  })

  it('valida notas e pedidos', () => {
    expect(validarMarca({ t: 12.345, texto: '  janeiro   400 €  ' })).toEqual({ t: 12.3, texto: 'janeiro 400 €' })
    expect(validarMarca({ t: 3, texto: null })).toEqual({ t: 3, texto: null })
    expect(() => validarMarca({ t: -1, texto: 'x' })).toThrow('Tempo')
    expect(() => validarMarca({ t: 1, texto: '   ' })).toThrow('vazia')
    expect(() => validarMarca({ t: 1, texto: 5 })).toThrow('inválida')
    expect(validarPedido({ fonteId: 'window:1234:0', titulo: '' }).titulo).toBe('Chamada gravada')
    expect(() => validarPedido({ fonteId: 'file:///c:/x' })).toThrow('Escolhe')
  })

  it('intervalos de bytes para o vídeo', () => {
    expect(intervalo('bytes=0-99', 1000)).toEqual([0, 99])
    expect(intervalo('bytes=900-', 1000)).toEqual([900, 999])
    expect(intervalo('bytes=-100', 1000)).toEqual([900, 999])
    expect(intervalo('bytes=0-5000', 1000)).toEqual([0, 999])
    expect(intervalo('bytes=2000-', 1000)).toBeNull()
    expect(intervalo('items=0-1', 1000)).toBeNull()
    expect(intervalo(null, 1000)).toBeNull()
  })

  it('serve o ficheiro por partes', async () => {
    const p = mkdtempSync(join(tmpdir(), 'grav-f-'))
    try {
      const f = join(p, 'v.webm')
      writeFileSync(f, Buffer.from('0123456789'))
      const r = await responderFicheiro(f, 'bytes=2-5', 'video/webm')
      expect(r.status).toBe(206)
      expect(r.headers.get('content-range')).toBe('bytes 2-5/10')
      expect(await r.text()).toBe('2345')
      expect((await responderFicheiro(f, null, 'video/webm')).status).toBe(200)
      expect((await responderFicheiro(f, 'bytes=50-', 'video/webm')).status).toBe(416)
      expect((await responderFicheiro(join(p, 'nao.webm'), null, 'video/webm')).status).toBe(404)
    } finally {
      rmSync(p, { recursive: true, force: true })
    }
  })
})

describe('gravador: serviço', () => {
  const montar = (o: { segmentos?: (f: string) => Promise<Array<{ de: number; ate: number; texto: string }>>; remontar?: (a: string, b: string) => Promise<void> } = {}) => {
    const repo = new SqliteRepo(':memory:')
    repo.migrar()
    const pasta = mkdtempSync(join(tmpdir(), 'grav-s-'))
    const handlers = new Map<string, (...a: unknown[]) => unknown>()
    const enviados: ComandoBarra[] = []
    const eventos: EventoChamadas[] = []
    const analisadas: number[] = []
    let atalhos = false
    let barraFechada = 0
    let aoFechar: (() => void) | null = null
    const barra: Barra = { idConteudo: 77, enviar: (c) => void enviados.push(c), altura: () => undefined, fechar: () => void barraFechada++ }
    const g = registarGravador({
      ipcMain: { handle: (c: string, h: (...a: unknown[]) => unknown) => void handlers.set(c, h) } as never,
      db: repo.conexao,
      pasta,
      fontes: async () => [],
      abrirBarra: (f) => ((aoFechar = f), barra),
      atalhos: { ligar: () => void (atalhos = true), desligar: () => void (atalhos = false) },
      segmentos:
        o.segmentos ??
        (async (f) =>
          f.endsWith('mic.webm') ? [{ de: 5, ate: 7, texto: 'Faz sentido.' }] : [{ de: 0, ate: 3, texto: 'Já trabalhei com uma agência.' }]),
      remontar: o.remontar ?? (async (a, b) => writeFileSync(b, readFileSync(a))),
      analisar: async (id) => {
        analisadas.push(id)
        return deLinha(repo.conexao.prepare('SELECT * FROM chamada WHERE id = ?').get(id) as never)
      },
      validarContacto,
      abrirPasta: () => undefined,
      emitir: (e) => void eventos.push(e),
      agora: () => Date.parse('2026-12-16T15:00:00Z'),
    })
    const daBarra = { sender: { id: 77 } }
    const deOutro = { sender: { id: 5 } }
    const chamar = (c: string, e: unknown, ...a: unknown[]) => handlers.get(c)!(e, ...a)
    const linha = (id: number) => deLinha(repo.conexao.prepare('SELECT * FROM chamada WHERE id = ?').get(id) as never)
    return { g, repo, pasta, chamar, daBarra, deOutro, enviados, eventos, analisadas, linha, estado: () => ({ atalhos, barraFechada }), fecharBarra: () => aoFechar?.(), limpar: () => rmSync(pasta, { recursive: true, force: true }) }
  }

  it('grava as pistas, transcreve, junta Gui/Cliente e analisa', async () => {
    const t = montar()
    try {
      const s = (await t.chamar('gravador:iniciar', {}, { fonteId: 'window:42:0', titulo: 'Consultoria', contacto: LEAD })) as { id: number }
      expect(t.estado().atalhos).toBe(true)
      expect(t.g.fontePara(77)).toBe('window:42:0')
      expect(t.g.fontePara(5)).toBeNull()
      await t.chamar('gravador:pedaco', t.daBarra, 'video', new Uint8Array([1, 2]))
      await t.chamar('gravador:pedaco', t.daBarra, 'video', new Uint8Array([3]))
      await t.chamar('gravador:pedaco', t.daBarra, 'mic', new Uint8Array(3000))
      await t.chamar('gravador:pedaco', t.daBarra, 'sistema', new Uint8Array(3000))
      await t.chamar('gravador:marca', t.daBarra, { t: 6, texto: 'Orçamento 400 €' })
      const c0 = t.linha(s.id)
      expect(c0.origem).toBe('gravador')
      expect(c0.gravacao?.estado).toBe('a gravar')
      expect(c0.contacto?.nome).toBe('Ana Exemplo')
      const pasta = t.repo.conexao.prepare('SELECT pasta FROM chamada WHERE id = ?').get(s.id) as { pasta: string }
      expect([...readFileSync(join(pasta.pasta, 'video.webm'))]).toEqual([1, 2, 3])

      await t.chamar('gravador:parar', t.daBarra, 125)
      await t.g.esperar()
      const c = t.linha(s.id)
      expect(t.estado()).toEqual({ atalhos: false, barraFechada: 1 })
      expect(c.gravacao?.estado).toBe('pronta')
      expect(c.duracaoMin).toBe(2)
      expect(c.gravacao?.falas.map((f) => f.quem)).toEqual(['cliente', 'gui'])
      expect(c.gravacao?.marcas).toEqual([{ t: 6, texto: 'Orçamento 400 €' }])
      expect(c.notas).toContain('[00:05] Gui: Faz sentido.')
      expect(c.notas).toContain('Nota do Gui: Orçamento 400 €')
      expect(t.analisadas).toEqual([s.id])
      expect(t.eventos.some((e) => e.tipo === 'gravacao')).toBe(true)
      expect(await t.chamar('gravador:atual', {})).toBeNull()
    } finally {
      t.limpar()
    }
  })

  it('recusa pedaços e notas de outra janela, pistas e tamanhos inválidos', async () => {
    const t = montar()
    try {
      await t.chamar('gravador:iniciar', {}, { fonteId: 'screen:0:0', titulo: '', contacto: null })
      expect(() => t.chamar('gravador:pedaco', t.deOutro, 'video', new Uint8Array(1))).toThrow('Não há nenhuma gravação')
      expect(() => t.chamar('gravador:pedaco', t.daBarra, 'outra', new Uint8Array(1))).toThrow('Pista inválida')
      expect(() => t.chamar('gravador:pedaco', t.daBarra, 'mic', 'texto')).toThrow('Pedaço')
      expect(() => t.chamar('gravador:marca', t.deOutro, { t: 1, texto: 'x' })).toThrow('Não há nenhuma gravação')
      await expect(t.chamar('gravador:iniciar', {}, { fonteId: 'screen:0:0' })).rejects.toThrow('Já há uma chamada a gravar')
    } finally {
      t.limpar()
    }
  })

  it('contacto inválido não começa a gravação', async () => {
    const t = montar()
    try {
      await expect(t.chamar('gravador:iniciar', {}, { fonteId: 'screen:0:0', contacto: { tipo: 'lead', id: 'x', nome: 'y' } })).rejects.toThrow('Contacto inválido')
      expect(await t.chamar('gravador:atual', {})).toBeNull()
    } finally {
      t.limpar()
    }
  })

  it('cancelar apaga a chamada e a pasta', async () => {
    const t = montar()
    try {
      const s = (await t.chamar('gravador:iniciar', {}, { fonteId: 'screen:0:0' })) as { id: number }
      const pasta = (t.repo.conexao.prepare('SELECT pasta FROM chamada WHERE id = ?').get(s.id) as { pasta: string }).pasta
      await t.chamar('gravador:pedaco', t.daBarra, 'video', new Uint8Array(10))
      await t.chamar('gravador:cancelar', t.daBarra)
      expect(t.repo.conexao.prepare('SELECT COUNT(*) n FROM chamada').get()).toEqual({ n: 0 })
      expect(existsSync(pasta)).toBe(false)
    } finally {
      t.limpar()
    }
  })

  it('a barra fecha sozinha: a gravação fecha pelo relógio e segue para a transcrição', async () => {
    const t = montar()
    try {
      const s = (await t.chamar('gravador:iniciar', {}, { fonteId: 'screen:0:0' })) as { id: number }
      await t.chamar('gravador:pedaco', t.daBarra, 'sistema', new Uint8Array(3000))
      t.fecharBarra()
      await new Promise((r) => setTimeout(r, 20))
      await t.g.esperar()
      expect(t.linha(s.id).gravacao?.estado).toBe('pronta')
    } finally {
      t.limpar()
    }
  })

  it('sem ninguém a falar: fica pronta com aviso e sem análise', async () => {
    const t = montar({ segmentos: async () => [] })
    try {
      const s = (await t.chamar('gravador:iniciar', {}, { fonteId: 'screen:0:0' })) as { id: number }
      await t.chamar('gravador:pedaco', t.daBarra, 'mic', new Uint8Array(3000))
      await t.chamar('gravador:parar', t.daBarra, 30)
      await t.g.esperar()
      const c = t.linha(s.id)
      expect(c.gravacao?.estado).toBe('pronta')
      expect(c.gravacao?.erro).toMatch(/Não se ouviu ninguém/)
      expect(t.analisadas).toEqual([])
    } finally {
      t.limpar()
    }
  })

  it('o Whisper falha: fica em erro com a mensagem; a remontagem falhada não estraga nada', async () => {
    const t = montar({
      segmentos: async () => {
        throw new Error('Python não encontrado')
      },
      remontar: async () => {
        throw new Error('ffmpeg sem codec')
      },
    })
    try {
      const s = (await t.chamar('gravador:iniciar', {}, { fonteId: 'screen:0:0' })) as { id: number }
      await t.chamar('gravador:pedaco', t.daBarra, 'video', new Uint8Array(10))
      await t.chamar('gravador:pedaco', t.daBarra, 'mic', new Uint8Array(3000))
      await t.chamar('gravador:parar', t.daBarra, 30)
      await t.g.esperar()
      const c = t.linha(s.id)
      expect(c.gravacao?.estado).toBe('erro')
      expect(c.gravacao?.erro).toBe('Python não encontrado')
      expect(c.gravacao?.temVideo).toBe(true)
    } finally {
      t.limpar()
    }
  })

  it('retoma gravações que ficaram a meio quando a app fechou', async () => {
    const t = montar()
    try {
      const s = (await t.chamar('gravador:iniciar', {}, { fonteId: 'screen:0:0' })) as { id: number }
      await t.chamar('gravador:pedaco', t.daBarra, 'sistema', new Uint8Array(3000))
      // simula a app a reabrir: outra instância do serviço sobre a mesma base de dados
      const outro = registarGravador({
        ipcMain: { handle: () => undefined } as never,
        db: t.repo.conexao,
        pasta: t.pasta,
        fontes: async () => [],
        abrirBarra: () => {
          throw new Error('não deve abrir')
        },
        atalhos: { ligar: () => undefined, desligar: () => undefined },
        segmentos: async () => [{ de: 0, ate: 1, texto: 'Olá.' }],
        remontar: async () => undefined,
        analisar: async (id) => deLinha(t.repo.conexao.prepare('SELECT * FROM chamada WHERE id = ?').get(id) as never),
        validarContacto,
        abrirPasta: () => undefined,
        emitir: () => undefined,
      })
      outro.retomar()
      await outro.esperar()
      expect(t.linha(s.id).gravacao?.estado).toBe('pronta')
    } finally {
      t.limpar()
    }
  })

  it('o vídeo só se serve para chamadas gravadas', async () => {
    const t = montar()
    try {
      await expect(t.g.video('abc', null)).rejects.toThrow('Chamada inválida')
      expect((await t.g.video(999, null)).status).toBe(404)
      const s = (await t.chamar('gravador:iniciar', {}, { fonteId: 'screen:0:0' })) as { id: number }
      await t.chamar('gravador:pedaco', t.daBarra, 'video', new Uint8Array([9, 9, 9]))
      const r = await t.g.video(s.id, 'bytes=0-1')
      expect(r.status).toBe(206)
      expect([...new Uint8Array(await r.arrayBuffer())]).toEqual([9, 9])
    } finally {
      t.limpar()
    }
  })
})
