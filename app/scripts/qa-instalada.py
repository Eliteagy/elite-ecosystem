"""QA da app INSTALADA: python scripts/qa-instalada.py
Abre o AdscaleAI instalado (sem ELECTRON_RUN_AS_NODE) com porta de depuracao, exporta 1 PNG por estilo pelo botao
"Export PNG" da Library, fotografa SO a janela (captura do renderer, nunca o ecra) e fecha o processo."""
import os, subprocess, sys, time, shutil
from playwright.sync_api import sync_playwright

EXE = os.path.join(os.environ['LOCALAPPDATA'], 'Programs', 'AdscaleAI', 'AdscaleAI.exe')
QA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'qa')
OUT = os.path.join(os.environ['APPDATA'], 'AdscaleAI', 'criativos', 'vet')
CODIGOS = ['VET_EST_E1', 'VET_EST_A1', 'VET_EST_B1', 'VET_EST_C1', 'VET_EST_D1', 'VET_EST_F1', 'VET_EST_G1', 'VET_EST_H1', 'VET_EST_I1', 'VET_EST_J1']
PORTA = 9447

env = {k: v for k, v in os.environ.items() if k != 'ELECTRON_RUN_AS_NODE'}
proc = subprocess.Popen([EXE, f'--remote-debugging-port={PORTA}'], env=env)
try:
    with sync_playwright() as pw:
        browser = None
        for _ in range(40):
            try:
                browser = pw.chromium.connect_over_cdp(f'http://127.0.0.1:{PORTA}')
                break
            except Exception:
                time.sleep(0.5)
        assert browser, 'nao liguei ao CDP'
        page = browser.contexts[0].pages[0]
        time.sleep(3)
        page.reload()
        assert 'file:' in page.url, page.url
        page.wait_for_selector('nav.nav', state='attached', timeout=30000)
        page.click('nav.nav >> text=Library')
        page.wait_for_selector('.cr-card')
        time.sleep(2.5)  # miniaturas e fontes
        page.screenshot(path=os.path.join(QA, '61-library.png'))
        print('cards', page.locator('.cr-card').count())
        for cod in CODIGOS:
            card = page.locator('.cr-card', has=page.locator(f'b.mono:text-is("{cod}")'))
            card.scroll_into_view_if_needed()
            card.get_by_role('button', name='Export PNG').click()
            page.wait_for_selector(f'p.hint:has-text("Exported {cod}")', timeout=60000)
            print('exportado', cod)
        # editor com bloco do filtro: escreve "voce" num campo, fotografa, reverte (nao grava)
        card = page.locator('.cr-card', has=page.locator('b.mono:text-is("VET_EST_A1")'))
        card.get_by_role('button', name='Edit', exact=True).click()
        page.wait_for_selector('.cr-ed')
        campo = page.locator('label.fld', has_text='Pergunta').locator('textarea, input').first
        original = campo.input_value()
        campo.fill('Você está a perder clientes todos os dias?')
        page.wait_for_selector('.cr-regra', timeout=10000)
        time.sleep(1.2)
        page.locator('.cr-filtro').scroll_into_view_if_needed()
        page.screenshot(path=os.path.join(QA, '62-editor.png'))
        print('bloqueado:', page.locator('button.btn.pri', has_text='Export PNG').is_disabled())
        campo.fill(original)  # reverte; nunca se carregou em Save
        time.sleep(0.8)
        print('revertido:', campo.input_value() == original)
        browser.close()
finally:
    proc.terminate()
    try:
        proc.wait(10)
    except Exception:
        proc.kill()
