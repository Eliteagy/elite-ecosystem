// Corre a ronda: planeia (ronda.ts), procura leads novas no Google Maps se faltarem, e escreve uma a uma com
// intervalos aleatórios. Pára ao fim de 3 erros seguidos, quando o Gui a pára, ou quando a ronda é desligada.
import { escolherVariadas } from './lisboa'
import { escreverFrio, primeiroNome } from './resposta'
import { planearRonda } from './ronda'
import { telefoneBonito } from './telefone'
import type { Nucleo } from './nucleo'
import type { Candidato, MensagemHistorico, RefCrm } from './tipos'

const DIA = 24 * 3600_000
export const MAX_ERROS_SEGUIDOS = 3

export interface EstadoRonda {
  running: boolean
  cancel: boolean
  done: number
  total: number
}

export function criarRonda(n: Nucleo) {
  const ronda: EstadoRonda = { running: false, cancel: false, done: 0, total: 0 }
  const vazio = (): { candidates: Candidato[]; alreadySent: Set<string> } => ({ candidates: [], alreadySent: new Set() })

  async function horasFrio(): Promise<number[] | null> {
    const todas = n.d.agenda ? await n.d.agenda.livres() : null
    return todas ? escolherVariadas(todas, 10) : null
  }

  /** `max`: pára depois de enviar este número de mensagens (um teste pequeno a sério). */
  async function correr(o: { manual?: boolean; max?: number } = {}): Promise<void> {
    const manual = o.manual ?? false
    const max = o.max ?? Infinity
    if (ronda.running) throw new Error('A ronda já está a correr. Espera que acabe ou pára-a primeiro.')
    const cfg = n.state.config
    if (!cfg.ensaio && !n.ligado()) throw new Error('Liga o WhatsApp primeiro (ou usa o modo Ensaio).')
    Object.assign(ronda, { running: true, cancel: false, done: 0, total: 0 })
    n.state.round.lastRunAt = n.agora()
    n.state.round.lastStatus = 'a correr'
    n.persistir()
    let enviadas = 0
    let erros = 0
    let seguidos = 0
    try {
      const crm = await n.d.crm.paraRonda()
      const { candidates, alreadySent } = (n.d.listas ?? vazio)()
      const pool = n.state.pool.filter((p) => !n.state.contacts[p.phone])
      const planear = (cands: Candidato[]): ReturnType<typeof planearRonda> => planearRonda({ contacts: n.state.contacts, crm, candidatos: cands, excluir: alreadySent, config: cfg, t: n.agora() })
      let jobs = planear([...pool, ...candidates])
      const novas = jobs.filter((j) => j.kind === 'nova').length
      if (cfg.novas && cfg.maps && cfg.pesquisas.length && novas < cfg.limite && n.d.maps) {
        n.registar({ dir: 'info', reason: `Google Maps: a procurar ${cfg.limite - novas} leads novas` })
        n.persistir()
        const ignorar = new Set([...n.state.mapsSeen, ...Object.keys(n.state.contacts), ...alreadySent])
        const achados = await n.d.maps(cfg.pesquisas, { ignorar, max: Math.max(cfg.limite * 2, 20), log: n.log })
        n.state.mapsSeen.push(...achados.map((f) => f.url ?? ''), ...achados.map((f) => f.phone))
        n.state.pool = [...pool, ...achados].slice(-200)
        n.registar({ dir: 'info', reason: `Google Maps: ${achados.length} contactos com telemóvel` })
        jobs = planear([...n.state.pool, ...candidates])
      }
      ronda.total = jobs.length
      n.registar({ dir: 'info', reason: `Ronda${manual ? ' manual' : ''}: ${jobs.filter((j) => j.kind !== 'nova').length} follow-ups e ${jobs.filter((j) => j.kind === 'nova').length} novas${cfg.ensaio ? ' (Ensaio)' : ''}` })
      n.persistir()

      for (const job of jobs) {
        if (ronda.cancel || (!manual && !n.state.config.ronda) || enviadas >= max) break
        if (seguidos >= MAX_ERROS_SEGUIDOS) {
          n.registar({ dir: 'erro', reason: 'Ronda parada: 3 erros seguidos' })
          break
        }
        ronda.done++
        const quem = job.nome || job.empresa
        try {
          let history: MensagemHistorico[] = []
          if (n.ligado()) {
            const h = await n.cliente.historico(job.phone, 15)
            if (!h.onWhatsapp) {
              n.contacto(job.phone, { nome: job.nome, empresa: job.empresa }).noWhatsapp = true
              n.registar({ dir: 'skip', phone: job.phone, nome: quem, reason: 'número sem WhatsApp' })
              continue
            }
            history = h.messages
            if (history.some((m) => n.agora() - m.at < 2 * DIA)) {
              n.registar({ dir: 'skip', phone: job.phone, nome: quem, reason: 'houve conversa nos últimos 2 dias' })
              continue
            }
            if (job.kind === 'nova' && history.length) {
              n.registar({ dir: 'skip', phone: job.phone, nome: quem, reason: 'já há conversa com este número: não é lead nova' })
              continue
            }
          }
          const out = await escreverFrio(n.d.ia, { job: { ...job, nomeCurto: primeiroNome(job.nome) }, history, calendly: cfg.calendly, slots: await horasFrio(), agora: n.agora(), conhecimento: n.conhecimento })
          if ('erro' in out) throw new Error(out.erro)
          const rotulo = { nova: 'nova lead', followup: 'follow-up da chamada', retoque: `seguimento n.º ${job.touch + 1}` }[job.kind]
          await n.enviarTexto(job.phone, quem, out.mensagem, `${rotulo}${job.fonte ? ` · ${job.fonte}` : ''}`)
          seguidos = 0
          if (n.state.config.ensaio) continue
          enviadas++
          const c = n.contacto(job.phone, { nome: job.nome, empresa: job.empresa, contexto: job.contexto, fonte: job.fonte || 'crm' })
          if (!c.touches.length && job.touch > 0) c.touches = Array<number>(job.touch).fill(0)
          c.touches.push(n.agora())
          if (c.touches.length > 10) c.touches = c.touches.slice(-10)
          let ref: RefCrm | null = job.ref || c.ref || null
          if (!ref) {
            ref = await n.d.crm
              .criarCliente({ nome: quem, empresa: job.empresa, telefone: telefoneBonito(job.phone), origem: job.fonte?.startsWith('Google') ? 'google-maps' : 'prospecao-whatsapp', status: 'contactado', nota: job.contexto })
              .catch(() => null)
          }
          c.ref = ref
          await n.d.crm.avancar(ref, 'contactado').catch(() => undefined)
          await n.d.crm.nota(ref, `WhatsApp (${rotulo}): "${out.mensagem.slice(0, 220)}"`).catch(() => undefined)
          n.persistir()
          await n.dormir(n.entre(cfg.intervaloMin, cfg.intervaloMax) * 1000)
        } catch (e) {
          erros++
          seguidos++
          n.registar({ dir: 'erro', phone: job.phone, nome: quem, reason: e instanceof Error ? e.message : String(e) })
          n.persistir()
        }
      }
      n.state.round.lastStatus = ronda.cancel ? `parada (${enviadas} enviadas)` : `${n.state.config.ensaio ? 'Ensaio' : `${enviadas} enviadas`}${erros ? `, ${erros} erros` : ''}`
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      n.state.round.lastStatus = `falhou: ${msg}`.slice(0, 200)
      n.registar({ dir: 'erro', reason: `Ronda falhou: ${msg}` })
    } finally {
      ronda.running = false
      n.persistir()
    }
  }

  return { ronda, correr }
}
