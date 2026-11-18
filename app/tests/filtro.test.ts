import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { carregarFiltro, compilar } from '../src/main/filtro'

// Porta literal de cerebro/conhecimento/verificar-filtro.cjs: 10 positivos + 7 vencedores.
// Os testes que dependem do filtro (cerebro/ do dono) so correm se essa pasta existir (ADS_ROOT); o repositorio nao a traz.
const TEM = existsSync(join(join(__dirname, '..', '..', 'cerebro'), 'conhecimento', 'proibidas-pt.json'))
const filtro = TEM ? carregarFiltro(join(__dirname, '..', '..', 'cerebro')) : (null as never)
const rotulos = (txt: string, marca?: string): string[] => {
  const r = filtro.verificar(txt, marca)
  return [...r.bloqueios.map((b) => `bloqueia:${b.categoria}:${b.id}`), ...r.avisos.map((b) => `aviso:${b.categoria}:${b.id}`)]
}

const POS: Array<[string, string, string[], string?]> = [
  ['claude-15-11', 'A sua piscina no Algarve: sol todo o ano, sem preocupações.', ['aviso:tom:tom-seu-sua']],
  ['codex-15-11', 'Transforme o seu jardim num paraíso com uma piscina à medida.', ['bloqueia:tom:tom-imperativo-formal']],
  ['claude-15-11b', 'Imagina mergulhar na tua piscina no Algarve, já no próximo verão.', ['aviso:vicio-ia:ia-mergulhar', 'aviso:vicio-ia:ia-imagina']],
  ['voce+gerundio', 'Você está perdendo clientes todos os dias.', ['bloqueia:pt-br:ptbr-voce', 'bloqueia:pt-br:ptbr-gerundio']],
  ['vocab', 'Cadastre a sua equipe no aplicativo.', ['bloqueia:pt-br:ptbr-vocabulario']],
  ['ia', 'Desbloqueia todo o teu potencial no mundo de hoje com soluções inovadoras.', ['bloqueia:vicio-ia:ia-potencial', 'bloqueia:vicio-ia:ia-mundo-de-hoje', 'bloqueia:vicio-ia:ia-revolucao']],
  ['promessa', 'Resultados garantidos em 30 dias.', ['bloqueia:promessa:promessa-garantida']],
  ['grafia', 'Um plano econômico para o teu negócio.', ['bloqueia:pt-br:ptbr-grafia']],
  ['marca-lr', 'Os nossos clientes já não perdem leads ao sábado.', ['bloqueia:marca:marca-espaco-exemplo'], 'espaco-exemplo'],
  ['marca-academica', 'Fazemos a tua tese em 3 semanas.', ['bloqueia:marca:marca-academica'], 'academica'],
]
const WIN: Array<[string, string, string?]> = [
  ['W1-formal', 'Para quê pagar por IA poderosa que não sabe nada do seu negócio? Se tem uma empresa com mais de 20 pessoas, paga licenças de ChatGPT (e afins) mas não vê os resultados. Precisa de criar um cérebro da empresa que a IA possa usar? Marque uma reunião connosco e explicamos como funciona.', 'so-tom'],
  ['W2-piscinas', 'CONSTRUTOR DE PISCINAS. Cada pedido de orçamento demora à tua equipa dias a responder? Perdes 12% de potenciais clientes todos os dias por demorares mais de 24h a enviar o orçamento. Um cliente nosso faturou +124.775€ em apenas 43 dias depois de automatizar este processo. Desde o contacto do cliente ao orçamento enviado, 10 minutos, tudo automático sem tocares em nada. PREENCHE o FORMULÁRIO para saberes mais.'],
  ['W3-ginasio', 'Tens um Ginásio a faturar mais de 100.000€ por ano? Então tens contactos parados e clientes que ficam por fechar. Pegamos nos contactos que já tens e transformamo-los em novas inscrições. Clica em baixo e vê quanto estás a deixar em cima da mesa. Descobre como.'],
  ['W4-piscinas', 'CONSTRUTOR DE PISCINAS. Recebes mais de 100 ORÇAMENTOS por mês e não tens website? Clientes prontos a pagar que querem uma piscina não sabem quem tu és e estás a PERDER 10 CLIENTES todos os meses. Um empreiteiro a quem fizemos o WEBSITE e o GERADOR DE ORÇAMENTOS aumentou a faturação em +100.000€ e poupou 30 horas. PREENCHE o FORMULÁRIO para saberes mais.'],
  ['W5-seguros', 'Se tens uma mediadora de seguros e queres vender mais saúde e menos automóvel: poucos clientes qualificados, simulações que ficaram sem resposta. A nossa solução: temos um sistema que põe os pedidos certos a chegar à tua mediadora. Quero resolver.'],
  ['W6-contabilista', 'És contabilista com mais de 10 clientes e lanças faturas à mão? Isto é para ti.'],
  ['W7-restaurante', 'DONO de Restaurante NA ILHA da MADEIRA. Pagas mais de 500€ todos os meses só em reservas? E AINDA TENS QUE DAR DESCONTO PARA ENCHER MESAS? ACABA COM AS COMISSÕES SEM PERDER RESERVAS! MAIS INFO!'],
]

describe.skipIf(!TEM)('filtro PT-PT (porta de verificar-filtro.cjs)', () => {
  it('compila \\b como fronteira Unicode: "você" com acento casa', () => {
    expect(compilar('\\bvocê\\b').test('Você está')).toBe(true)
    expect(compilar('\\bvoce\\b').test('Você está')).toBe(false)
  })
  it.each(POS)('positivo %s apanha o esperado', (_id, txt, esperado, marca) => {
    const got = rotulos(txt, marca)
    for (const e of esperado) expect(got).toContain(e)
  })
  it.each(WIN)('vencedor %s nao e bloqueado indevidamente', (_id, txt, modo) => {
    const bloqueios = rotulos(txt).filter((g) => g.startsWith('bloqueia:'))
    const indevidos = modo === 'so-tom' ? bloqueios.filter((b) => !b.startsWith('bloqueia:tom:')) : bloqueios
    expect(indevidos).toEqual([])
  })
  it('tem 10 positivos e 7 vencedores', () => {
    expect(POS).toHaveLength(10)
    expect(WIN).toHaveLength(7)
  })
})
