import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONFIG_PADRAO, limparConfig } from '../src/shared/whatsapp'
import { MAX_SEGUIMENTOS, planearRonda, rondaDevida, toqueDevido, ultimaHora } from '../src/main/whatsapp/ronda'
import { importarDoAgentFloor, limparEstado, MAX_LOG } from '../src/main/whatsapp/estado'
import { normTelefone, ehTelemovelPt, telefoneBonito } from '../src/main/whatsapp/telefone'
import { verificarMensagem, ehOptOut } from '../src/main/whatsapp/regras'
import type { ContactoWa, DadosRonda } from '../src/main/whatsapp/tipos'
import { MANHA, montar } from './whatsapp-ajuda'

const DIA = 24 * 3600_000
const vazio: DadosRonda = { clientes: [], leads: [], chamadas: [] }
const contacto = (o: Partial<ContactoWa> = {}): ContactoWa => ({ nome: 'X', empresa: '', touches: [], lastOutAt: 0, lastInAt: 0, ...o })
// Telemóveis falsos (91 000 000 x): os únicos que contam como "lead nova".
const tm = (i: number): string => `35191000000${i}`

describe('WhatsApp: planear a ronda', () => {
  it('seguimentos ao dia 3, 7 e 14 e depois pára', () => {
    const t0 = MANHA
    expect(toqueDevido(contacto({ touches: [t0] }), t0 + 2 * DIA)).toBe(false)
    expect(toqueDevido(contacto({ touches: [t0] }), t0 + 3 * DIA)).toBe(true)
    expect(toqueDevido(contacto({ touches: [t0, t0 + 3 * DIA] }), t0 + 6 * DIA)).toBe(false)
    expect(toqueDevido(contacto({ touches: [t0, t0 + 3 * DIA] }), t0 + 7 * DIA)).toBe(true)
    expect(toqueDevido(contacto({ touches: [t0, t0 + 3 * DIA, t0 + 7 * DIA, t0 + 14 * DIA] }), t0 + 60 * DIA)).toBe(false)
    // respondeu depois da nossa última: a conversa está viva
    expect(toqueDevido(contacto({ touches: [t0], lastInAt: t0 + 1 }), t0 + 5 * DIA)).toBe(false)
  })

  it('follow-up de chamada, retoques e novas com limite, exclusões e telemóveis', () => {
    const t = MANHA
    const crm: DadosRonda = {
      clientes: [
        { id: 'c1', nome: 'Novo Um', empresa: null, telefone: tm(1), status: 'novo', notas: null, updatedMs: t },
        { id: 'c2', nome: 'Novo Dois', empresa: null, telefone: tm(2), status: 'novo', notas: null, updatedMs: t },
        { id: 'c3', nome: 'Fixo', empresa: null, telefone: '+351 200 000 003', status: 'novo', notas: null, updatedMs: t },
      ],
      leads: [{ id: 'l1', nome: 'Lead Chamada', empresa: null, telefone: '+351 900 000 001', estado: 'reuniao' }],
      chamadas: [{ leadId: 'l1', proximoTexto: 'enviar proposta', proximoMs: t - DIA }],
    }
    const contacts = { '351900000002': contacto({ touches: [t - 3 * DIA] }), '351900000004': contacto({ touches: [t - 3 * DIA], lastOutAt: t - DIA }) }
    const jobs = planearRonda({ contacts, crm, candidatos: [{ phone: tm(5), nome: 'Lista', empresa: '', contexto: '', fonte: 'lista' }], excluir: new Set([tm(2)]), config: { ...CONFIG_PADRAO, novas: true, limite: 2 }, t })
    expect(jobs.map((j) => [j.phone, j.kind])).toEqual([
      ['351900000001', 'followup'],
      ['351900000002', 'retoque'],
      [tm(1), 'nova'],
      [tm(5), 'nova'],
    ])
    expect(jobs[0]?.contexto).toBe('enviar proposta')
  })

  it('no máximo 15 seguimentos por ronda', () => {
    const contacts: Record<string, ContactoWa> = {}
    for (let i = 10; i < 40; i++) contacts[`3519000000${i}`] = contacto({ touches: [MANHA - 4 * DIA] })
    expect(planearRonda({ contacts, crm: vazio, config: CONFIG_PADRAO, t: MANHA })).toHaveLength(MAX_SEGUIMENTOS)
  })

  it('ronda devida só depois da hora marcada e não logo a seguir a ligar', () => {
    const cfg = { ...CONFIG_PADRAO, ronda: true, dias: [] }
    const s = ultimaHora(cfg, MANHA + 2 * 3600_000)
    expect(rondaDevida(cfg, { lastRunAt: 0 }, s + 60_000)).toBe(true)
    expect(rondaDevida(cfg, { lastRunAt: s + 1 }, s + 60_000)).toBe(false)
    expect(rondaDevida(cfg, { lastRunAt: 0, enabledAt: s + 120_000 }, s + 180_000)).toBe(false)
    expect(rondaDevida({ ...cfg, ronda: false }, { lastRunAt: 0 }, s + 60_000)).toBe(false)
  })
})

describe('WhatsApp: correr a ronda', () => {
  const ronda = (n: number): DadosRonda => ({ clientes: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, nome: 'Nome', empresa: null, telefone: tm(i), status: 'novo', notas: null, updatedMs: 0 })), leads: [], chamadas: [] })

  it('pára ao fim de 3 erros seguidos', async () => {
    const m = montar({ config: { ensaio: false, novas: true, limite: 6 }, ronda: ronda(6), pedir: async () => Promise.reject(new Error('IA em baixo')) })
    await m.w.correr({ manual: true })
    expect(m.prompts).toHaveLength(3)
    expect(m.enviados).toHaveLength(0)
    expect(m.w.snapshot().log.some((e) => e.reason === 'Ronda parada: 3 erros seguidos')).toBe(true)
    expect(m.w.snapshot().round.lastStatus).toBe('0 enviadas, 3 erros')
  })

  it('envia com intervalos entre o mínimo e o máximo, respeita max e avança o CRM', async () => {
    const msgNova = { mensagem: `Olá, tudo bem? Sou o Gui, da Elite Agency. Vi o vosso trabalho na zona e acho que há espaço para mais presença digital. Tem 15 minutos esta semana?\nSe não fizer sentido, é só dizer e não volto a escrever.` }
    const m = montar({ config: { ensaio: false, novas: true, limite: 5, intervaloMin: 60, intervaloMax: 180 }, ronda: ronda(5), respostas: Array(5).fill(msgNova) })
    await m.w.correr({ manual: true, max: 2 })
    expect(m.enviados).toHaveLength(2)
    expect(m.esperas.filter((x) => x >= 60_000)).toEqual([60_000, 60_000])
    expect(m.crmChamadas).toContain('avancar c0 contactado')
    expect(m.w.snapshot().contactos).toBe(2)
  })

  it('em Ensaio a ronda não envia e não marca toques', async () => {
    const m = montar({ config: { ensaio: true, novas: true, limite: 3 }, ronda: ronda(3), pedir: async () => ({ mensagem: 'Olá, tudo bem? Sou o Gui, da Elite Agency. Tem 15 minutos esta semana?' }) })
    await m.w.correr({ manual: true })
    expect(m.enviados).toHaveLength(0)
    expect(m.crmChamadas).toHaveLength(0)
    expect(m.w.snapshot().today.ensaio).toBe(3)
    expect(m.w.snapshot().contactos).toBe(0)
  })

  it('sem WhatsApp ligado e fora de Ensaio recusa correr', () => {
    const m = montar({ config: { ensaio: false }, ligado: false })
    expect(() => m.w.correrRonda()).toThrow(/Liga o WhatsApp/)
  })
})

describe('WhatsApp: definições', () => {
  it('rejeita valores errados com mensagens que dizem o que fazer', () => {
    expect(limparConfig({ hora: '25:00' })).toEqual({ erro: expect.stringMatching(/HH:MM/) })
    expect(limparConfig({ limite: 41 })).toHaveProperty('erro')
    expect(limparConfig({ intervaloMin: 10 })).toHaveProperty('erro')
    expect(limparConfig({ intervaloMin: 200, intervaloMax: 100 })).toHaveProperty('erro')
    expect(limparConfig({ horaInicio: 20, horaFim: 10 })).toHaveProperty('erro')
    expect(limparConfig({ calendly: 'http://exemplo.pt' })).toHaveProperty('erro')
  })

  it('ignora chaves e tipos desconhecidos e limpa as listas', () => {
    const r = limparConfig({ ensaio: 'false', hacker: true, dias: [1, 1, 9, '2', -1], pesquisas: [{ cidade: 'Almada', categoria: 'imobiliária' }, { cidade: '' }] })
    if (!('config' in r)) throw new Error('devia aceitar')
    expect(r.config.ensaio).toBe(true)
    expect(r.config).not.toHaveProperty('hacker')
    expect(r.config.dias).toEqual([1, 2])
    expect(r.config.pesquisas).toEqual([{ cidade: 'Almada', categoria: 'imobiliária' }])
  })

  it('o serviço recusa definições más e mantém as antigas', () => {
    const m = montar()
    expect(() => m.w.config({ hora: '99:99' })).toThrow(/Hora da ronda inválida/)
    expect(m.w.snapshot().config.hora).toBe('10:00')
    expect(m.w.config({ respostas: true }).config.respostas).toBe(true)
  })
})

describe('WhatsApp: importar o estado do Agent Floor', () => {
  it('importa uma vez, limpa o que está estragado, desliga o cliente e não mexe na origem', () => {
    const pasta = mkdtempSync(join(tmpdir(), 'wa-imp-'))
    const origem = join(pasta, 'origem.json')
    const destino = join(pasta, 'eco', 'state.json')
    const bruto = JSON.stringify({
      config: { ligado: true, ensaio: false, respostas: true },
      contacts: { '351900000001': { nome: 'Lead Teste', touches: [1, 'x'], optOut: true, ref: { kind: 'lead', id: 'l-1' } }, abc: { nome: 'mau' } },
      log: [{ at: 1, dir: 'out', phone: '351900000001', text: 'olá' }, { dir: 'hack', text: 'x' }],
      handoffs: [{ id: 'h1', at: 1, phone: '351900000001', motivo: 'preço' }],
      round: { lastRunAt: 5, lastStatus: 'ok' },
      mapsSeen: ['u1', 3],
    })
    writeFileSync(origem, bruto)
    expect(importarDoAgentFloor(origem, destino)).toBe(true)
    const e = limparEstado(JSON.parse(readFileSync(destino, 'utf8')))
    expect(e.config).toMatchObject({ ligado: false, ensaio: false, respostas: true })
    expect(Object.keys(e.contacts)).toEqual(['351900000001'])
    expect(e.contacts['351900000001']).toMatchObject({ optOut: true, touches: [1, 0], ref: { kind: 'lead', id: 'l-1' } })
    expect(e.log).toHaveLength(1)
    expect(e.handoffs).toHaveLength(1)
    expect(e.mapsSeen).toEqual(['u1'])
    expect(readFileSync(origem, 'utf8')).toBe(bruto)
    // a segunda vez já existe estado da Ecosystem: não volta a importar
    writeFileSync(origem, JSON.stringify({ config: { respostas: false } }))
    expect(importarDoAgentFloor(origem, destino)).toBe(false)
    expect(importarDoAgentFloor(join(pasta, 'nao-existe.json'), join(pasta, 'outro.json'))).toBe(false)
    expect(existsSync(join(pasta, 'outro.json'))).toBe(false)
  })

  it('lixo vira estado vazio seguro, com limites', () => {
    const e = limparEstado({ config: { hora: 'x' }, log: Array(MAX_LOG + 50).fill({ at: 1, dir: 'info', text: 'a' }), contacts: 'não' })
    expect(e.config).toEqual(CONFIG_PADRAO)
    expect(e.log).toHaveLength(MAX_LOG)
    expect(e.contacts).toEqual({})
    expect(limparEstado(null).config.ensaio).toBe(true)
  })
})

describe('WhatsApp: telefones e regras', () => {
  it('normaliza números e só aceita telemóveis PT para leads novas', () => {
    expect(normTelefone('+351 900 000 001')).toBe('351900000001')
    expect(normTelefone('900000001')).toBe('351900000001')
    expect(normTelefone('00351900000001')).toBe('351900000001')
    expect(normTelefone('123')).toBeNull()
    expect(ehTelemovelPt('351900000001')).toBe(false)
    expect(ehTelemovelPt(tm(1))).toBe(true)
    expect(telefoneBonito('351900000001')).toBe('+351 900 000 001')
  })

  it('as regras apanham marketing, preços, marcadores e a primeira mensagem sem apresentação', () => {
    expect(verificarMensagem('Fazemos marketing para si, tudo bem?').ok).toBe(false)
    expect(verificarMensagem('Custa só 100 euros por mês, combinado?').ok).toBe(false)
    expect(verificarMensagem('Olá [nome], tudo bem consigo?').ok).toBe(false)
    expect(verificarMensagem('Olá, tudo bem? Tem 15 minutos?', { frio: true, primeira: true }).ok).toBe(false)
    expect(verificarMensagem('Olá, tudo bem? Sou o Gui, da Elite Agency. Tem 15 minutos?', { frio: true, primeira: true }).ok).toBe(true)
    expect(ehOptOut('não me envie mais mensagens')).toBe(true)
    expect(ehOptOut('não tenho interesse')).toBe(false)
  })
})
