import sys, json, urllib.request
from playwright.sync_api import sync_playwright

TOKEN = sys.argv[1]
PK = sys.argv[2]  # clé privée du compte 0 de ganache

def rpc(method, params=[]):
    req = urllib.request.Request('http://127.0.0.1:8545', data=json.dumps({'jsonrpc':'2.0','id':1,'method':method,'params':params}).encode(), headers={'content-type':'application/json'})
    return json.loads(urllib.request.urlopen(req).read())['result']

def imp(pg):
    pg.click('#connectBtn'); pg.wait_for_timeout(300)
    pg.check('#rem'); pg.fill('#sk', PK); pg.click('#imp'); pg.wait_for_timeout(1200)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 1360, 'height': 900})
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
    pg.goto('http://127.0.0.1:8080/index.html?dev=1#/vault'); pg.wait_for_timeout(1500)
    pg.screenshot(path='/tmp/s1_vault.png')

    pg.click('#connectBtn'); pg.wait_for_timeout(400)
    pg.screenshot(path='/tmp/s0_import.png')
    pg.check('#rem'); pg.fill('#sk', PK); pg.click('#imp'); pg.wait_for_timeout(1200)
    print('header:', pg.inner_text('#connectBtn'))

    pg.goto('http://127.0.0.1:8080/index.html?dev=1#/deploy'); pg.wait_for_timeout(1200)
    pg.click('#dep'); pg.wait_for_timeout(4000)
    print('deploy:', pg.inner_text('#out')[:140].replace('\n',' '))

    pg.goto('http://127.0.0.1:8080/index.html?dev=1#/burn'); pg.wait_for_timeout(1500)
    pg.fill('#amt', '1.5'); pg.check('#ack'); pg.wait_for_timeout(200)
    print('burn btn:', pg.inner_text('#go'))
    pg.click('#go'); pg.wait_for_timeout(3000)
    print('dead native:', int(rpc('eth_getBalance', ['0x000000000000000000000000000000000000dEaD','latest']),16)/1e18)

    pg.click('#tokBtn'); pg.wait_for_timeout(300)
    pg.fill('#tq', TOKEN); pg.wait_for_timeout(1500)
    pg.click('#tl .li'); pg.wait_for_timeout(1500)
    pg.fill('#amt', '25000'); pg.check('#ack'); pg.wait_for_timeout(200)
    pg.screenshot(path='/tmp/s4_burn_token.png')
    pg.click('#go'); pg.wait_for_timeout(5000)
    print('toasts:', [t.inner_text() for t in pg.query_selector_all('.toast')])

    pg.goto('http://127.0.0.1:8080/index.html?dev=1#/lock'); pg.wait_for_timeout(1500)
    pg.click('#tokBtn'); pg.wait_for_timeout(300)
    pg.fill('#tq', 'OCAT'); pg.wait_for_timeout(800)
    pg.click('#tl .li'); pg.wait_for_timeout(1500)
    pg.fill('#amt', '100000'); pg.fill('#label', 'Liquidité'); pg.fill('#durN', '45'); pg.select_option('#durU', 'j'); pg.wait_for_timeout(300)
    print('custom dur:', pg.inner_text('#sumDur'), '|', pg.inner_text('#go'))
    pg.screenshot(path='/tmp/s5a_custom.png')
    pg.click('#durs button[data-p="1"]'); pg.wait_for_timeout(600)
    print('lock btn:', pg.inner_text('#go'))
    pg.screenshot(path='/tmp/s5_lock.png')
    pg.click('#go'); pg.wait_for_timeout(6000)
    print('url after lock:', pg.url, [t.inner_text() for t in pg.query_selector_all('.toast')], errs)
    pg.wait_for_timeout(1500)
    pg.screenshot(path='/tmp/s6_mylocks.png')
    print('mylocks:', pg.inner_text('#app')[:360].replace('\n',' | '))

    rpc('evm_increaseTime', [8*86400]); rpc('evm_mine', [])
    pg.add_init_script("(()=>{const o=Date.now;const off=8*86400*1000;Date.now=()=>o()+off;const D=Date;window.Date=class extends D{constructor(...a){super(...(a.length?a:[o()+off]))}static now(){return o()+off}};})()")
    pg.reload(); pg.wait_for_timeout(2500)
    pg.click('[data-w="0"]'); pg.wait_for_timeout(4000)
    pg.wait_for_timeout(1500); print('after withdraw:', pg.inner_text('#app')[:200].replace('\n',' | '))

    pg.goto(f'http://127.0.0.1:8080/index.html?dev=1#/explorer/{TOKEN}'); pg.wait_for_timeout(2500)
    pg.screenshot(path='/tmp/s7_explorer.png', full_page=True)
    print('explorer:', pg.inner_text('#tokInfo')[:200].replace('\n',' | '))
    pg.goto('http://127.0.0.1:8080/index.html?dev=1#/vault'); pg.wait_for_timeout(2500)
    print('vault:', pg.inner_text('#app')[:260].replace('\n',' | '))

    m = b.new_page(viewport={'width': 390, 'height': 844})
    m.goto('http://127.0.0.1:8080/index.html?dev=1#/burn'); m.wait_for_timeout(1500)
    m.screenshot(path='/tmp/s9_mobile.png')
    print('ERRORS:', errs)
    b.close()
