import { describe, expect, it } from 'vitest'
import { extrairLinks, plataformaDe } from '../src/shared/descarregar'
import { alturasDe, argsDownload, argsQualidade, lerLinha } from '../src/main/descarregar/servico'

describe('descarregar', () => {
  it('extrai links válidos sem duplicados', () => {
    expect(extrairLinks('vê isto https://youtu.be/abc, e https://youtu.be/abc\nftp://x.pt https://www.tiktok.com/@a/video/1')).toEqual(['https://youtu.be/abc', 'https://www.tiktok.com/@a/video/1'])
  })
  it('reconhece a plataforma', () => {
    expect(plataformaDe('https://m.youtube.com/watch?v=1')).toBe('YouTube')
    expect(plataformaDe('https://www.instagram.com/reel/x/')).toBe('Instagram')
    expect(plataformaDe('https://vm.tiktok.com/x')).toBe('TikTok')
    expect(plataformaDe('https://exemplo.pt')).toBe('Outros')
  })
  it('prefere H.264 até 1080p e faz MP3', () => {
    expect(argsQualidade('720')[1]).toContain('vcodec^=avc1][height<=720]')
    expect(argsQualidade('2160')[1]).not.toContain('avc1')
    expect(argsQualidade('mp3')).toContain('mp3')
  })
  it('o link vai depois de -- (não pode ser lido como opção)', () => {
    const a = argsDownload('--exec=calc', '1080', 'C:/x', 'Outros')
    expect(a.at(-2)).toBe('--')
    expect(a.at(-1)).toBe('--exec=calc')
  })
  it('lê progresso, junção e ficheiro final', () => {
    expect(lerLinha('ELP|  42.5%|2.1MiB/s|00:12')).toEqual({ tipo: 'prog', pct: 42.5, vel: '2.1MiB/s', eta: '00:12' })
    expect(lerLinha('[Merger] Merging formats into "a.mp4"')).toEqual({ tipo: 'juntar' })
    expect(lerLinha('ELF|C:\v\a.mp4')).toEqual({ tipo: 'fim', ficheiro: 'C:\v\a.mp4' })
    expect(lerLinha('[youtube] a')).toBeNull()
  })
  it('lista as alturas de vídeo', () => {
    expect(alturasDe({ formats: [{ height: 720 }, { height: 1080 }, { height: 720 }, { vcodec: 'none' }, { height: 90 }] })).toEqual([1080, 720])
  })
})
