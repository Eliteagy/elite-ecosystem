import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({ BrowserWindow: {}, dialog: {} }))
const { webviewIAPermitido } = await import('../src/main/elite/ia')

describe('Inbox (Libredesk) webview guard', () => {
  it('allows the Libredesk origin only in its own partition', () => {
    expect(webviewIAPermitido('persist:libredesk', 'http://127.0.0.1:9000/')).toBe(true)
    expect(webviewIAPermitido('persist:libredesk', 'http://127.0.0.1:9000/inboxes')).toBe(true)
  })
  it('refuses other origins, partitions and look-alike hosts', () => {
    expect(webviewIAPermitido('persist:libredesk', 'https://evil.example/')).toBe(false)
    expect(webviewIAPermitido('persist:libredesk', 'http://127.0.0.1:9000.evil.example/')).toBe(false)
    expect(webviewIAPermitido('persist:waakg', 'http://127.0.0.1:9000/')).toBe(false)
    expect(webviewIAPermitido('persist:libredesk', 'http://127.0.0.1:4330/')).toBe(false)
  })
})
