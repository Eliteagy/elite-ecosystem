import type { HookEntrada, PassoEstrutura } from '../../shared/conteudo'

/**
 * Semente da biblioteca de hooks. Fontes:
 * - "Mega Biblioteca de Hooks Virais" do vault (3-Recursos/Conteúdo, FRAMEWORKS.hooks), passada a PT-PT.
 * - Variações A/B dos guiões reais da Elite (VOICE_EXAMPLES).
 * - Reel Df8OLByCbCX ("a estrutura perfeita de um anúncio que escala").
 * Nenhum vem marcado como "funcionou": isso só se marca com números reais.
 */
const V = 'Vault · Mega Biblioteca de Hooks'
const E = 'Guiões Elite · teste A/B'
const R = 'Reel Df8OL · anúncio que escala'

export const HOOKS_SEMENTE: HookEntrada[] = [
  // Quebra de padrão
  { texto: 'Para de fazer [ação comum] agora mesmo.', tipo: 'contraste', fonte: V },
  { texto: 'Este é o vídeo mais importante que vais ver hoje sobre [assunto].', tipo: 'curiosidade', fonte: V },
  { texto: 'POV: finalmente descobriste como [resultado] sem [dor].', tipo: 'resultado', fonte: V },
  { texto: 'Não acreditei que isto funcionasse… mas olha os resultados.', tipo: 'prova', fonte: V },
  { texto: 'Isto vai irritar os “gurus”, mas alguém tem de dizer a verdade.', tipo: 'contraste', fonte: V },
  { texto: 'Se tens [objeto/problema], precisas de ver isto já.', tipo: 'dor', fonte: V },
  { texto: 'Não compres [X] antes de veres este vídeo.', tipo: 'curiosidade', fonte: V },
  // Psicológicos / loop
  { texto: 'Fiz [experiência] durante 30 dias e aconteceu isto…', tipo: 'curiosidade', fonte: V },
  { texto: 'O que acontece se fizeres [ação] durante [tempo]? O resultado assustou-me.', tipo: 'pergunta', fonte: V },
  { texto: 'Há uma falha no sistema para [resultado] e quase ninguém a usa.', tipo: 'curiosidade', fonte: V },
  { texto: 'Porque é que devias parar de [hábito que parece certo] imediatamente.', tipo: 'contraste', fonte: V },
  { texto: '3 anos de [assunto difícil] em 60 segundos.', tipo: 'resultado', fonte: V },
  { texto: 'Se sentes [sentimento negativo], este vídeo é para ti.', tipo: 'dor', fonte: V },
  { texto: 'A sala ficou em silêncio quando revelei isto…', tipo: 'curiosidade', fonte: V },
  // Nicho B2B / agência
  { texto: 'Para de vender horas. Começa a vender sistemas como este.', tipo: 'contraste', nicho: 'agência', fonte: V },
  { texto: 'Porque é que as agências tradicionais estão a morrer e o que deves fazer.', tipo: 'contraste', nicho: 'agência', fonte: V },
  { texto: 'O guião exato que usei para fechar um contrato de [valor] em 10 minutos.', tipo: 'prova', nicho: 'agência', fonte: V },
  { texto: 'Se o teu negócio fatura [X] mas trabalhas [Y] horas, tens um problema.', tipo: 'dor', nicho: 'agência', fonte: V },
  { texto: 'A automação que poupou 20 horas por semana a um cliente nosso.', tipo: 'prova', nicho: 'agência', fonte: V },
  // Sonho + dor
  { texto: 'Cheguei a [sonho] quando deixei de [dor].', tipo: 'resultado', fonte: V },
  // Tendências
  { texto: 'Estão a enganar-te com [produto/serviço] e eu provo-te.', tipo: 'contraste', fonte: V },
  { texto: 'Quase desisti de tudo, até descobrir isto.', tipo: 'curiosidade', fonte: V },
  // Elite: guiões reais (consultores imobiliários)
  { texto: 'A tua agência tem 900 seguidores. Quantos são proprietários?', tipo: 'pergunta', nicho: 'imobiliário', perfil: 'Elite Agency', fonte: E },
  { texto: 'Seguidores não pagam comissões.', tipo: 'contraste', nicho: 'imobiliário', perfil: 'Elite Agency', fonte: E },
  { texto: 'Trocar follows não é angariar. Provo-te em 30 segundos.', tipo: 'contraste', nicho: 'imobiliário', perfil: 'Elite Agency', fonte: E },
  // Reel Df8OL: os dois hooks da estrutura
  { texto: 'Foi assim que passei de [antes] para [depois] em menos de um mês, mudando só 3 coisas.', tipo: 'resultado', papel: 'Hook 1', fonte: R },
  { texto: 'Provavelmente fazes estas 3 coisas e nem sabes. Fica até ao fim: a terceira é a mais perigosa.', tipo: 'curiosidade', papel: 'Hook 2', fonte: R },
]

export interface EstruturaSemente {
  nome: string
  resumo: string
  formato: string
  passos: PassoEstrutura[]
  fonte: string
}

export const ESTRUTURAS_SEMENTE: EstruturaSemente[] = [
  {
    nome: 'Estrutura que escala',
    resumo: 'Mecanismo único + 3 ingredientes + CTA duplo',
    formato: 'Anúncio vídeo · 60-90 s',
    fonte: R,
    passos: [
      { titulo: 'Hook 1: resultado + mecanismo', exemplo: '“Passei de X para Y cortando só 3 coisas.”' },
      { titulo: 'Hook 2: curiosidade + ficar até ao fim', exemplo: '“Provavelmente fazes isto e nem sabes. A terceira é a mais perigosa.”' },
      { titulo: 'Corpo: revela 2 de 3', exemplo: 'Explica os dois primeiros, um de cada vez.' },
      { titulo: 'CTA 1 antes do último', exemplo: '“Antes do terceiro: comenta PALAVRA ou toca em Saiba mais e envio-te a lista.”' },
      { titulo: 'Revela o 3.º + mecanismo outra vez', exemplo: 'O mais perigoso, e porque é que o mecanismo resolve.' },
      { titulo: 'CTA duplo + lead magnet', exemplo: '“Para teres o guia, comenta PALAVRA ou toca em Saiba mais.”' },
    ],
  },
  {
    nome: 'Dor → mecanismo → prova',
    resumo: 'Problema que o público sente, porque acontece, prova e convite',
    formato: 'Anúncio vídeo · 30-45 s',
    fonte: 'Elite Agency',
    passos: [
      { titulo: 'Hook: a dor dita como o público a diz', exemplo: '“A tua casa está à venda há 3 meses e ninguém liga.”' },
      { titulo: 'Porquê: a causa que ninguém lhes disse', exemplo: 'O anúncio descreve a casa, não conta a história.' },
      { titulo: 'Mecanismo: o que fazemos diferente', exemplo: 'Vídeo, história e público certo.' },
      { titulo: 'Prova', exemplo: 'Um caso real, com números verdadeiros.' },
      { titulo: 'CTA', exemplo: '“Manda CASA por mensagem.”' },
    ],
  },
]
