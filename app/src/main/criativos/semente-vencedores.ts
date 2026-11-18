import type { SementeCriativo } from './semente'

/**
 * 6 criativos "vencedores copiados" (referencias/vencedores 16, 20, 09, 12, 11, 18).
 * Copy: texto de exemplo generico (rascunho).
 * Sem testemunhos, sem nomes de clientes, sem numeros de resultado.
 * Fotos: quando existirem codex/vet-*.png (rececao-telefone, dono-telemovel, corredor,
 * dono-rua) trocar aqui; ate la usam-se as fotos de exemplo.
 */
export const FOTO_VEN = {
  v09: 'codex/vet-corredor.png',
  v12: 'codex/vet-dono-rua.png',
  v11: 'codex/vet-rececao-telefone.png',
  v18: 'codex/vet-dono-telemovel.png',
}
const RASC = 'Rascunho — texto de exemplo; o dono aprova. Conversa no telemóvel/cartões = demo do produto (rascunho).'
const base = { espaco: 'Espaço Exemplo', nicho: 'vet', estado: 'draft' as const }
const LOGO = 'Espaço Exemplo'
const CTA = 'Preencher formulário'

export function sementeVencedores(): SementeCriativo[] {
  return [
    {
      ...base, codigo: 'VET_VEN_161', modelo: 'ven-16-telemovel', formato: 'feed',
      notas: `Cópia do vencedor 16 (Marca A, 452 dias). ${RASC}`,
      campos: {
        logo: LOGO, h: 'Pedidos em atraso?', sub: 'Contacta os clientes por {{mensagem, na altura certa}}.', cta: CTA,
        contacto: 'Negócio Exemplo',
        msgs: ['> Olá Ana, a tua renovação está a vencer. Queres marcar?', 'Quero sim. Tens vaga na sexta?', '> Tenho às 10:30. Fica marcado?', 'Fica, obrigada.'],
      },
    },
    {
      ...base, codigo: 'VET_VEN_201', modelo: 'ven-20-pergunta-telemovel', formato: 'story',
      notas: `Cópia do vencedor 20 (Marca A, 452 dias), estrutura E2 do dono. ${RASC}`,
      campos: {
        logo: LOGO, h: 'Tens um negócio local que fatura mais de 200.000€ por ano?', resp: 'ENTÃO PÁRA AQUI, ISTO É PARA TI.', cta: CTA,
        contacto: 'Negócio Exemplo', msgs: ['> Maria, tens renovações em atraso. Queres marcar?', 'Sim, pode ser amanhã?'],
        cartao: 'Serviço marcado', cartao2: 'Maria, amanhã às 10:30',
      },
    },
    {
      ...base, codigo: 'VET_VEN_091', modelo: 'ven-09-chat-foto', formato: 'feed',
      notas: `Cópia do vencedor 09 (Marca B, 152 dias). Sem citação de cliente nem atribuição (cofre de provas vazio). ${RASC}`,
      campos: {
        h: 'Sem ter de andar ==atrás de cada cliente.==', nota: 'Negócios locais a faturar mais de 200.000€ por ano',
        foto: FOTO_VEN.v09, foto_pos: 'centro', estado: 'Lembretes automáticos', b1: 'Posso marcar a renovação da Ana?', b2: 'Pode. Sexta às 10:30?',
        notif: 'Serviço marcado para a Ana', logo: LOGO,
      },
    },
    {
      ...base, codigo: 'VET_VEN_121', modelo: 'ven-12-notificacoes', formato: 'feed',
      notas: `Cópia do vencedor 12 (Marca B, 147 dias). ${RASC}`,
      campos: {
        h: '==Clientes que já não voltam== há meses? Contacta-os por mensagem, na altura certa.', sub: 'Marcação de serviços diretamente na tua agenda.',
        foto: FOTO_VEN.v12, foto_pos: 'centro', chips: ['Lembrete enviado à Ana', 'Serviço marcado na agenda', 'Cliente respondeu à mensagem'], cta: 'PREENCHER FORMULÁRIO', logo: LOGO,
      },
    },
    {
      ...base, codigo: 'VET_VEN_111', modelo: 'ven-11-igual', formato: 'feed',
      notas: `Cópia do vencedor 11 (Marca B, 98 dias). ${RASC}`,
      campos: {
        h1: 'Pedidos em atraso = clientes que já não voltam.', h2: 'Isto é para ti.', foto: FOTO_VEN.v11, foto_pos: 'centro', estado: 'Lembretes automáticos',
        bolha: 'Olá Ana, a tua renovação vence em breve. Queres marcar já?', notif1: 'Serviço marcado', notif2: 'A Ana confirmou para sexta às 10:30', cta: 'PREENCHER FORMULÁRIO', logo: LOGO,
      },
    },
    {
      ...base, codigo: 'VET_VEN_181', modelo: 'ven-18-caps-telemovel', formato: 'story',
      notas: `Cópia do vencedor 18 (Marca A, 88 dias). Sem selos de lojas de apps nem pontuação inventada. ${RASC}`,
      campos: {
        foto: FOTO_VEN.v18, foto_pos: 'centro', h: 'Tens clientes que {{já não voltam}} ao negócio há meses?',
        sub: 'Pedidos, renovações e marcações de rotina em atraso. Nós contactamos os clientes por mensagem.', cta: CTA, logo: LOGO,
        contacto: 'Negócio Exemplo', msgs: ['> Olá Rui, a tua revisão está por marcar. Queres marcar?', 'Quero. Tens vaga hoje?', '> Tenho às 17:00.'],
      },
    },
  ]
}
