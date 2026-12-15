// Cofre de passwords. A chave vive só na memória do processo principal enquanto o cofre está aberto;
// fecha sozinho por inatividade e quando o Windows bloqueia. O ecrã nunca recebe a lista com passwords.
import { randomBytes } from 'node:crypto'
import { EMAIL_RE, LIM_COFRE, ID_ENTRADA_RE, validarEntrada, visivel, type EntradaCofre, type EstadoCofre, type EntradaVisivel } from '../../shared/cofre'
import { cifrarCom, decifrarCom, derivar, gerarPassword, lerFicheiro, novoKdf, KDF_PADRAO, type FicheiroCofre } from './cripto'

export interface Disco {
  ler(): Promise<string | null>
  /** Escreve de forma atómica e guarda a versão anterior como cópia. */
  escrever(txt: string): Promise<void>
}
export interface DepsCofre {
  disco: Disco
  clipboard: { escrever(t: string): void; ler(): string | Promise<string>; limpar(): void }
  agora?: () => number
  kdf?: typeof KDF_PADRAO
  /** minutos sem uso até fechar */
  bloqueiaEmMin?: number
  limparClipboardMs?: number
}

const ERRO_FECHADO = 'O cofre está fechado. Abre-o com a password mestra.'

export function criarCofre(d: DepsCofre) {
  const agora = d.agora ?? Date.now
  const minutos = d.bloqueiaEmMin ?? 10
  let chave: Buffer | null = null
  let kdf: FicheiroCofre['kdf'] | null = null
  let entradas: EntradaCofre[] = []
  let ultimoUso = 0
  let falhas = 0
  let esperaAte = 0
  let timerClip: ReturnType<typeof setTimeout> | null = null

  const fechar = (): void => {
    chave?.fill(0)
    chave = null
    kdf = null
    entradas = []
  }
  /** Cada chamada conta como uso; passado o tempo, fecha antes de responder. */
  const aberto = (): void => {
    if (chave && agora() - ultimoUso > minutos * 60_000) fechar()
    if (!chave) throw new Error(ERRO_FECHADO)
    ultimoUso = agora()
  }
  const gravar = async (): Promise<void> => {
    if (!chave || !kdf) throw new Error(ERRO_FECHADO)
    await d.disco.escrever(JSON.stringify(cifrarCom(chave, kdf, JSON.stringify(entradas))))
  }
  const achar = (id: unknown): EntradaCofre => {
    const e = typeof id === 'string' && ID_ENTRADA_RE.test(id) ? entradas.find((x) => x.id === id) : undefined
    if (!e) throw new Error('Essa entrada já não existe.')
    return e
  }
  const valorDe = (id: unknown, campo: unknown): string => {
    const e = achar(id)
    if (campo === 'password') return e.password
    if (campo === 'utilizador') return e.utilizador
    const m = typeof campo === 'string' ? /^extra:(\d{1,2})$/.exec(campo) : null
    const x = m ? e.extras[Number(m[1])] : undefined
    if (!x) throw new Error('Campo desconhecido.')
    return x.valor
  }
  const mestraValida = (pw: unknown): string => {
    if (typeof pw !== 'string' || pw.length < LIM_COFRE.mestraMin) throw new Error(`A password mestra precisa de pelo menos ${LIM_COFRE.mestraMin} caracteres.`)
    if (pw.length > LIM_COFRE.mestraMax) throw new Error('Password mestra demasiado longa.')
    return pw
  }
  const lista = (): EntradaVisivel[] => [...entradas].sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt')).map(visivel)

  return {
    fechar,
    async estado(): Promise<EstadoCofre> {
      if (chave && agora() - ultimoUso > minutos * 60_000) fechar()
      if (chave) return { estado: 'aberto', entradas: lista(), bloqueiaEmMin: minutos }
      return (await d.disco.ler()) ? { estado: 'bloqueado', esperaSeg: Math.max(0, Math.ceil((esperaAte - agora()) / 1000)) } : { estado: 'sem_cofre' }
    },
    async criar(pw: unknown): Promise<void> {
      if (await d.disco.ler()) throw new Error('Já existe um cofre. Abre-o com a password mestra.')
      const n = await novoKdf(mestraValida(pw), d.kdf)
      chave = n.chave
      kdf = n.kdf
      entradas = []
      ultimoUso = agora()
      await gravar()
    },
    async abrir(pw: unknown): Promise<void> {
      if (agora() < esperaAte) throw new Error(`Muitas tentativas. Espera ${Math.ceil((esperaAte - agora()) / 1000)} s.`)
      const txt = await d.disco.ler()
      if (!txt) throw new Error('Ainda não há cofre. Cria-o primeiro.')
      if (typeof pw !== 'string' || !pw || pw.length > LIM_COFRE.mestraMax) throw new Error('Password mestra errada.')
      const f = lerFicheiro(txt)
      const k = await derivar(pw, f)
      let json: string
      try {
        json = decifrarCom(k, f)
      } catch {
        k.fill(0)
        falhas++
        // a partir da 3.ª falha, espera cada vez maior (até 5 min)
        if (falhas >= 3) esperaAte = agora() + Math.min(300_000, 2 ** (falhas - 3) * 5_000)
        throw new Error('Password mestra errada.')
      }
      falhas = 0
      esperaAte = 0
      const l = JSON.parse(json) as unknown
      entradas = Array.isArray(l) ? (l as EntradaCofre[]) : []
      chave = k
      kdf = f.kdf
      ultimoUso = agora()
    },
    async guardar(v: unknown): Promise<EntradaVisivel> {
      aberto()
      const r = validarEntrada(v)
      if (!r.ok) throw new Error(r.erro)
      const i = entradas.findIndex((x) => x.id === r.valor.id)
      if (i < 0 && entradas.length >= LIM_COFRE.entradas) throw new Error(`O cofre chegou a ${LIM_COFRE.entradas} entradas.`)
      const antiga = i >= 0 ? entradas[i]! : null
      // extras secretos que voltam vazios do ecrã mantêm o valor que já tinham (o ecrã nunca os recebeu)
      const extras = r.valor.extras.map((x, k) => (x.secreto && !x.valor && antiga?.extras[k]?.secreto ? { ...x, valor: antiga.extras[k]!.valor } : x))
      const e: EntradaCofre = { ...r.valor, extras, password: r.valor.password ?? antiga?.password ?? '', atualizadaEm: new Date(agora()).toISOString() }
      if (i < 0) entradas.push(e)
      else entradas[i] = e
      await gravar()
      return visivel(e)
    },
    async apagar(id: unknown): Promise<void> {
      aberto()
      const e = achar(id)
      entradas = entradas.filter((x) => x !== e)
      await gravar()
    },
    revelar(id: unknown, campo: unknown): string {
      aberto()
      return valorDe(id, campo)
    },
    copiar(id: unknown, campo: unknown): void {
      aberto()
      const v = valorDe(id, campo)
      d.clipboard.escrever(v)
      if (timerClip) clearTimeout(timerClip)
      // só limpa se ainda for o que pusemos lá (não apaga o que o Gui copiou depois)
      timerClip = setTimeout(() => {
        void Promise.resolve(d.clipboard.ler())
          .then((atual) => atual === v && d.clipboard.limpar())
          .catch(() => d.clipboard.limpar())
      }, d.limparClipboardMs ?? 20_000)
      timerClip.unref?.()
    },
    gerar: (n: unknown): string => gerarPassword(Number(n)),
    /**
     * Email da conta Google marcada no cofre para este cliente (0 = Eu), para o login Google abrir já nela.
     * Só com o cofre aberto (fechado, as entradas nem estão em memória) e não conta como uso.
     */
    emailGoogle(cliente: number): string | null {
      if (!chave || agora() - ultimoUso > minutos * 60_000) return null
      const e = entradas.find((x) => x.google && x.cliente === cliente && EMAIL_RE.test(x.utilizador))
      return e ? e.utilizador : null
    },
    async mudarMestra(atual: unknown, nova: unknown): Promise<void> {
      aberto()
      const txt = await d.disco.ler()
      if (!txt || typeof atual !== 'string') throw new Error('Password mestra atual errada.')
      const k = await derivar(atual, lerFicheiro(txt))
      try {
        decifrarCom(k, lerFicheiro(txt))
      } catch {
        throw new Error('Password mestra atual errada.')
      } finally {
        k.fill(0)
      }
      const n = await novoKdf(mestraValida(nova), d.kdf)
      chave?.fill(0)
      chave = n.chave
      kdf = n.kdf
      await gravar()
    },
  }
}

export const novoIdEntrada = (): string => randomBytes(12).toString('base64url')

export function registarCofre(ipc: { handle(c: string, f: (e: unknown, ...a: unknown[]) => unknown): void }, c: ReturnType<typeof criarCofre>): void {
  ipc.handle('cofre:estado', () => c.estado())
  ipc.handle('cofre:criar', (_e, pw) => c.criar(pw))
  ipc.handle('cofre:abrir', (_e, pw) => c.abrir(pw))
  ipc.handle('cofre:bloquear', () => c.fechar())
  ipc.handle('cofre:guardar', (_e, v) => c.guardar(v))
  ipc.handle('cofre:apagar', (_e, id) => c.apagar(id))
  ipc.handle('cofre:revelar', (_e, id, campo) => c.revelar(id, campo))
  ipc.handle('cofre:copiar', (_e, id, campo) => c.copiar(id, campo))
  ipc.handle('cofre:gerar', (_e, n) => c.gerar(n))
  ipc.handle('cofre:mudarMestra', (_e, a, n) => c.mudarMestra(a, n))
}
