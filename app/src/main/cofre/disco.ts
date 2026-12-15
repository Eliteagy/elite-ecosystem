// Ficheiro do cofre em userData/cofre/cofre.json. Escrita atómica (tmp + rename) com a versão anterior em .bak,
// para um corte de luz a meio nunca deixar o cofre estragado.
import { existsSync, mkdirSync } from 'node:fs'
import { copyFile, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Disco } from './servico'

export function discoCofre(pasta: string): Disco {
  const f = join(pasta, 'cofre.json')
  return {
    async ler() {
      return existsSync(f) ? readFile(f, 'utf8') : null
    },
    async escrever(txt) {
      if (!existsSync(pasta)) mkdirSync(pasta, { recursive: true })
      const tmp = `${f}.tmp`
      await writeFile(tmp, txt, { encoding: 'utf8', mode: 0o600 })
      if (existsSync(f)) await copyFile(f, `${f}.bak`)
      await rename(tmp, f)
    },
  }
}
