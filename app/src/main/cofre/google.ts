// Login Google a abrir já na conta certa: o cofre guarda qual é a conta Google de cada pessoa (Eu ou cliente)
// e cada link de autorização do Google leva login_hint com esse email. A password nunca sai do cofre:
// o Google abre no browser, e a app não escreve na página dele.
import { EMAIL_RE } from '../../shared/cofre'

export function comContaGoogle(url: string, email: string | null): string {
  if (!email || !EMAIL_RE.test(email)) return url
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return url
  }
  if (u.protocol !== 'https:' || u.hostname !== 'accounts.google.com') return url
  u.searchParams.set('login_hint', email)
  return u.toString()
}
