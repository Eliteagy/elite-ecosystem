import type { CorpoScript, CtaScript, EstadoScript, GanchoScript, VarianteScript } from '../../shared/tipos'

export interface SementeScript {
  espaco: string
  titulo: string
  formato: string
  estado: EstadoScript
  prefixo: string
  ganchos: GanchoScript[]
  corpos: CorpoScript[]
  ctas: CtaScript[]
  variantes: VarianteScript[]
  notasBase: string
  notaRonda: string
}

const NOTAS_BASE =
  'Telemóvel na vertical, à altura dos olhos, a olhar para a lente. 1080p ou 4K, câmara traseira. Sítio calado. Cada bloco à parte com 2 s de silêncio antes e depois. Os 3 ganchos em ficheiros separados. Guardar na pasta de vídeos do anúncio.'
const NOTA_RONDA =
  'Ronda 1: testar os 3 ganchos com o mesmo corpo e o C1. Ronda 2: o gancho vencedor com C1 vs C2 vs C3.'

const variante = (g: string): VarianteScript => ({
  codigo: `VET_${g}_B1_C1`, gancho: g, corpo: 'B1', cta: 'C1', estado: 'to-record', testar: true, videoPath: null, notas: '',
})

/** Conteudo PT-PT guardado e mostrado verbatim (pedido do dono). Idempotente por (espaco, titulo). */
export const SEMENTE_SCRIPTS: SementeScript[] = [
  {
    espaco: 'Espaço Exemplo',
    titulo: 'Negócio Exemplo — vídeo split (anúncio)',
    formato: 'video-split',
    estado: 'draft',
    prefixo: 'VET',
    ganchos: [
      { id: 'G1', texto: 'Se tens um negócio local a faturar mais de 200 mil euros por ano, ouve isto.' },
      { id: 'G2', texto: 'Tens um negócio local? Abre o teu programa e vê quantos clientes ficaram sem resposta.' },
      { id: 'G3', texto: 'Se o teu negócio ainda avisa os clientes por SMS, isto é para ti.' },
    ],
    corpos: [
      {
        id: 'B1',
        nome: 'Corpo principal',
        blocos: [
          {
            tempo: '3–9 s',
            fala: 'Neste momento tens centenas de clientes com o pedido em aberto. O programa mandou um SMS. E ninguém respondeu.',
            motion: 'Lista de clientes ("Cliente A — pedido em aberto há 47 dias", "Cliente B — há 3 meses"); SMS cinzento lido e sem resposta.',
          },
          {
            tempo: '9–13 s',
            fala: 'Esses clientes não desapareceram. Foram tratar do pedido ao negócio ao lado.',
            motion: 'Dois pinos num mapa, o cliente a ir para o outro negócio.',
          },
          {
            tempo: '13–22 s',
            fala: 'Nós montamos um sistema que fala com cada cliente por mensagem, na altura certa, tira as dúvidas e marca o serviço direto na tua agenda. Sem a receção pegar no telefone.',
            motion: 'Conversa "Terça às 10h?" → "Sim" → marcação a aparecer na agenda.',
          },
          {
            tempo: '22–27 s',
            fala: 'Se tens mais de mil clientes na base, isto é para ti.',
            motion: '"ISTO É PARA TI" grande.',
          },
        ],
      },
    ],
    ctas: [
      { id: 'C1', texto: 'Carrega no botão, responde a quatro perguntas, e eu ligo-te.', motion: 'Botão do formulário a pulsar.' },
      {
        id: 'C2',
        texto: 'Carrega no botão e diz-me quantos clientes tens no programa. Eu faço-te a conta do que estás a perder.',
        motion: 'Contador de clientes → valor em euros a subir.',
      },
      { id: 'C3', texto: 'Se este é o teu negócio, preenche o formulário. Demora trinta segundos.', motion: 'Cronómetro 0:30 + formulário.' },
    ],
    variantes: [variante('G1'), variante('G2'), variante('G3')],
    notasBase: NOTAS_BASE,
    notaRonda: NOTA_RONDA,
  },
  {
    // Guiao do dono (16-11): "este script resulta". Corpo e CTA C1 verbatim; os ganchos G2/G3 acabam em pergunta
    // de posse para o corpo poder abrir com "Então provavelmente tens…".
    espaco: 'Espaço Exemplo',
    titulo: 'Negócio Exemplo — guião do dono (vídeo)',
    formato: 'video-split',
    estado: 'draft',
    prefixo: 'VJ',
    ganchos: [
      { id: 'G1', texto: 'Tens um negócio local a faturar mais de 200.000€ por ano?' },
      { id: 'G2', texto: 'Tens um negócio local com mais de mil clientes na base?' },
      { id: 'G3', texto: 'És dono de um negócio local e a tua receção passa o dia ao telefone?' },
    ],
    corpos: [
      {
        id: 'B1',
        nome: 'Corpo do dono',
        blocos: [
          {
            tempo: '3–10 s',
            fala: 'Então provavelmente tens clientes com pedidos, renovações e marcações de rotina EM ATRASO, e clientes que já não voltam ao negócio há meses.',
            motion: 'Lista de clientes com "EM ATRASO" a vermelho: pedido, renovação, marcação de rotina.',
          },
          {
            tempo: '10–16 s',
            fala: 'O problema? Muitos desses clientes não voltam a marcar, e a tua receção não tem tempo para contactar cada um.',
            motion: '"O problema?" em etiqueta amarela; receção com o telefone a tocar.',
          },
          {
            tempo: '16–24 s',
            fala: 'Nós implementamos um sistema que contacta os clientes por mensagem, na altura certa, e facilita a marcação de serviços diretamente na tua agenda.',
            motion: 'Mensagem enviada → o cliente responde → marcação a aparecer na agenda.',
          },
          {
            tempo: '24–27 s',
            fala: 'Sem a tua equipa ter de andar atrás de cada cliente.',
            motion: 'Frase grande no ecrã.',
          },
        ],
      },
    ],
    ctas: [
      {
        id: 'C1',
        texto: 'Se queres perceber se conseguimos implementar isto no teu negócio, preenche o formulário e entramos em contacto contigo.',
        motion: 'Barra "PREENCHER FORMULÁRIO →".',
      },
      { id: 'C2', texto: 'Preenche o formulário. São quatro perguntas e eu ligo-te.', motion: 'Barra "PREENCHER FORMULÁRIO →".' },
    ],
    variantes: (['G1', 'G2', 'G3'] as const).map((g) => ({
      codigo: `VJ_${g}_B1_C1`, gancho: g, corpo: 'B1', cta: 'C1', estado: 'to-record' as const, testar: true, videoPath: null, notas: '',
    })),
    notasBase: NOTAS_BASE,
    notaRonda: NOTA_RONDA,
  },
]

export const notasCompletas = (s: SementeScript): string => `${s.notasBase}\n\n${s.notaRonda}`
