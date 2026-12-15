import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONFIG_PADRAO } from '../src/shared/whatsapp'
import { decidirEntrada, TOMADA_MS } from '../src/main/whatsapp/filtro'
import { MAX_PROPRIAS } from '../src/main/whatsapp/entrada'
import { criarPonteWhatsapp } from '../src/main/cerebro/whatsapp'
import type { ContactoWa, EntradaCrm } from '../src/main/whatsapp/tipos'
import { EU, LEAD, leadCrm, MANHA, montar, msg, NOITE } from './whatsapp-ajuda'

afterEach(() => {
  vi.useRealTimers()
})

describe('WhatsApp: filtro do CRM', () => {
  const cfg = { ...CONFIG_PADRAO, respostas: true }
  const decidir = (m: Parameters<typeof decidirEntrada>[0]['msg'], crm: EntradaCrm | null = null, contacto?: ContactoWa, config = cfg) => decidirEntrada({ msg: m, crm, contacto, config, agora: MANHA })
  const cliente = (status: string): EntradaCrm => ({ kind: 'cliente', id: 'c-1', nome: 'X', empresa: null, status, notas: null })
  const base: ContactoWa = { nome: '', empresa: '', touches: [], lastOutAt: 0, lastInAt: 0 }

  it('ignora grupos, estados, opt-outs e conversas pausadas', () => {
    expect(decidir({ isGroup: true, type: 'chat', body: 'olá' }, leadCrm()).action).toBe('ignore')
    expect(decidir({ isStatus: true, type: 'chat', body: 'olá' }, leadCrm()).action).toBe('ignore')
    expect(decidir({ type: 'chat', body: 'olá' }, leadCrm(), { ...base, optOut: true }).action).toBe('ignore')
    expect(decidir({ type: 'chat', body: 'olá' }, leadCrm(), { ...base, pausedUntil: MANHA + 1 }).reason).toBe('o Gui está nesta conversa')
  })

  it('só responde a estados permitidos do CRM e nunca a contactos gravados fora dele', () => {
    expect(decidir({ type: 'chat', body: 'olá' }, cliente('cliente')).action).toBe('ignore')
    expect(decidir({ type: 'chat', body: 'olá' }, cliente('qualificado')).action).toBe('reply')
    expect(decidir({ type: 'chat', body: 'olá' }, leadCrm('perdido')).action).toBe('ignore')
    expect(decidir({ type: 'chat', body: 'olá' }, leadCrm('reuniao')).action).toBe('reply')
    expect(decidir({ type: 'chat', body: 'olá', isMyContact: true }).reason).toBe('contacto gravado fora do CRM')
    expect(decidir({ type: 'chat', body: 'olá' }).action).toBe('create')
  })

  it('opt-out conta mesmo com as respostas desligadas; o resto não', () => {
    const off = { ...CONFIG_PADRAO, respostas: false }
    expect(decidir({ type: 'chat', body: 'Por favor não me contactem mais' }, leadCrm(), undefined, off).action).toBe('optout')
    expect(decidir({ type: 'chat', body: 'olá' }, leadCrm(), undefined, off).action).toBe('ignore')
  })

  it('autocolantes ignoram-se; voz/fotos passam ao Gui só se for do CRM', () => {
    expect(decidir({ type: 'sticker', body: '' }, leadCrm()).action).toBe('ignore')
    expect(decidir({ type: 'ptt', body: '' }, leadCrm()).action).toBe('handoff')
    expect(decidir({ type: 'image', body: '' }).action).toBe('ignore')
  })
})

describe('WhatsApp: mensagens recebidas', () => {
  it('junta mensagens seguidas: responde só uma vez, 45 s depois da última', async () => {
    vi.useFakeTimers()
    const m = montar({ config: { respostas: true, ensaio: false }, porTelefone: () => leadCrm() })
    await m.w.aoMensagem(msg({ body: 'Olá' }))
    await vi.advanceTimersByTimeAsync(10_000)
    await m.w.aoMensagem(msg({ body: 'Tenho uma dúvida' }))
    await vi.advanceTimersByTimeAsync(44_000)
    expect(m.prompts).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(2_000)
    expect(m.prompts).toHaveLength(1)
    expect(m.prompts[0]).toContain('Olá\nTenho uma dúvida')
    expect(m.enviados).toHaveLength(1)
    expect(m.enviados[0]?.phone).toBe(LEAD)
    expect(m.crmChamadas).toContain('avancar l-1 qualificado')
    await m.w.fechar()
  })

  it('em Ensaio escreve e regista, mas não envia nem mexe no CRM', async () => {
    const m = montar({ config: { respostas: true, ensaio: true } })
    await m.w.processar(LEAD, [msg()])
    expect(m.prompts).toHaveLength(1)
    expect(m.enviados).toHaveLength(0)
    expect(m.crmChamadas).toHaveLength(0)
    expect(m.w.snapshot().log.some((e) => e.dir === 'ensaio' && e.text.includes('15 minutos'))).toBe(true)
  })

  it('o Gui escreve à mão: o bot fica 48 h calado nessa conversa', async () => {
    const m = montar({ config: { respostas: true, ensaio: false }, porTelefone: () => leadCrm() })
    await m.w.aoMensagem(msg({ fromMe: true, body: 'Já falo consigo' }))
    expect(m.w.snapshot().paused[0]).toMatchObject({ phone: LEAD, until: MANHA + TOMADA_MS })
    await m.w.processar(LEAD, [msg()])
    expect(m.prompts).toHaveLength(0)
    expect(m.enviados).toHaveLength(0)
  })

  it('uma mensagem enviada pelo bot não pausa a conversa', async () => {
    const m = montar({ config: { respostas: true } })
    await m.w.aoMensagem(msg({ fromMe: true, byBot: true }))
    expect(m.w.snapshot().paused).toHaveLength(0)
  })

  it('opt-out: marca para sempre, põe perdido no CRM e despede-se uma vez', async () => {
    const m = montar({ config: { respostas: true, ensaio: false }, porTelefone: () => leadCrm() })
    await m.w.processar(LEAD, [msg({ body: 'Remova-me da lista' })])
    expect(m.prompts).toHaveLength(0)
    expect(m.crmChamadas).toContain('avancar l-1 perdido')
    expect(m.enviados.map((e) => e.texto)).toEqual(['Combinado, não volto a escrever. Obrigado e boas vendas!'])
    expect(m.w.snapshot().optOuts).toBe(1)
    await m.w.processar(LEAD, [msg({ body: 'Olá outra vez' })])
    expect(m.prompts).toHaveLength(0)
  })

  it('fora de horas fica à espera e responde quando o horário começa', async () => {
    const m = montar({ config: { respostas: true, ensaio: false }, porTelefone: () => leadCrm(), agora: NOITE })
    await m.w.processar(LEAD, [msg({ at: NOITE })])
    expect(m.prompts).toHaveLength(0)
    expect(m.w.snapshot().log[0]?.reason).toBe('fora de horas: responde às 9h')
    m.w.tick()
    expect(m.prompts).toHaveLength(0)
    m.relogio.t = MANHA + 24 * 3600_000
    m.w.tick()
    await vi.waitFor(() => expect(m.enviados).toHaveLength(1))
  })

  it('um erro do CRM não responde: fica no registo', async () => {
    const m = montar({ config: { respostas: true }, crm: { porTelefone: async () => Promise.reject(new Error('sem rede')) } })
    await m.w.processar(LEAD, [msg()])
    expect(m.prompts).toHaveLength(0)
    expect(m.w.snapshot().log[0]?.reason).toBe('CRM indisponível: sem rede')
  })

  it('a IA fora das regras duas vezes: não envia e passa ao Gui', async () => {
    const mau = { resposta: 'O nosso plano Pro custa 250 €', intencao: 'preco', passarAoGui: false, motivo: '' }
    const m = montar({ config: { respostas: true, ensaio: false }, porTelefone: () => leadCrm(), respostas: [mau, mau] })
    await m.w.processar(LEAD, [msg()])
    expect(m.prompts).toHaveLength(2)
    expect(m.prompts[1]).toContain('foi rejeitada')
    expect(m.enviados).toHaveLength(0)
    expect(m.w.snapshot().handoffs).toHaveLength(1)
  })
})

describe('WhatsApp: conversa "Mensagem para mim" (Cérebro)', () => {
  it('guarda só o que o Gui escreve para si, sem ciclo nas respostas do bot, e no máximo 50', async () => {
    const m = montar()
    await m.w.aoMensagem(msg({ phone: EU, fromMe: true, body: 'resumo do dia?', at: MANHA + 1, id: 'a' }))
    await m.w.aoMensagem(msg({ phone: EU, fromMe: true, byBot: true, body: 'Cérebro: aqui vai', at: MANHA + 2 }))
    let r = m.w.mensagensProprias(0)
    expect(r.ligado).toBe(true)
    expect(r.mensagens.map((x) => x.text)).toEqual(['resumo do dia?'])
    expect(m.w.mensagensProprias(MANHA + 1).mensagens).toHaveLength(0)
    expect(m.w.snapshot().paused).toHaveLength(0)
    for (let i = 0; i < MAX_PROPRIAS + 10; i++) await m.w.aoMensagem(msg({ phone: EU, fromMe: true, body: `n${i}`, at: MANHA + 10 + i }))
    r = m.w.mensagensProprias(0)
    expect(r.mensagens).toHaveLength(MAX_PROPRIAS)
    expect(r.mensagens.at(-1)?.text).toBe(`n${MAX_PROPRIAS + 9}`)
  })

  it('a ponte do Cérebro lê e responde pelo módulo da Ecosystem', async () => {
    const m = montar()
    await m.w.aoMensagem(msg({ phone: EU, fromMe: true, body: 'olá cérebro', at: MANHA + 5 }))
    const ponte = criarPonteWhatsapp(m.w)
    const l = await ponte.ler(0)
    expect(l.mensagens.map((x) => x.texto)).toEqual(['olá cérebro'])
    await ponte.enviar('Cérebro: olá')
    expect(m.enviados).toEqual([{ phone: EU, texto: 'Cérebro: olá' }])
  })

  it('desligado: a ponte diz porquê e o envio falha com uma mensagem clara', async () => {
    const m = montar({ ligado: false })
    const ponte = criarPonteWhatsapp(m.w)
    const l = await ponte.ler(0)
    expect(l.ligado).toBe(false)
    expect(l.erro).toMatch(/não está ligado/)
    await expect(ponte.enviar('x')).rejects.toThrow(/não está ligado/)
  })
})
