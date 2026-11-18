import type { CamposCriativo, CriativoEntrada } from '../../shared/tipos'
import banco from './banco-estaticos.json'

/** Fotos da semente (caminhos relativos a imgs/). */
export const FOTO = { vet1: 'codex/vet-1.png', vet2: 'codex/vet-2.png', vet3: 'codex/vet-3.png', vet4: 'codex/vet-2.png' }

export interface SementeCriativo extends Omit<CriativoEntrada, 'espacoId'> {
  espaco: string
}
const LR = 'Espaço Exemplo'
const CTA = 'Preenche o formulário'

interface Estaticos {
  A: { t: string }
  B: { a: string; b1: string; b2: string; c: string }
  C: { h: string; s1: string; s2: string; s3: string; cta: string }
  D: { t: string; itens: string[]; btn: string }
}
interface NichoBanco {
  nome: string
  sigla: string
  solucao?: string
  estaticos: Estaticos
}

const semBold = (t: string): string => t.replace(/\*\*/g, '')
const bold = (t: string, f: (x: string) => string): string => t.replace(/\*\*(.+?)\*\*/g, (_m, x: string) => f(x))

/** Os 4 estaticos (A pergunta-seca, B muro, C cena, D checklist-solucao) de um nicho. */
export function quatroEstaticos(p: string, nicho: string, nome: string, e: Estaticos, solucao: string): SementeCriativo[] {
  const base = { espaco: LR, nicho, formato: 'feed' as const, estado: 'draft' as const, notas: '' }
  const linhas = e.A.t.split('\n').map((l) => l.trim()).filter(Boolean)
  const ultima = linhas[linhas.length - 1] ?? ''
  const frase = ultima.startsWith('**') ? semBold(ultima) : ''
  const meio = linhas.slice(1, frase ? -1 : undefined).map(semBold)
  return [
    { ...base, codigo: `${p}_EST_A1`, modelo: 'pergunta-seca', campos: { nicho: nome, pergunta: semBold(linhas[0] ?? '').replace(/(mais de )([\d.]+ mil)/, '$1==$2=='), apoio: meio, frase, cta: CTA, acento: 'verde' } },
    { ...base, codigo: `${p}_EST_B1`, modelo: 'muro', campos: { a: e.B.a, b: [e.B.b1, e.B.b2], c: e.B.c, cor: 'verde' } },
    {
      ...base,
      codigo: `${p}_EST_C1`,
      modelo: 'cena',
      campos: { h: e.C.h, s1: bold(e.C.s1, (x) => `==${x}==`), s2: bold(e.C.s2, (x) => `[[${x}]]`), s3: semBold(e.C.s3), cta: e.C.cta },
    },
    {
      ...base,
      codigo: `${p}_EST_D1`,
      modelo: 'checklist-solucao',
      campos: { t: bold(e.D.t, (x) => `{{${x}}}`), itens: e.D.itens, solucao, btn: e.D.btn, logo: 'Espaço Exemplo', acento: 'vermelho' },
    },
  ]
}

const VET: Estaticos = {
  A: { t: 'Tens um negócio local a faturar mais de 200 mil por ano?\n\nEntão tens centenas de clientes com o pedido em atraso.\n**Isto é para ti.**' },
  B: { a: 'Dono de negócio local', b1: 'Quantas marcações ficaram por fazer este mês?', b2: 'Cada uma é um serviço que foi para outro lado. Nós pomos os clientes a marcar outra vez.', c: 'Quero resolver isto' },
  C: {
    h: 'Negócio local +200 mil por ano',
    s1: 'A renovação da Rita acabou em março. **O SMS foi. Ninguém marcou.**',
    s2: '**A cliente foi** ao negócio ao lado.',
    s3: 'O nosso sistema fala com cada cliente por mensagem e marca o serviço. Isto é para ti.',
    cta: CTA,
  },
  D: { t: 'Tens um negócio a faturar mais de 200 mil e **a agenda com buracos?**', itens: ['pedidos e renovações em atraso', 'clientes que não voltam há mais de 1\u00a0ano', 'a receção a ligar um a um'], btn: 'Isto é para mim' },
}

// Texto de exemplo generico para um negocio local ficticio.
const RASCUNHO = 'rascunho — texto de exemplo'
const VET_DONO: Record<string, CamposCriativo> = {
  VET_EST_A1: {
    nicho: 'Negócio local',
    pergunta: 'Se és dono de um negócio local que fatura ==mais de 200.000€== por ano, tens este problema?',
    apoio: ['Clientes com [[pedidos, renovações e marcações de rotina]] {{EM ATRASO}}, e clientes que já não voltam ao negócio há meses.', 'Nós implementamos um sistema que contacta os clientes **por mensagem, na altura certa**, e facilita a marcação de serviços **diretamente na tua agenda**.'],
    frase: 'ENTÃO PÁRA AQUI, ISTO É PARA TI.',
    sem: 'Sem a tua equipa ter de andar atrás de cada cliente.',
    cta: 'PREENCHER FORMULÁRIO',
    acento: 'verde',
  },
  VET_EST_B1: {
    a: 'Negócio local',
    b: ['Se és dono de um negócio local que fatura ==mais de 200.000€== por ano, tens este problema?', 'Nós implementamos um sistema que contacta os clientes **por mensagem, na altura certa.**'],
    fecho: 'ENTÃO PÁRA AQUI, ISTO É PARA TI.',
    c: 'PREENCHER FORMULÁRIO',
    cor: 'vermelho',
  },
  VET_EST_C1: {
    h: 'Negócio local',
    s1: 'Então provavelmente tens clientes com ==pedidos, renovações e marcações de rotina em atraso==, e clientes que já não voltam ao negócio há meses.',
    s2: '[[Muitos desses clientes]] não voltam a marcar.',
    s3: '**Facilita a marcação de serviços diretamente na tua agenda**, sem a tua equipa ter de andar atrás de cada cliente.',
    cta: 'PREENCHER FORMULÁRIO',
  },
  VET_EST_D1: {
    t: 'Tens um negócio local a faturar ==mais de 200.000€== por ano? {{Então provavelmente tens:}}',
    itens: ['Pedidos em atraso', 'Renovações em atraso', 'Marcações de rotina em atraso', 'Clientes que já não voltam ao negócio há meses'],
    solucao: 'Nós implementamos um sistema que contacta os clientes **por mensagem, na altura certa**',
    btn: 'PREENCHER FORMULÁRIO',
    logo: 'Espaço Exemplo',
    acento: 'vermelho',
  },
}

const novoVet = (letra: string, modelo: string, formato: 'feed' | 'story', campos: CamposCriativo, notas = ''): SementeCriativo => ({
  espaco: LR, nicho: 'vet', codigo: `VET_EST_${letra}`, modelo, formato, campos, estado: 'draft', notas,
})

import { sementeVencedores } from './semente-vencedores'
export function criativosSemente(): SementeCriativo[] {
  return [...criativosBase(), ...sementeVencedores()]
}
function criativosBase(): SementeCriativo[] {
  const out: SementeCriativo[] = quatroEstaticos('VET', 'vet', 'Negócio local', VET, 'O nosso sistema fala com cada cliente por mensagem e marca o serviço.').map((s) => {
    const v = VET_DONO[s.codigo]
    return v ? { ...s, campos: v, notas: RASCUNHO } : s
  })
  out.push(
    novoVet('E1', 'vencedor-cor', 'feed', {
      pre: 'Tens uma',
      nicho: 'Negócio local',
      pergunta: 'a faturar ==mais de 200.000€== por ano?',
      dor: 'Então provavelmente tens clientes com [[pedidos, renovações e marcações de rotina]] {{EM ATRASO}}, e ==clientes que já não voltam ao negócio há meses==.',
      rotulo: 'O problema?',
      prova: 'Muitos desses clientes não voltam a marcar, e a tua receção não tem tempo para contactar cada um.',
      desde: 'Nós implementamos um sistema que contacta os clientes **por mensagem, na altura certa**, e facilita a marcação de serviços **diretamente na tua agenda**.',
      sem: 'Sem a tua equipa ter de andar atrás de cada cliente.',
      lead: 'Se queres perceber se conseguimos implementar isto no teu negócio, preenche o formulário e entramos em contacto contigo.',
      cta: 'PREENCHER FORMULÁRIO',
      fundo: 'teal',
    }),
    novoVet('F1', 'story-pergunta', 'story', {
      foto: FOTO.vet1, foto_pos: 'centro', autor: 'Espaço Pessoal', titulo: 'Faz-me uma pergunta', pergunta: 'Como faço os clientes voltarem sem a receção passar o dia ao telefone?',
      respostas: ['Não lhes ligas. Mandas-lhes mensagem.', 'Por mensagem, quando a renovação vence. O cliente responde e fica marcado na agenda.', 'Para negócios a faturar mais de 200.000€ por ano.'], link: 'Preencher formulário', acento: 'vermelho',
    }),
    novoVet('G1', 'post-tweet', 'feed', {
      avatar: '', nome: 'Espaço Exemplo', handle: 'EspacoExemplo',
      texto: 'Tens um negócio local a faturar mais de 200.000€ por\u00a0ano?\nEntão provavelmente tens clientes que já não voltam ao negócio há meses.\nUm sistema que contacta os clientes por mensagem, na altura certa, e facilita a marcação de serviços diretamente na tua agenda.\nSe queres perceber se conseguimos implementar isto no teu negócio, preenche o formulário e entramos em contacto contigo.',
      data: '10:32', acento: 'verde',
    }, RASCUNHO),
    novoVet('H1', 'chat', 'story', {
      contacto: 'Ricardo', estado: 'online', hora: '20:58',
      msgs: [
        'Lembras-te de te queixares dos clientes que não voltam a marcar?',
        '> Todos os dias. Porquê?',
        'Vi uma coisa que manda mensagem a cada cliente quando a renovação ou a revisão vence.',
        'O cliente responde e fica logo marcado na agenda. A receção não liga a ninguém.',
        '> Era mesmo isso que me faltava. Manda o link',
        'Não é preciso. Basta clicares aqui e preencheres este formulário, que eles entram em contacto contigo.',
      ],
      foto: FOTO.vet2, foto_pos: 'centro', lTitulo: '', lSub: '', dominio: 'exemplo.pt', lCta: '', acento: 'verde',
    }),
    novoVet('H2', 'chat', 'feed', {
      contacto: 'Ana', estado: 'online', hora: '09:12',
      msgs: ['> Olá, Ana. A tua renovação acaba este mês. Queres marcar?', 'Quero sim. Tens vaga na sexta?', '> Tenho às 10:30 ou às 16:00.', 'Às 10:30 está ótimo.', '> Marcado. Até sexta, Ana.'],
      foto: '', foto_pos: 'centro', lTitulo: '', lSub: '', lCta: '', acento: 'verde',
    }, 'Demo para o dono: lembrete, resposta, marcação.'),
    novoVet('I1', 'story-legendas', 'story', {
      foto: 'codex/vet-rececao-telefone.png', foto_pos: 'centro', legendas: ['Negócio local a faturar mais de 200.000€ por ano?', 'Então provavelmente tens clientes que já não voltam ao negócio há meses.', 'Um sistema que contacta os clientes por mensagem, na altura certa.'], cta: 'Preencher formulário', fundo: 'branco',
    }, RASCUNHO),
    novoVet('J1', 'post-imagem', 'feed', {
      nome: 'Espaço Exemplo',
      texto: 'Muitos desses clientes não voltam a marcar, e a tua receção não tem tempo para contactar cada um.\nPreenche o formulário e entramos em contacto contigo.',
      inscreve: '', foto: FOTO.vet4, foto_pos: 'centro', titulo: 'Clientes que já não voltam ao negócio {{há meses?}}', pilula: 'Preencher formulário', fundo: 'branco', acento: 'vermelho',
    }, RASCUNHO),
  )
  for (const [nicho, n] of Object.entries(banco as unknown as Record<string, NichoBanco>))
    out.push(...quatroEstaticos(n.sigla.slice(0, 3).toUpperCase(), nicho, n.nome, n.estaticos, n.solucao ?? ''))
  return out
}
