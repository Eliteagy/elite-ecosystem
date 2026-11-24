import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ApiAdscale, EventoOperario } from '../shared/tipos'
import type { EventoCopiloto } from '../shared/copiloto'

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
    frases: () => ipcRenderer.invoke('criativos:frases'),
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
