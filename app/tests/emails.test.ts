import { describe, expect, it } from 'vitest'
import { SqliteRepo } from '../src/main/db/sqlite'
import { MIGRACOES } from '../src/main/db/migracoes'
import { extrairEmails } from '../src/shared/emails'
import { lerResposta, paraCsv, RepoEmails } from '../src/main/emails/servico'

describe('verificar emails', () => {
  it('migração 18 é a última e só cria a tabela', () => {
    const m = MIGRACOES[MIGRACOES.length - 1]!
    expect(m.versao).toBe(18)
    expect(m.sql).not.toMatch(/ALTER|DROP|DELETE/i)
  })

  it('extrai emails de qualquer texto/CSV, sem repetidos, em minúsculas', () => {
    const csv = 'nome;email\nAna;Ana@Empresa.PT\nRui;rui@x.com.\nAna;ana@empresa.pt\nlixo;sem-arroba\n'
    expect(extrairEmails(csv)).toEqual(['ana@empresa.pt', 'rui@x.com'])
    expect(extrairEmails('a@b.pt '.repeat(3) + 'c@d.pt', 1)).toEqual(['a@b.pt'])
  })

  it('traduz a resposta do Reacher', () => {
    const r = lerResposta('info@empresa.pt', {
      is_reachable: 'risky',
      smtp: { is_deliverable: true, is_catch_all: true, has_full_inbox: false, is_disabled: false },
      misc: { is_disposable: false, is_role_account: true },
      mx: { accepts_mail: true },
      syntax: { is_valid_syntax: true },
    })
    expect(r.estado).toBe('risky')
    expect(r.motivos).toEqual(['o domínio aceita tudo (catch-all)', 'email genérico (info@, geral@…)'])
    expect(r.dominio).toBe('empresa.pt')
    expect(lerResposta('x@nada.pt', { is_reachable: 'invalid', mx: { accepts_mail: false } }).motivos).toContain('o domínio não recebe email')
    expect(lerResposta('x@y.pt', { is_reachable: 'estranho' }).estado).toBe('unknown')
  })

  it('guarda o último resultado de cada email e exporta CSV', () => {
    const db = new SqliteRepo(':memory:')
    db.migrar()
    const r = new RepoEmails(db.conexao)
    r.guardar({ email: 'a@b.pt', estado: 'unknown', motivos: [], dominio: 'b.pt', verificadoEm: '2026-12-01T10:00:00Z' })
    r.guardar({ email: 'a@b.pt', estado: 'safe', motivos: [], dominio: 'b.pt', verificadoEm: '2026-12-01T11:00:00Z' })
    expect(r.listar()).toHaveLength(1)
    expect(r.listar()[0]!.estado).toBe('safe')
    expect(paraCsv(r.listar())).toContain('"a@b.pt";safe;"";')
  })
})
