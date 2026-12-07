/** So o que a Fase 0 lista. Nada inventado. */
export const SEMENTE = {
  espacos: [
    { nome: 'Espaço Exemplo', sigla: 'LR' },
    { nome: 'Espaço Terceiro', sigla: 'UD' },
    { nome: 'Espaço Segundo', sigla: 'TEA' },
    // Espaco pessoal de exemplo.
    { nome: 'Espaço Pessoal', sigla: 'JA' },
    // O espaço real da agência (os outros são exemplos). Entra no fim para não mudar os ids antigos; a lista mostra-o primeiro.
    { nome: 'Elite Agency', sigla: 'EA' },
    { nome: 'Goldrajch', sigla: 'GR' },
  ],
  marcas: [
    { espaco: 'Espaço Exemplo', nome: 'Espaço Exemplo', lingua: 'pt-PT', descricao: 'marca de exemplo' },
    { espaco: 'Espaço Terceiro', nome: 'Espaço Terceiro', lingua: 'en', descricao: 'segunda marca de exemplo' },
    // Marca monocromatica, PT-PT (mesmo filtro da LR). Notas e logo: internal/ads/espacos/espaco-segundo/.
    { espaco: 'Espaço Segundo', nome: 'Espaço Segundo', lingua: 'pt-PT', descricao: 'terceira marca de exemplo', cores: '#000000,#FFFFFF' },
    { espaco: 'Espaço Pessoal', nome: 'Espaço Pessoal', lingua: 'pt-PT', descricao: 'marca pessoal de exemplo' },
    { espaco: 'Elite Agency', nome: 'Elite Agency', lingua: 'pt-PT', descricao: 'marcas pessoais e angariação para consultores imobiliários', cores: '#D3A874,#000000,#FFFFFF' },
    { espaco: 'Goldrajch', nome: 'Goldrajch', lingua: 'pt-PT', descricao: 'marca pessoal do Gui (@goldrajch_)' },
  ],
  provas: [
    {
      marca: 'Espaço Exemplo',
      afirmacao: 'Afirmação de exemplo (substitui por uma prova real e verificada)',
      fonte: 'exemplo',
      cliente: null,
      estado: 'verificada',
      nota: null,
    },
    {
      marca: 'Espaço Exemplo',
      afirmacao: 'Segunda afirmação de exemplo',
      fonte: 'exemplo',
      cliente: null,
      estado: 'verificada',
      nota: null,
    },
    {
      marca: 'Espaço Terceiro',
      afirmacao: 'Caso de cliente (exemplo)',
      fonte: 'pendente',
      cliente: 'Cliente exemplo',
      estado: 'pendente',
      nota: 'precisa de autorização escrita do cliente',
    },
  ],
} as const
