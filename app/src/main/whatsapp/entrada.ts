// Mensagens recebidas: espera 45 s por mensagens seguidas, ouve notas de voz, passa pelo filtro do CRM, pede a
// resposta à IA, confirma a hora na agenda e envia (ou passa ao Gui). A conversa "Mensagem para mim" do Gui
// fica numa fila à parte para o Cérebro.
import { decidirEntrada, dentroDeHoras, TOMADA_MS } from './filtro'
import { escreverResposta } from './resposta'
import { lerLocal, rotulo } from './lisboa'
import { ultimasNotas } from './ronda'
import { normTelefone, telefoneBonito } from './telefone'
import type { Nucleo } from './nucleo'
import type { EntradaCrm, MensagemHistorico, MensagemWa, RefCrm } from './tipos'

export const ESPERA_MS = 45_000
export const MAX_PROPRIAS = 50
const MAX_OUVIDAS = 500
const MAX_PENDENTES = 300

export interface MensagemPropria {
  id: string
  at: number
  text: string
  tipo: string
}

type MsgEntrada = Pick<MensagemWa, 'body' | 'type' | 'at'> & Partial<MensagemWa> & Pick<MensagemHistorico, 'download'>

export function criarEntrada(n: Nucleo) {
  const pendentes = new Map<string, { msgs: MsgEntrada[]; timer?: ReturnType<typeof setTimeout> }>()
  const ocupados = new Set<string>()
  const ouvidas = new Map<string, string | null>()
  const proprias: MensagemPropria[] = []
  const espera = n.d.esperaMs ?? ESPERA_MS

  const ehPropria = (m: MensagemWa): boolean => Boolean(m.fromMe && !m.isGroup && !m.isStatus && m.phone && n.cliente.eu && m.phone === normTelefone(n.cliente.eu))

  async function aoMensagem(m: MensagemWa): Promise<void> {
    if (ehPropria(m)) {
      // As respostas do Cérebro saem marcadas byBot: nunca voltam a entrar (sem ciclo).
      if (m.byBot) return
      proprias.push({ id: String(m.id ?? ''), at: m.at, text: m.type === 'chat' ? String(m.body ?? '').slice(0, 4000) : '', tipo: m.type === 'chat' ? 'chat' : m.type })
      if (proprias.length > MAX_PROPRIAS) proprias.splice(0, proprias.length - MAX_PROPRIAS)
      return
    }
    if (!m.phone || m.isGroup || m.isStatus) return
    if (m.fromMe) {
      if (m.byBot) return
      // O Gui escreveu à mão: fica com a conversa, o bot cala-se lá. Privado: as palavras do Gui nunca se
      // guardam, e conversas em que o fluxo nunca tocou (amigos, família) não deixam rasto no registo.
      const conhecido = Boolean(n.state.contacts[m.phone])
      const c = n.contacto(m.phone)
      const jaPausado = (c.pausedUntil ?? 0) > n.agora()
      c.pausedUntil = n.agora() + TOMADA_MS
      c.lastOutAt = m.at
      if (conhecido && !jaPausado) n.registar({ dir: 'gui', phone: m.phone, nome: c.nome, reason: 'escreveste nesta conversa: bot em pausa 48 h' })
      n.persistir()
      return
    }
    const c = n.state.contacts[m.phone]
    if (c) c.lastInAt = m.at
    const phone = m.phone
    const p = pendentes.get(phone) ?? { msgs: [] }
    if (!pendentes.has(phone) && pendentes.size >= MAX_PENDENTES) return
    if (p.msgs.length < 20) p.msgs.push(m)
    if (p.timer) clearTimeout(p.timer)
    p.timer = setTimeout(() => {
      pendentes.delete(phone)
      void processar(phone, p.msgs)
    }, espera)
    p.timer.unref?.()
    pendentes.set(phone, p)
  }

  /** Texto de uma mensagem; as notas de voz transcrevem-se no PC ("[nota de voz] …"). Null quando não dá. */
  async function textoDe(m: MsgEntrada): Promise<string | null> {
    if (!m.download) return m.body
    const chave = m.id || `${m.at}`
    if (ouvidas.has(chave)) return ouvidas.get(chave) ?? null
    const transcrever = n.d.transcrever
    if (!transcrever) return null
    try {
      const media = await m.download()
      if (!media?.data) return null
      const texto = String(await transcrever(media.data, 'ogg')).trim().slice(0, 4000)
      const out = texto ? `[nota de voz] ${texto}` : null
      ouvidas.set(chave, out)
      if (ouvidas.size > MAX_OUVIDAS) ouvidas.delete(ouvidas.keys().next().value as string)
      return out
    } catch (e) {
      n.log(`WhatsApp: nota de voz não transcrita (${e instanceof Error ? e.message : String(e)})`)
      return null
    }
  }

  /** Notas de voz viram texto; as que não se conseguem ouvir ficam como estão (o Gui responde). */
  async function ouvir<T extends MsgEntrada>(lista: T[]): Promise<T[]> {
    const out: T[] = []
    for (const m of lista) {
      if (!m.download) {
        out.push(m)
        continue
      }
      const t = await textoDe(m)
      out.push(t ? { ...m, body: t, type: 'chat', download: null } : m)
    }
    return out
  }

  async function processar(phone: string, recebidas: MsgEntrada[], o: { dica?: string } = {}): Promise<void> {
    const msgs = await ouvir(recebidas)
    if (ocupados.has(phone) || !msgs.length) return
    const cfg = n.state.config
    const ultima = msgs[msgs.length - 1]!
    const corpo = msgs.map((m) => m.body).filter(Boolean).join('\n').slice(0, 4000)
    ocupados.add(phone)
    try {
      let crm: EntradaCrm | null = null
      try {
        crm = await n.d.crm.porTelefone(phone)
      } catch (e) {
        n.registar({ dir: 'erro', phone, text: corpo, reason: `CRM indisponível: ${e instanceof Error ? e.message : String(e)}` })
        return n.persistir()
      }
      const c0 = n.state.contacts[phone]
      const tipo = msgs.some((m) => m.type !== 'chat') ? ultima.type : 'chat'
      const decisao = decidirEntrada({ msg: { ...ultima, body: corpo, type: tipo }, crm, contacto: c0, config: cfg, agora: n.agora() })
      const nome = crm?.nome || c0?.nome || ultima.name || ''
      // Conversas ignoradas (amigos, clientes, grupos, conversas do Gui) não ficam no registo.
      if (decisao.action === 'ignore') {
        if (crm) n.registar({ dir: 'in', phone, nome, reason: decisao.reason, action: 'ignore' })
        return n.persistir()
      }
      n.registar({ dir: 'in', phone, nome, text: corpo, reason: decisao.reason, action: decisao.action })

      if (decisao.action !== 'optout' && !dentroDeHoras(cfg, n.agora())) {
        n.waiting.add(phone)
        n.registar({ dir: 'info', phone, nome, reason: `fora de horas: responde às ${cfg.horaInicio}h` })
        return n.persistir()
      }
      n.waiting.delete(phone)
      const c = n.contacto(phone, { nome, empresa: crm?.empresa ?? '' })
      c.lastInAt = ultima.at
      let ref: RefCrm | null = crm ? { kind: crm.kind, id: crm.id } : (c.ref ?? null)

      if (decisao.action === 'optout') {
        c.optOut = true
        if (!cfg.ensaio) {
          await n.d.crm.avancar(ref, 'perdido').catch(() => undefined)
          await n.d.crm.nota(ref, `WhatsApp: pediu para não voltar a escrever ("${corpo.slice(0, 120)}")`).catch(() => undefined)
          if (cfg.respostas && n.ligado()) await n.enviarTexto(phone, nome, 'Combinado, não volto a escrever. Obrigado e boas vendas!', 'resposta')
        }
        n.registar({ dir: 'info', phone, nome, reason: 'opt-out: nunca mais recebe mensagens' })
        return n.persistir()
      }
      if (decisao.action === 'handoff') {
        n.passarAoGui(phone, nome, decisao.reason, corpo)
        return n.persistir()
      }
      if (decisao.action === 'create' && !cfg.ensaio) {
        ref = await n.d.crm
          .criarCliente({ nome: nome || `WhatsApp ${telefoneBonito(phone)}`, telefone: telefoneBonito(phone), origem: 'whatsapp', status: 'novo', nota: `Escreveu primeiro no WhatsApp: "${corpo.slice(0, 200)}"` })
          .catch((e: unknown) => {
            n.registar({ dir: 'erro', phone, nome, reason: `não criei no CRM: ${e instanceof Error ? e.message : String(e)}` })
            return null
          })
        if (ref) c.ref = ref
      }

      const hist = n.ligado() ? await n.cliente.historico(phone, 20) : { onWhatsapp: true, messages: msgs.map((m) => ({ fromMe: false, body: m.body, type: m.type, at: m.at })) }
      const mensagens = await ouvir(hist.messages)
      const pessoa: Record<string, unknown> = {
        nome,
        empresa: crm?.empresa ?? '',
        estadoNoCrm: crm?.status || crm?.estado || 'novo (escreveu primeiro)',
        notas: ultimasNotas(crm?.notas, 1200),
        recusasAnteriores: c.recusas ?? 0,
        ...(o.dica ? { indicacaoDoGui: o.dica } : {}),
      }
      const history = mensagens.length ? mensagens : [{ fromMe: false, body: corpo, at: ultima.at }]
      const agenda = n.d.agenda ?? null
      const slots = agenda ? await agenda.livres() : null
      const base = { history, calendly: cfg.calendly, agora: n.agora(), conhecimento: n.conhecimento }
      let r = await escreverResposta(n.d.ia, { ...base, person: pessoa, slots })
      // Com a agenda ligada, "marcar" confirma-se na agenda real antes de se enviar alguma coisa.
      let marcacao: { inicio: number } | null = null
      if (agenda && slots && r.intencao === 'marcar' && r.resposta) {
        const inicio = lerLocal(r.horaMarcada)
        const livre = inicio ? await agenda.estaLivre(inicio).catch(() => false) : false
        if (inicio && livre) marcacao = { inicio }
        else {
          const frescas = await agenda.livres()
          const porque = inicio ? `A hora ${rotulo(inicio)} não está livre na agenda do Gui.` : 'Não ficou claro a que hora a chamada fica marcada.'
          r = await escreverResposta(n.d.ia, { ...base, person: { ...pessoa, indicacaoDoGui: `${porque} Não confirmes nenhuma hora: pede desculpa e propõe as 2 horas livres mais próximas da lista.` }, slots: frescas })
          if (r.intencao === 'marcar') r = { ...r, intencao: 'interesse' }
        }
      }

      if (r.intencao === 'automatica') {
        n.registar({ dir: 'info', phone, nome, reason: 'resposta automática do telemóvel: sem resposta' })
        return n.persistir()
      }
      if (r.passarAoGui || (r.intencao === 'marcar' && !marcacao) || r.intencao === 'preco') n.passarAoGui(phone, nome, r.motivo || r.intencao, corpo)
      if (r.resposta) {
        await n.dormir(n.entre(10_000, 40_000))
        // O Gui pode ter respondido à mão entretanto.
        if ((n.state.contacts[phone]?.pausedUntil ?? 0) > n.agora()) return n.persistir()
        await n.enviarTexto(phone, nome, r.resposta, 'resposta', ref)
      }
      if (marcacao && agenda) {
        const quando = rotulo(marcacao.inicio)
        if (cfg.ensaio) n.registar({ dir: 'ensaio', phone, nome, reason: `marcaria no Calendar: ${quando} (modo Ensaio)` })
        else {
          try {
            const ev = await agenda.marcar({ inicio: marcacao.inicio, nome, telefone: telefoneBonito(phone), nota: `Mensagem do lead: "${corpo.slice(0, 200)}"` })
            n.registar({ dir: 'info', phone, nome, reason: `marcado no Calendar: ${quando}` })
            n.notificar('Chamada marcada pelo WhatsApp', `${nome || telefoneBonito(phone)} · ${quando}`)
            await n.d.crm.nota(ref, `WhatsApp: chamada marcada para ${quando}${ev.meet ? ` (${ev.meet})` : ''}`).catch(() => undefined)
            if (ev.meet) {
              await n.dormir(n.entre(4_000, 9_000))
              await n.enviarTexto(phone, nome, `Fica aqui o link da chamada: ${ev.meet}`, 'link da chamada', ref)
            }
          } catch (e) {
            n.registar({ dir: 'erro', phone, nome, reason: `não marquei no Calendar: ${e instanceof Error ? e.message : String(e)}` })
            n.passarAoGui(phone, nome, `confirmei ${quando} mas o Calendar falhou: marca à mão`, corpo)
          }
        }
      }
      if (r.intencao === 'recusa') c.recusas = (c.recusas ?? 0) + 1
      if (r.intencao === 'optout' || (c.recusas ?? 0) >= 2) c.optOut = true
      if (!cfg.ensaio) {
        const alvo = c.optOut ? 'perdido' : r.intencao === 'interesse' || r.intencao === 'marcar' ? 'qualificado' : 'contactado'
        await n.d.crm.avancar(ref, alvo).catch(() => undefined)
        await n.d.crm.nota(ref, `WhatsApp · lead: "${corpo.slice(0, 160)}" · resposta: "${r.resposta.slice(0, 160)}"${r.passarAoGui ? ` · passar ao Gui: ${r.motivo}` : ''}`).catch(() => undefined)
      }
      n.persistir()
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      n.registar({ dir: 'erro', phone, text: corpo, reason: msg })
      n.passarAoGui(phone, '', `o bot falhou: ${msg}`, corpo)
      n.persistir()
    } finally {
      ocupados.delete(phone)
    }
  }

  return {
    aoMensagem,
    processar,
    /** Mensagens que o Gui escreveu para si próprio depois de `depoisDe` (para o Cérebro). */
    proprias: (depoisDe: number): { ligado: boolean; mensagens: MensagemPropria[] } => {
      const t = Number(depoisDe) || 0
      return { ligado: n.ligado(), mensagens: proprias.filter((x) => x.at > t) }
    },
    parar(): void {
      for (const p of pendentes.values()) if (p.timer) clearTimeout(p.timer)
      pendentes.clear()
    },
  }
}
