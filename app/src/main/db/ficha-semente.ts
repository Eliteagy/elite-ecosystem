import type { CampoFicha } from '../../shared/ficha'

/** Texto de partida da Ficha do negocio, por espaco (nome do espaco -> campos). So entra quando a ficha esta vazia; nunca sobrepoe o que o dono escreveu. Conteudo de exemplo, para substituir pelos teus dados. */
export const FICHA_SEMENTE: Record<string, Partial<Record<CampoFicha, string>>> = {
  'Elite Agency': {
    oferta: [
      'Sistema completo de marca pessoal e angariação para consultores imobiliários: posicionamento, conteúdo (guião, gravação e edição de reels) e angariação (anúncios, triagem por DM e WhatsApp até à avaliação marcada).',
      'Software próprio incluído: Apollo Studio e Apollo CRM.',
    ].join('\n'),
    publico: 'Consultores imobiliários em Portugal que já faturam bem (500 mil € ou mais de comissões por ano) e querem ser o primeiro nome da sua zona.',
    dor: 'Dependem de portais e indicações. Publicam sem estratégia, não têm tempo para gravar nem editar, e os proprietários da zona não sabem o nome deles.',
    resultado: 'Uma marca pessoal que a zona reconhece e um calendário cheio de avaliações marcadas com proprietários que querem vender.',
    diferenca: 'Fazemos tudo, do guião à avaliação marcada, com conteúdo com a cara do consultor (sem caras de IA) e o nosso próprio software. Só trabalhamos imobiliário.',
    objecoes: [
      '"Não tenho tempo para gravar" → o guião, a edição e a publicação ficam connosco; tu só gravas.',
      '"Já tentei redes sociais e não deu" → publicar sem sistema não é o mesmo que posicionamento + conteúdo + angariação.',
    ].join('\n'),
    proibido: [
      'Não prometer número de angariações, vendas ou faturação.',
      'Não dizer "resultados garantidos" nem "ROI garantido".',
      'Não usar nomes, números ou vídeos de clientes sem autorização escrita.',
      'Não usar pessoas nem casas geradas por IA.',
    ].join('\n'),
    provas: 'Só provas aprovadas. Casos de clientes precisam de autorização escrita antes de aparecer em qualquer anúncio.',
    tom: 'tu, directo, PT-PT, frases curtas, confiante sem exagero',
    destino: 'Questionário de diagnóstico, depois Calendly, depois WhatsApp',
    objetivo: 'Marcar chamadas de diagnóstico com consultores qualificados',
    links: 'eliteagency.digital',
    visual: 'Preto com dourado Elite (#D3A874), logo do golfista, tipografia limpa.',
  },
  Goldrajch: {
    oferta: 'Marca pessoal do Gui: como marcas e pessoas cresceram com as redes sociais e o digital, e lições de marca, vendas e comunicação.',
    publico: 'Quem quer crescer com marketing digital: empreendedores, criadores e profissionais que querem uma marca forte. Sem nicho fechado.',
    objetivo: 'Alcance a quem ainda não segue e crescer a conta',
    proibido: [
      'Não inventar números sobre marcas: tudo o que é facto tem de ser verificado.',
      'Não expor a agência nem clientes.',
    ].join('\n'),
    tom: 'tu, a falar para a câmara, leve e natural, PT-PT',
    links: 'instagram.com/goldrajch_',
  },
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
