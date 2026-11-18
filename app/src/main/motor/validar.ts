import Ajv from 'ajv'

/** Defesa 1: validacao Ajv da saida do motor. */
const ajv = new Ajv({ allErrors: true, strict: false })

export type Validacao = { ok: true } | { ok: false; erro: string }

export function validar(esquema: object, saida: unknown): Validacao {
  const v = ajv.compile(esquema)
  if (v(saida)) return { ok: true }
  return { ok: false, erro: ajv.errorsText(v.errors) }
}
