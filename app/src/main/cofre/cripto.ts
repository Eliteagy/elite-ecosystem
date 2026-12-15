// Cifra do cofre: chave = scrypt(password mestra, sal) → AES-256-GCM sobre o JSON das entradas.
// Só a password mestra abre o ficheiro (não depende do Windows), por isso uma cópia do ficheiro noutro PC
// continua a abrir com a mesma password, e sem ela não abre em lado nenhum.
import { createCipheriv, createDecipheriv, randomBytes, randomInt, scrypt as scryptCb, type ScryptOptions } from 'node:crypto'

export interface FicheiroCofre {
  v: 1
  kdf: { nome: 'scrypt'; N: number; r: number; p: number; sal: string }
  iv: string
  tag: string
  ct: string
}

export const KDF_PADRAO = { N: 2 ** 17, r: 8, p: 1 }

function scrypt(pw: string, sal: Buffer, o: ScryptOptions): Promise<Buffer> {
  return new Promise((ok, falha) => scryptCb(pw.normalize('NFKC'), sal, 32, { ...o, maxmem: 256 * 1024 * 1024 }, (e, k) => (e ? falha(e) : ok(k))))
}

export async function derivar(pw: string, f: Pick<FicheiroCofre, 'kdf'>): Promise<Buffer> {
  const { N, r, p, sal } = f.kdf
  // nunca aceitar parâmetros fracos vindos de um ficheiro mexido
  if (N < 2 ** 14 || N > 2 ** 20 || r < 8 || r > 16 || p < 1 || p > 4) throw new Error('Ficheiro do cofre com parâmetros inválidos.')
  return scrypt(pw, Buffer.from(sal, 'base64'), { N, r, p })
}

export function cifrarCom(chave: Buffer, kdf: FicheiroCofre['kdf'], texto: string): FicheiroCofre {
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', chave, iv)
  const ct = Buffer.concat([c.update(texto, 'utf8'), c.final()])
  return { v: 1, kdf, iv: iv.toString('base64'), tag: c.getAuthTag().toString('base64'), ct: ct.toString('base64') }
}

/** Lança erro se a chave estiver errada (a tag GCM não confere). */
export function decifrarCom(chave: Buffer, f: FicheiroCofre): string {
  const d = createDecipheriv('aes-256-gcm', chave, Buffer.from(f.iv, 'base64'))
  d.setAuthTag(Buffer.from(f.tag, 'base64'))
  return Buffer.concat([d.update(Buffer.from(f.ct, 'base64')), d.final()]).toString('utf8')
}

export async function novoKdf(pw: string, params = KDF_PADRAO): Promise<{ kdf: FicheiroCofre['kdf']; chave: Buffer }> {
  const kdf = { nome: 'scrypt' as const, ...params, sal: randomBytes(16).toString('base64') }
  return { kdf, chave: await derivar(pw, { kdf }) }
}

export function lerFicheiro(txt: string): FicheiroCofre {
  const f = JSON.parse(txt) as FicheiroCofre
  if (f?.v !== 1 || f.kdf?.nome !== 'scrypt' || typeof f.iv !== 'string' || typeof f.tag !== 'string' || typeof f.ct !== 'string') throw new Error('O ficheiro do cofre está estragado.')
  return f
}

const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
const SIMB = '!@#$%&*-_=+?'
/** Password aleatória com letras, números e símbolos (sem caracteres ambíguos como l/1/O/0). */
export function gerarPassword(n: number): string {
  const tam = Math.min(64, Math.max(12, Math.round(n) || 20))
  const todos = ALFA + SIMB
  const out: string[] = []
  const pega = (s: string): string => s[randomInt(s.length)]!
  out.push(pega('ABCDEFGHJKLMNPQRSTUVWXYZ'), pega('abcdefghijkmnpqrstuvwxyz'), pega('23456789'), pega(SIMB))
  while (out.length < tam) out.push(pega(todos))
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out.join('')
}
