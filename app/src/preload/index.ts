import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ApiAdscale, EventoOperario } from '../shared/tipos'
import type { EventoCopiloto } from '../shared/copiloto'
import type { EventoPesquisa, EventoReverse } from '../shared/pesquisa'
import type { EventoBrowser } from '../shared/browser'
import type { EventoEmails } from '../shared/emails'
import type { EventoChamadas } from '../shared/chamadas'
import type { ComandoBarra } from '../shared/gravador'
import type { EventoReunioes } from '../shared/reunioes'
import type { EventoPublicar } from '../shared/publicar'
import type { EventoDownload } from '../shared/descarregar'
import type { EventoNotion } from '../shared/notion'
import type { EventoStoryboard } from '../shared/storyboard'
import type { EventoEstudo } from '../shared/estudo'
import type { EventoCerebro } from '../shared/cerebro'
import type { EventoWhatsapp } from '../shared/whatsapp'

const api: ApiAdscale = {
  spy: {
    estilos: () => ipcRenderer.invoke('spy:estilos'),
    guardarEstilos: (l) => ipcRenderer.invoke('spy:guardarEstilos', l),
    listar: (espacoId) => ipcRenderer.invoke('spy:listar', espacoId),
    contarNovos: (espacoId) => ipcRenderer.invoke('spy:contarNovos', espacoId),
    importarTelegram: (espacoId) => ipcRenderer.invoke('spy:importarTelegram', espacoId),
    capturar: (id, rect) => ipcRenderer.invoke('spy:capturar', id, rect),
    guardar: (e, anexo) => ipcRenderer.invoke('spy:guardar', e, anexo),
    estado: (espacoId, id, estado) => ipcRenderer.invoke('spy:estado', espacoId, id, estado),
    seguidos: (espacoId) => ipcRenderer.invoke('spy:seguidos', espacoId),
    seguir: (espacoId, nome) => ipcRenderer.invoke('spy:seguir', espacoId, nome),
    arquivarSeguido: (espacoId, id) => ipcRenderer.invoke('spy:arquivarSeguido', espacoId, id),
    visitar: (espacoId, id, novos) => ipcRenderer.invoke('spy:visitar', espacoId, id, novos),
    caminhoDe: (f) => webUtils.getPathForFile(f),
  },
  copiloto: {
    modo: () => ipcRenderer.invoke('copiloto:modo'),
    definirModo: (m) => ipcRenderer.invoke('copiloto:definirModo', m),
    mensagens: (espacoId) => ipcRenderer.invoke('copiloto:mensagens', espacoId),
    enviar: (texto, contexto, aprovarLimite) => ipcRenderer.invoke('copiloto:enviar', texto, contexto, aprovarLimite === true),
    confirmar: (id, aprovar) => ipcRenderer.invoke('copiloto:confirmar', id, aprovar),
    parar: () => ipcRenderer.invoke('copiloto:parar'),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoCopiloto): void => cb(ev)
      ipcRenderer.on('copiloto:evento', h)
      return () => {
        ipcRenderer.removeListener('copiloto:evento', h)
      }
    },
  },
  custos: {
    resumo: () => ipcRenderer.invoke('custos:resumo'),
    definirLimite: (usd) => ipcRenderer.invoke('custos:definirLimite', usd),
  },
  meta: {
    modo: () => ipcRenderer.invoke('meta:modo'),
    ligacoes: () => ipcRenderer.invoke('meta:ligacoes'),
    guardarIds: (espacoId, ids) => ipcRenderer.invoke('meta:guardarIds', espacoId, ids),
    guardarToken: (espacoId, token) => ipcRenderer.invoke('meta:guardarToken', espacoId, token),
    removerToken: (espacoId) => ipcRenderer.invoke('meta:removerToken', espacoId),
    testar: (espacoId) => ipcRenderer.invoke('meta:testar', espacoId),
    lerAgora: (espacoId) => ipcRenderer.invoke('meta:lerAgora', espacoId),
    metricas: (espacoId) => ipcRenderer.invoke('meta:metricas', espacoId),
    painel: (espacoId) => ipcRenderer.invoke('meta:painel', espacoId),
    entrarComFacebook: () => ipcRenderer.invoke('meta:entrarComFacebook'),
    renovar: () => ipcRenderer.invoke('meta:renovar'),
  },
  espacos: () => ipcRenderer.invoke('espacos'),
  criarEspaco: (nome) => ipcRenderer.invoke('espacos:criar', nome),
  provas: (marcaId) => ipcRenderer.invoke('provas', marcaId),
  ficha: {
    ler: (espacoId) => ipcRenderer.invoke('ficha:ler', espacoId),
    guardar: (espacoId, ficha) => ipcRenderer.invoke('ficha:guardar', espacoId, ficha),
  },
  motores: {
    estado: () => ipcRenderer.invoke('motores:estado'),
    testar: (motor) => ipcRenderer.invoke('motores:testar', motor),
    registo: () => ipcRenderer.invoke('motores:registo'),
  },
  whatsapp: {
    estado: () => ipcRenderer.invoke('whatsapp:estado'),
    config: (c) => ipcRenderer.invoke('whatsapp:config', c),
    ligar: () => ipcRenderer.invoke('whatsapp:ligar'),
    desligar: (logout) => ipcRenderer.invoke('whatsapp:desligar', logout === true),
    correrRonda: (max) => ipcRenderer.invoke('whatsapp:correrRonda', max),
    pararRonda: () => ipcRenderer.invoke('whatsapp:pararRonda'),
    pausarTudo: () => ipcRenderer.invoke('whatsapp:pausarTudo'),
    pausarConversa: (t, h) => ipcRenderer.invoke('whatsapp:pausarConversa', t, h),
    optOut: (t) => ipcRenderer.invoke('whatsapp:optOut', t),
    passagemFeita: (id) => ipcRenderer.invoke('whatsapp:passagemFeita', id),
    diag: (h) => ipcRenderer.invoke('whatsapp:diag', h),
    verificar: (t) => ipcRenderer.invoke('whatsapp:verificar', t),
    enviarManual: (t, texto, nome) => ipcRenderer.invoke('whatsapp:enviarManual', t, texto, nome),
    responderAgora: (t, dica) => ipcRenderer.invoke('whatsapp:responderAgora', t, dica),
    agendaCliente: (c) => ipcRenderer.invoke('whatsapp:agendaCliente', c),
    agendaLigar: () => ipcRenderer.invoke('whatsapp:agendaLigar'),
    agendaDesligar: () => ipcRenderer.invoke('whatsapp:agendaDesligar'),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoWhatsapp): void => cb(ev)
      ipcRenderer.on('whatsapp:evento', h)
      return () => {
        ipcRenderer.removeListener('whatsapp:evento', h)
      }
    },
  },
  cerebro: {
    estado: () => ipcRenderer.invoke('cerebro:estado'),
    perguntar: (t) => ipcRenderer.invoke('cerebro:perguntar', t),
    config: (c) => ipcRenderer.invoke('cerebro:config', c),
    apagarInstinto: (id) => ipcRenderer.invoke('cerebro:apagarInstinto', id),
    novaConversa: () => ipcRenderer.invoke('cerebro:novaConversa'),
    mapa: () => ipcRenderer.invoke('cerebro:mapa'),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoCerebro): void => cb(ev)
      ipcRenderer.on('cerebro:evento', h)
      return () => {
        ipcRenderer.removeListener('cerebro:evento', h)
      }
    },
  },
  ia: {
    comando: () => ipcRenderer.invoke('ia:comando'),
    comandoEnviar: (p) => ipcRenderer.invoke('ia:comandoEnviar', p),
    comandoCancelar: () => ipcRenderer.invoke('ia:comandoCancelar'),
    comandoAquecer: () => ipcRenderer.invoke('ia:comandoAquecer'),
    transcrever: (a) => ipcRenderer.invoke('ia:transcrever', a),
    escolherAnexos: (t) => ipcRenderer.invoke('ia:escolherAnexos', t),
    guia: () => ipcRenderer.invoke('ia:guia'),
    guiaAbrir: (id, alvo) => ipcRenderer.invoke('ia:guiaAbrir', id, alvo),
    agentes: () => ipcRenderer.invoke('ia:agentes'),
    rotinas: () => ipcRenderer.invoke('ia:rotinas'),
    rotinaGuardar: (r) => ipcRenderer.invoke('ia:rotinaGuardar', r),
    rotinaApagar: (id) => ipcRenderer.invoke('ia:rotinaApagar', id),
    rotinaCorrer: (id) => ipcRenderer.invoke('ia:rotinaCorrer', id),
  },
  skills: {
    procurar: (q) => ipcRenderer.invoke('skills:procurar', q),
    detalhe: (id) => ipcRenderer.invoke('skills:detalhe', id),
    preparar: (id) => ipcRenderer.invoke('skills:preparar', id),
    instalar: (id, departamento) => ipcRenderer.invoke('skills:instalar', id, departamento),
  },
  elite: {
    chaves: () => ipcRenderer.invoke('elite:chaves'),
    guardarChave: (nome, valor) => ipcRenderer.invoke('elite:guardarChave', nome, valor),
    removerChave: (nome) => ipcRenderer.invoke('elite:removerChave', nome),
    tendencias: (p) => ipcRenderer.invoke('tendencias:listar', p),
    gerarGuiao: (p) => ipcRenderer.invoke('guioes:gerar', p),
    gerarAnuncios: (p) => ipcRenderer.invoke('anuncios:gerar', p),
    servicoLocal: (nome) => ipcRenderer.invoke('elite:servicoLocal', nome),
    abrirCrm: () => ipcRenderer.invoke('elite:abrirCrm'),
    abrirCall: () => ipcRenderer.invoke('elite:abrirCall'),
    abrirAgentFloor: () => ipcRenderer.invoke('elite:abrirAgentFloor'),
    ligarFerramentaIA: (f) => ipcRenderer.invoke('ia:ligar', f),
    ligarAgentFloor: () => ipcRenderer.invoke('ia:ligarAgentFloor'),
  },

  hooks: {
    listar: () => ipcRenderer.invoke('hooks:listar'),
    guardar: (h) => ipcRenderer.invoke('hooks:guardar', h),
    apagar: (id) => ipcRenderer.invoke('hooks:apagar', id),
    marcar: (id, funcionou, nota) => ipcRenderer.invoke('hooks:marcar', id, funcionou, nota),
    gerar: (p) => ipcRenderer.invoke('hooks:gerar', p),
    estruturas: () => ipcRenderer.invoke('hooks:estruturas'),
    anuncio: (p) => ipcRenderer.invoke('hooks:anuncio', p),
  },
  estrategias: {
    listar: () => ipcRenderer.invoke('estrategias:listar'),
    gerar: (p) => ipcRenderer.invoke('estrategias:gerar', p),
    mantra: (p) => ipcRenderer.invoke('estrategias:mantra', p),
    apagar: (id) => ipcRenderer.invoke('estrategias:apagar', id),
    exportar: (id) => ipcRenderer.invoke('estrategias:exportar', id),
  },
  carrosseis: {
    listar: () => ipcRenderer.invoke('carrosseis:listar'),
    escrever: (p) => ipcRenderer.invoke('carrosseis:escrever', p),
    guardar: (id, slides, handle) => ipcRenderer.invoke('carrosseis:guardar', id, slides, handle),
    preencherImagens: (id) => ipcRenderer.invoke('carrosseis:preencherImagens', id),
    imagens: () => ipcRenderer.invoke('carrosseis:imagens'),
    exportar: (id) => ipcRenderer.invoke('carrosseis:exportar', id),
    abrirPasta: (id) => ipcRenderer.invoke('carrosseis:abrirPasta', id),
    apagar: (id) => ipcRenderer.invoke('carrosseis:apagar', id),
  },
  browser: {
    historico: () => ipcRenderer.invoke('browser:historico'),
    visitou: (id) => ipcRenderer.invoke('browser:visitou', id),
    limparHistorico: () => ipcRenderer.invoke('browser:limparHistorico'),
    perguntar: (id, p, c) => ipcRenderer.invoke('browser:perguntar', id, p, c),
    parar: () => ipcRenderer.invoke('browser:parar'),
    guardarNoVault: (id) => ipcRenderer.invoke('browser:guardarNoVault', id),
    abrirFora: (u) => ipcRenderer.invoke('browser:abrirFora', u),
    braveEstado: () => ipcRenderer.invoke('browser:braveEstado'),
    braveAbrir: (u) => ipcRenderer.invoke('browser:braveAbrir', u),
    braveSeparadores: () => ipcRenderer.invoke('browser:braveSeparadores'),
    braveAtivar: (id) => ipcRenderer.invoke('browser:braveAtivar', id),
    braveLogin: (u) => ipcRenderer.invoke('browser:braveLogin', u),
    braveLoginPronto: () => ipcRenderer.invoke('browser:braveLoginPronto'),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoBrowser): void => cb(ev)
      ipcRenderer.on('browser:evento', h)
      return () => {
        ipcRenderer.removeListener('browser:evento', h)
      }
    },
  },
  pesquisa: {
    conversas: () => ipcRenderer.invoke('pesquisa:conversas'),
    mensagens: (c) => ipcRenderer.invoke('pesquisa:mensagens', c),
    enviar: (c, t) => ipcRenderer.invoke('pesquisa:enviar', c, t),
    parar: () => ipcRenderer.invoke('pesquisa:parar'),
    apagar: (c) => ipcRenderer.invoke('pesquisa:apagar', c),
    guardarNoVault: (id) => ipcRenderer.invoke('pesquisa:guardarNoVault', id),
    pronta: () => ipcRenderer.invoke('pesquisa:pronta'),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoPesquisa): void => cb(ev)
      ipcRenderer.on('pesquisa:evento', h)
      return () => {
        ipcRenderer.removeListener('pesquisa:evento', h)
      }
    },
  },
  reverse: {
    listar: () => ipcRenderer.invoke('reverse:listar'),
    detetar: (a) => ipcRenderer.invoke('reverse:detetar', a),
    analisar: (a, foco, tipo) => ipcRenderer.invoke('reverse:analisar', a, foco, tipo),
    escolherFicheiro: () => ipcRenderer.invoke('reverse:escolherFicheiro'),
    parar: (id) => ipcRenderer.invoke('reverse:parar', id),
    apagar: (id) => ipcRenderer.invoke('reverse:apagar', id),
    abrirPasta: (id) => ipcRenderer.invoke('reverse:abrirPasta', id),
    recriar: (id, pedido) => ipcRenderer.invoke('reverse:recriar', id, pedido),
    ferramentas: () => ipcRenderer.invoke('reverse:ferramentas'),
    biblioteca: () => ipcRenderer.invoke('reverse:biblioteca'),
    gerarRelatorio: (id) => ipcRenderer.invoke('reverse:gerarRelatorio', id),
    importarGuardados: () => ipcRenderer.invoke('reverse:importarGuardados'),
    comparar: (a, b, foco) => ipcRenderer.invoke('reverse:comparar', a, b, foco),
    vigias: () => ipcRenderer.invoke('reverse:vigias'),
    vigiar: (url, dias) => ipcRenderer.invoke('reverse:vigiar', url, dias),
    deixarDeVigiar: (id) => ipcRenderer.invoke('reverse:deixarDeVigiar', id),
    verificarAgora: (id) => ipcRenderer.invoke('reverse:verificarAgora', id),
    contas: () => ipcRenderer.invoke('reverse:contas'),
    seguirConta: (url) => ipcRenderer.invoke('reverse:seguirConta', url),
    deixarDeSeguir: (id) => ipcRenderer.invoke('reverse:deixarDeSeguir', id),
    medirContas: () => ipcRenderer.invoke('reverse:medirContas'),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoReverse): void => cb(ev)
      ipcRenderer.on('reverse:evento', h)
      return () => {
        ipcRenderer.removeListener('reverse:evento', h)
      }
    },
  },
  estudo: {
    estado: () => ipcRenderer.invoke('estudo:estado'),
    padroes: () => ipcRenderer.invoke('estudo:padroes'),
    licoes: () => ipcRenderer.invoke('estudo:licoes'),
    regras: () => ipcRenderer.invoke('estudo:regras'),
    videos: () => ipcRenderer.invoke('estudo:videos'),
    detalhe: (id) => ipcRenderer.invoke('estudo:detalhe', id),
    pausar: (p) => ipcRenderer.invoke('estudo:pausar', p),
    sintetizar: () => ipcRenderer.invoke('estudo:sintetizar'),
    reestudar: (id) => ipcRenderer.invoke('estudo:reestudar', id),
    marcarLicao: (id, v) => ipcRenderer.invoke('estudo:marcarLicao', id, v),
    ativarRegra: (id, v) => ipcRenderer.invoke('estudo:ativarRegra', id, v),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoEstudo): void => cb(ev)
      ipcRenderer.on('estudo:evento', h)
      return () => {
        ipcRenderer.removeListener('estudo:evento', h)
      }
    },
  },
  storyboard: {
    listar: () => ipcRenderer.invoke('storyboard:listar'),
    abrir: (id) => ipcRenderer.invoke('storyboard:abrir', id),
    deLink: (url) => ipcRenderer.invoke('storyboard:deLink', url),
    deAnalise: (id) => ipcRenderer.invoke('storyboard:deAnalise', id),
    dePlanos: (ficheiros, nome) => ipcRenderer.invoke('storyboard:dePlanos', ficheiros, nome),
    analises: () => ipcRenderer.invoke('storyboard:analises'),
    guardar: (s) => ipcRenderer.invoke('storyboard:guardar', s),
    adaptar: (id, para, briefing) => ipcRenderer.invoke('storyboard:adaptar', id, para, briefing),
    apagar: (id) => ipcRenderer.invoke('storyboard:apagar', id),
    exportar: (id, formato) => ipcRenderer.invoke('storyboard:exportar', id, formato),
    paraFigma: (id) => ipcRenderer.invoke('storyboard:paraFigma', id),
    textoGuiao: (id) => ipcRenderer.invoke('storyboard:textoGuiao', id),
    caminhoDe: (f) => webUtils.getPathForFile(f),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoStoryboard): void => cb(ev)
      ipcRenderer.on('storyboard:evento', h)
      return () => {
        ipcRenderer.removeListener('storyboard:evento', h)
      }
    },
  },
  publicar: {
    redes: (c) => ipcRenderer.invoke('publicar:redes', c),
    clientes: () => ipcRenderer.invoke('publicar:clientes'),
    criarCliente: (n, cor) => ipcRenderer.invoke('publicar:criarCliente', n, cor),
    editarCliente: (id, n, cor) => ipcRenderer.invoke('publicar:editarCliente', id, n, cor),
    arquivarCliente: (id) => ipcRenderer.invoke('publicar:arquivarCliente', id),
    linkCliente: (c, r) => ipcRenderer.invoke('publicar:linkCliente', c, r),
    escolherPagina: (c, p) => ipcRenderer.invoke('publicar:escolherPagina', c, p),
    guardarApp: (r, id, segredo, config) => ipcRenderer.invoke('publicar:guardarApp', r, id, segredo, config ?? ''),
    ligar: (r, c) => ipcRenderer.invoke('publicar:ligar', r, c),
    desligar: (r, c) => ipcRenderer.invoke('publicar:desligar', r, c),
    cancelarLogin: () => ipcRenderer.invoke('publicar:cancelarLogin'),
    video: (c) => ipcRenderer.invoke('publicar:video', c),
    escolherVideo: () => ipcRenderer.invoke('publicar:escolherVideo'),
    caminhoDe: (f) => webUtils.getPathForFile(f),
    adaptar: (base, redes) => ipcRenderer.invoke('publicar:adaptar', base, redes),
    enviar: (p) => ipcRenderer.invoke('publicar:enviar', p),
    tentarDeNovo: (id, r) => ipcRenderer.invoke('publicar:tentarDeNovo', id, r),
    cancelarAgendada: (id) => ipcRenderer.invoke('publicar:cancelarAgendada', id),
    agendadas: () => ipcRenderer.invoke('publicar:agendadas'),
    reagendar: (id, iso) => ipcRenderer.invoke('publicar:reagendar', id, iso),
    publicarJa: (id) => ipcRenderer.invoke('publicar:publicarJa', id),
    boardsPinterest: (c) => ipcRenderer.invoke('publicar:boardsPinterest', c),
    arranque: () => ipcRenderer.invoke('publicar:arranque'),
    definirArranque: (v) => ipcRenderer.invoke('publicar:definirArranque', v),
    nuvem: () => ipcRenderer.invoke('publicar:nuvem'),
    historico: (c) => ipcRenderer.invoke('publicar:historico', c),
    gerarThumbs: (c) => ipcRenderer.invoke('publicar:gerarThumbs', c),
    recomporThumb: (ref, t, dest) => ipcRenderer.invoke('publicar:recomporThumb', ref, t, dest),
    guardarThumb: (ref, c) => ipcRenderer.invoke('publicar:guardarThumb', ref, c),
    abrirLink: (u) => ipcRenderer.invoke('publicar:abrirLink', u),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoPublicar): void => cb(ev)
      ipcRenderer.on('publicar:evento', h)
      return () => {
        ipcRenderer.removeListener('publicar:evento', h)
      }
    },
  },
  notion: {
    estado: () => ipcRenderer.invoke('notion:estado'),
    ligar: (token, pagina) => ipcRenderer.invoke('notion:ligar', token, pagina),
    desligar: () => ipcRenderer.invoke('notion:desligar'),
    sincronizar: () => ipcRenderer.invoke('notion:sincronizar'),
    atualizar: (b, l, c, v) => ipcRenderer.invoke('notion:atualizar', b, l, c, v),
    criar: (b, v) => ipcRenderer.invoke('notion:criar', b, v),
    arquivar: (b, l) => ipcRenderer.invoke('notion:arquivar', b, l),
    abrir: (u) => ipcRenderer.invoke('notion:abrir', u),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoNotion): void => cb(ev)
      ipcRenderer.on('notion:evento', h)
      return () => {
        ipcRenderer.removeListener('notion:evento', h)
      }
    },
  },
  descarregar: {
    estado: () => ipcRenderer.invoke('descarregar:estado'),
    info: (u) => ipcRenderer.invoke('descarregar:info', u),
    iniciar: (urls, q) => ipcRenderer.invoke('descarregar:iniciar', urls, q),
    cancelar: (id) => ipcRenderer.invoke('descarregar:cancelar', id),
    lista: () => ipcRenderer.invoke('descarregar:lista'),
    limpar: () => ipcRenderer.invoke('descarregar:limpar'),
    mostrar: (id) => ipcRenderer.invoke('descarregar:mostrar', id),
    abrirPasta: () => ipcRenderer.invoke('descarregar:abrirPasta'),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoDownload): void => cb(ev)
      ipcRenderer.on('descarregar:evento', h)
      return () => {
        ipcRenderer.removeListener('descarregar:evento', h)
      }
    },
  },
  cofre: {
    estado: () => ipcRenderer.invoke('cofre:estado'),
    criar: (pw) => ipcRenderer.invoke('cofre:criar', pw),
    abrir: (pw) => ipcRenderer.invoke('cofre:abrir', pw),
    bloquear: () => ipcRenderer.invoke('cofre:bloquear'),
    guardar: (e) => ipcRenderer.invoke('cofre:guardar', e),
    apagar: (id) => ipcRenderer.invoke('cofre:apagar', id),
    revelar: (id, campo) => ipcRenderer.invoke('cofre:revelar', id, campo),
    copiar: (id, campo) => ipcRenderer.invoke('cofre:copiar', id, campo),
    importar: () => ipcRenderer.invoke('cofre:importar'),
    apagarCsv: () => ipcRenderer.invoke('cofre:apagarCsv'),
    gerar: (n) => ipcRenderer.invoke('cofre:gerar', n),
    mudarMestra: (a, n) => ipcRenderer.invoke('cofre:mudarMestra', a, n),
  },
  automacoes: {
    estado: () => ipcRenderer.invoke('automacoes:estado'),
    guardar: (r) => ipcRenderer.invoke('automacoes:guardar', r),
    apagar: (id) => ipcRenderer.invoke('automacoes:apagar', id),
    ligar: (c) => ipcRenderer.invoke('automacoes:ligar', c),
  },
  reunioes: {
    estado: () => ipcRenderer.invoke('reunioes:estado'),
    atualizar: () => ipcRenderer.invoke('reunioes:atualizar'),
    listar: () => ipcRenderer.invoke('reunioes:listar'),
    abrir: (id) => ipcRenderer.invoke('reunioes:abrir', id),
    procurar: (t) => ipcRenderer.invoke('reunioes:procurar', t),
    resumir: (id) => ipcRenderer.invoke('reunioes:resumir', id),
    abrirDrive: (id) => ipcRenderer.invoke('reunioes:abrirDrive', id),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoReunioes): void => cb(ev)
      ipcRenderer.on('reunioes:evento', h)
      return () => {
        ipcRenderer.removeListener('reunioes:evento', h)
      }
    },
  },
  chamadas: {
    estado: () => ipcRenderer.invoke('chamadas:estado'),
    ligar: () => ipcRenderer.invoke('chamadas:ligar'),
    desligar: () => ipcRenderer.invoke('chamadas:desligar'),
    atualizar: () => ipcRenderer.invoke('chamadas:atualizar'),
    listar: () => ipcRenderer.invoke('chamadas:listar'),
    analisar: (id) => ipcRenderer.invoke('chamadas:analisar', id),
    procurarContactos: (t) => ipcRenderer.invoke('chamadas:procurarContactos', t),
    definirContacto: (id, c) => ipcRenderer.invoke('chamadas:definirContacto', id, c),
    definirFecho: (id, f) => ipcRenderer.invoke('chamadas:definirFecho', id, f),
    guardarNoCrm: (id) => ipcRenderer.invoke('chamadas:guardarNoCrm', id),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoChamadas): void => cb(ev)
      ipcRenderer.on('chamadas:evento', h)
      return () => {
        ipcRenderer.removeListener('chamadas:evento', h)
      }
    },
  },
  gravador: {
    fontes: () => ipcRenderer.invoke('gravador:fontes'),
    iniciar: (p) => ipcRenderer.invoke('gravador:iniciar', p),
    atual: () => ipcRenderer.invoke('gravador:atual'),
    pedirParar: () => ipcRenderer.invoke('gravador:pedirParar'),
    abrirPasta: (id) => ipcRenderer.invoke('gravador:abrirPasta', id),
    sessao: () => ipcRenderer.invoke('gravador:sessao'),
    pedaco: (faixa, dados) => ipcRenderer.invoke('gravador:pedaco', faixa, dados),
    marca: (m) => ipcRenderer.invoke('gravador:marca', m),
    parar: (s) => ipcRenderer.invoke('gravador:parar', s),
    cancelar: () => ipcRenderer.invoke('gravador:cancelar'),
    expandir: (a) => ipcRenderer.invoke('gravador:expandir', a),
    aoComando: (cb) => {
      const h = (_e: unknown, c: ComandoBarra): void => cb(c)
      ipcRenderer.on('gravador:comando', h)
      return () => {
        ipcRenderer.removeListener('gravador:comando', h)
      }
    },
  },
  emails: {
    estado: () => ipcRenderer.invoke('emails:estado'),
    verificar: (e) => ipcRenderer.invoke('emails:verificar', e),
    lista: (t) => ipcRenderer.invoke('emails:lista', t),
    parar: () => ipcRenderer.invoke('emails:parar'),
    historico: () => ipcRenderer.invoke('emails:historico'),
    exportar: () => ipcRenderer.invoke('emails:exportar'),
    limpar: () => ipcRenderer.invoke('emails:limpar'),
    aoEvento: (cb) => {
      const h = (_e: unknown, ev: EventoEmails): void => cb(ev)
      ipcRenderer.on('emails:evento', h)
      return () => {
        ipcRenderer.removeListener('emails:evento', h)
      }
    },
  },
  scripts: {
    list: (espacoId) => ipcRenderer.invoke('scripts:list', espacoId),
    get: (id) => ipcRenderer.invoke('scripts:get', id),
    save: (script) => ipcRenderer.invoke('scripts:save', script),
    linkVideo: (id) => ipcRenderer.invoke('scripts:linkVideo', id),
    unlinkVideo: (id) => ipcRenderer.invoke('scripts:unlinkVideo', id),
    linkVariantVideo: (id, codigo) => ipcRenderer.invoke('scripts:linkVariantVideo', id, codigo),
    unlinkVariantVideo: (id, codigo) => ipcRenderer.invoke('scripts:unlinkVariantVideo', id, codigo),
  },
  ganchos: {
    gerar: (pedido) => ipcRenderer.invoke('ganchos:gerar', pedido),
  },
  criativos: {
    list: (espacoId) => ipcRenderer.invoke('criativos:list', espacoId),
    get: (id) => ipcRenderer.invoke('criativos:get', id),
    save: (c) => ipcRenderer.invoke('criativos:save', c),
    duplicate: (id) => ipcRenderer.invoke('criativos:duplicate', id),
    setEstado: (id, estado) => ipcRenderer.invoke('criativos:estado', id, estado),
    filtrar: (espacoId, modelo, campos) => ipcRenderer.invoke('criativos:filtrar', espacoId, modelo, campos),
    exportarPng: (id) => ipcRenderer.invoke('criativos:exportar', id),
    exportarLote: (ids) => ipcRenderer.invoke('criativos:exportarLote', ids),
    abrirPasta: (id) => ipcRenderer.invoke('criativos:pasta', id),
    fotos: (nomes, largura) => ipcRenderer.invoke('criativos:fotos', nomes, largura),
    listarFotos: () => ipcRenderer.invoke('criativos:listarFotos'),
    versoes: (id) => ipcRenderer.invoke('criativos:versoes', id),
    meusTemplates: (espacoId) => ipcRenderer.invoke('criativos:meusTemplates', espacoId),
    guardarMeuTemplate: (t) => ipcRenderer.invoke('criativos:guardarMeuTemplate', t),
    frases: (espacoId?: number) => ipcRenderer.invoke('criativos:frases', espacoId),
    upload: (espacoNome, ficheiros) => ipcRenderer.invoke('criativos:upload', espacoNome, ficheiros),
  },
  biblioteca: {
    dados: () => ipcRenderer.invoke('biblioteca:dados'),
    refs: (largura) => ipcRenderer.invoke('biblioteca:refs', largura),
    logo: (nome) => ipcRenderer.invoke('biblioteca:logo', nome),
    imagem: (nn, largura) => ipcRenderer.invoke('biblioteca:imagem', nn, largura),
    veredictos: () => ipcRenderer.invoke('biblioteca:veredictos'),
    guardarVeredicto: (pasta, veredicto, nota) => ipcRenderer.invoke('biblioteca:veredicto', pasta, veredicto, nota),
  },
  validacao: {
    validar: (criativoId, dimensao, veredicto, motivo, texto) => ipcRenderer.invoke('validacao:validar', criativoId, dimensao, veredicto, motivo, texto),
    historico: (criativoId) => ipcRenderer.invoke('validacao:historico', criativoId),
    fila: (f) => ipcRenderer.invoke('validacao:fila', f),
    placar: (espacoId) => ipcRenderer.invoke('validacao:placar', espacoId),
    estados: (espacoId) => ipcRenderer.invoke('validacao:estados', espacoId),
  },
  aoEvento: (cb) => {
    const h = (_e: unknown, ev: EventoOperario): void => cb(ev)
    ipcRenderer.on('operario:evento', h)
    return () => {
      ipcRenderer.removeListener('operario:evento', h)
    }
  },
}

contextBridge.exposeInMainWorld('api', api)
