import { describe, expect, it } from 'vitest'
import { lerPerfilHtml, numeroCompacto, perfilDe } from '../src/main/reverse/novos'
import { detetarTipo, validarAlvo } from '../src/main/reverse/servico'

describe('engenharia reversa v3', () => {
  it('reconhece perfis e ignora posts', () => {
    expect(perfilDe('@nike')).toEqual({ rede: 'instagram', url: 'https://www.instagram.com/nike/', nome: '@nike' })
    expect(perfilDe('https://www.instagram.com/nike/?hl=pt')?.rede).toBe('instagram')
    expect(perfilDe('https://www.instagram.com/reel/abc/')).toBeNull()
    expect(perfilDe('https://www.tiktok.com/@khaby.lame')?.url).toBe('https://www.tiktok.com/@khaby.lame')
    expect(perfilDe('https://www.tiktok.com/@khaby.lame/video/123')).toBeNull()
    expect(perfilDe('https://www.youtube.com/@MrBeast/videos')).toEqual({ rede: 'youtube', url: 'https://www.youtube.com/@MrBeast', nome: '@MrBeast' })
    expect(perfilDe('https://www.youtube.com/watch?v=x')).toBeNull()
  })
  it('deteta o tipo perfil antes de vídeo e site', () => {
    expect(detetarTipo('https://www.tiktok.com/@khaby.lame')).toBe('perfil')
    expect(detetarTipo('https://www.tiktok.com/@khaby.lame/video/1')).toBe('video')
    expect(detetarTipo('@nike')).toBe('perfil')
  })
  it('aceita texto livre só nos tipos certos', () => {
    expect(validarAlvo('@nike', 'perfil')).toBe('@nike')
    expect(validarAlvo('imobiliário Portugal', 'audios')).toBe('imobiliário Portugal')
    expect(validarAlvo('RE/MAX Portugal', 'tiktokAds')).toBe('RE/MAX Portugal')
    expect(() => validarAlvo('imobiliário', 'landing')).toThrow()
    expect(() => validarAlvo('http://localhost:3000', 'landing')).toThrow()
  })
  it('lê números compactos', () => {
    expect(numeroCompacto('290M')).toBe(290_000_000)
    expect(numeroCompacto('12.5K')).toBe(12_500)
    expect(numeroCompacto('1,680')).toBe(1680)
    expect(numeroCompacto('abc')).toBeNull()
  })
  it('lê seguidores do HTML público', () => {
    expect(lerPerfilHtml('instagram', '<meta content="290M Followers, 273 Following, 1,680 Posts - See Instagram photos">')).toEqual({ seguidores: 290_000_000, posts: 1680 })
    expect(lerPerfilHtml('tiktok', '{"followerCount":163100000,"videoCount":1361}')).toEqual({ seguidores: 163_100_000, posts: 1361 })
    expect(lerPerfilHtml('instagram', '<html>login</html>').seguidores).toBeNull()
  })
})

import Database from 'better-sqlite3'
import { MIGRACOES } from '../src/main/db/migracoes'

describe('migração 20', () => {
  it('refaz reverse_analise sem perder linhas e aceita os tipos novos', () => {
    const db = new Database(':memory:')
    for (const m of MIGRACOES.filter((x) => x.versao < 20)) db.exec(m.sql)
    db.prepare("INSERT INTO reverse_analise (alvo, tipo, nome, estado, relatorio, origem, miniatura, descricao) VALUES ('https://x.pt', 'site', 'X', 'pronto', 'rel', 'app', 'm.jpg', 'd')").run()
    db.exec(MIGRACOES.find((x) => x.versao === 20)!.sql)
    expect(db.prepare('SELECT alvo, tipo, relatorio, miniatura, descricao FROM reverse_analise').all()).toEqual([{ alvo: 'https://x.pt', tipo: 'site', relatorio: 'rel', miniatura: 'm.jpg', descricao: 'd' }])
    db.prepare("INSERT INTO reverse_analise (alvo, tipo) VALUES ('@nike', 'perfil')").run()
    expect(() => db.prepare("INSERT INTO reverse_analise (alvo, tipo) VALUES ('x', 'inventado')").run()).toThrow()
    db.prepare("INSERT INTO conta_seguida (url, nome, rede) VALUES ('https://www.tiktok.com/@a', '@a', 'tiktok')").run()
    db.close()
  })
})
