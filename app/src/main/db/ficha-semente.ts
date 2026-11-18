import type { CampoFicha } from '../../shared/ficha'

/** Texto de partida da Ficha do negocio, por espaco (nome do espaco -> campos). So entra quando a ficha esta vazia; nunca sobrepoe o que o dono escreveu. Conteudo de exemplo, para substituir pelos teus dados. */
export const FICHA_SEMENTE: Record<string, Partial<Record<CampoFicha, string>>> = {
  'Espaço Exemplo': {
    oferta: 'Descreve aqui o que vendes, em duas frases. Exemplo: serviço X para o público Y.',
    publico: 'Descreve aqui quem compra. Exemplo: donos de pequenos negócios locais que pagam anúncios.',
    diferenca: 'Descreve aqui o que te distingue dos concorrentes.',
    proibido: [
      'Não prometer resultados que não possas provar.',
      'Não dizer "ROI garantido".',
      'Não usar números ou casos de clientes sem autorização escrita.',
    ].join('\n'),
    provas: 'Só provas aprovadas. Escreve aqui o que podes mostrar nos anúncios (números, casos, certificações).',
    tom: 'tu',
  },
  'Espaço Terceiro': {
    publico: 'Exemplo de segundo público: equipas pequenas com um projecto que precisa de uma ferramenta à medida.',
    diferenca: 'Exemplo: levar a ideia do protótipo ao produto que funciona.',
    proibido: [
      'Não prometer aprovação, nota ou resultado garantido.',
    ].join('\n'),
    provas: 'Ainda sem provas aprovadas. Casos de clientes precisam de autorização escrita antes de aparecer em qualquer anúncio.',
    tom: 'tu',
  },
  'Espaço Segundo': {
    oferta: 'Exemplo de serviço para profissionais independentes: presença online e geração de contactos.',
    publico: 'Profissionais independentes numa zona local.',
    resultado: 'Mais contactos qualificados através de um formulário.',
    provas: 'Exemplo: um caso de cliente com números verificados (precisa de autorização antes de usar).',
    tom: 'tu, directo, frases curtas',
    links: 'exemplo.pt',
    visual: 'Preto e branco, sem cor de acento.',
    destino: 'Formulário Meta (instantâneo), depois contacto',
    objetivo: 'Leads qualificados via formulário Meta',
    diferenca: 'Feito à medida, com a cara do profissional.',
  },
  'Espaço Pessoal': {
    oferta: 'Exemplo de marca pessoal: consultoria em nome próprio.',
    objetivo: 'Captar clientes para a consultoria e ganhar autoridade e seguidores',
    tom: 'tu',
  },
}
