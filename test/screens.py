"""End-to-end check in a phone-sized browser, using real Arena screenshots.
   python3 test/screens.py                                          the ones in test/fixtures
   python3 test/screens.py deck.png event.png expected.json [outdir]  your own
Runs twice: without the card-name lookup (offline), then with it, using a stand-in name list that includes near misses.
Nothing outside this computer is contacted."""
import json, sys, threading, functools, http.server, pathlib, time
from playwright.sync_api import sync_playwright
fx = pathlib.Path(__file__).parent / 'fixtures'
deck, event, exp = sys.argv[1:4] if len(sys.argv) > 3 else [str(fx / f) for f in ('deck.png', 'event.png', 'expected.json')]
out = pathlib.Path(sys.argv[4] if len(sys.argv) > 4 else 'test-output'); out.mkdir(parents=True, exist_ok=True)
E = json.load(open(exp)); root = pathlib.Path(__file__).parent.parent / 'docs'
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
DECOYS = ['Dalkovan Encampment', 'Salt Road Skirmish', 'Mardu Monument', 'Mardu Siegebreaker', 'Shock', 'Shocking Sharpshooter', 'War Report', 'Summit Sentinel', 'Reigning Monarch', 'Plainswalker', 'Bearer of Silence', 'Rally the Ranks']
bad = 0
def check(what, got, want):
    global bad; ok = got == want; bad += not ok; print('ok  ' if ok else 'FAIL', what, '' if ok else f'got {got!r} want {want!r}')
with sync_playwright() as p:
    b = p.chromium.launch(channel='chrome')
    for mode in ('offline', 'lookup'):
        print('---', mode)
        c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True, color_scheme='dark' if mode == 'lookup' else 'light')
        def route(r):
            u = r.request.url; cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
            if u.startswith('http://127.0.0.1') or u.startswith('blob:') or u.startswith('data:'): return r.continue_()
            if mode == 'lookup' and 'card-names' in u: return r.fulfill(json={'data': DECOYS + [x['name'] + (' // Flush Out' if 'Stormshriek' in x['name'] else '') for x in E['deck']]}, headers=cors)
            if mode == 'lookup' and u.endswith('/sets'): return r.fulfill(json={'data': [{'name': n, 'set_type': 'expansion'} for n in ('Khans of Tarkir', 'Dragons of Tarkir', 'Tarkir: Dragonstorm')]}, headers=cors)
            return r.abort()
        c.route('**/*', route); g = c.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e)))
        g.goto(f'http://127.0.0.1:{srv.server_port}/'); g.screenshot(path=str(out / f'{mode}-1-empty.png'))
        g.click('#add'); t = time.time(); g.set_input_files('#pick', [deck, event])
        g.wait_for_function("!document.getElementById('pick').disabled", timeout=180000); print('     read in %.1fs:' % (time.time() - t), g.inner_text('#read'))
        for k in ('set', 'format'): check(k, g.input_value('#f-' + k), E[k])
        check('wins', g.input_value('#f-wins'), str(E['wins'])); check('losses', g.input_value('#f-losses'), str(E['losses']))
        check('colours', ''.join(x for x in 'WUBRG' if g.is_checked('#c-' + x)), E['colours'])
        got = {m['name']: m['n'] for m in g.evaluate("Core.parseDeck(document.getElementById('f-deck').value)")}; want = {x['name']: x['n'] for x in E['deck']}
        if mode == 'lookup': check('deck', got, want)
        else: print('     deck offline: %d of %d names exact,' % (len(set(got) & set(want)), len(want)), 'misread:', sorted(set(got) ^ set(want))); check('deck size', sum(got.values()), sum(want.values())); check('at least 22 names exact offline', len(set(got) & set(want)) >= min(22, len(want)), True)
        g.screenshot(path=str(out / f'{mode}-2-form.png'), full_page=True)
        g.click('#saveBtn'); g.wait_for_selector('.run'); check('home record', g.inner_text('#wl'), f"{E['wins']}–{E['losses']}")
        g.click('#add'); g.fill('#f-set', 'Second'); g.click('#saveBtn'); g.wait_for_function("document.querySelectorAll('.run').length === 2"); g.reload(); check('a second draft is kept beside the first', g.locator('.run').count(), 2)
        g.locator('.run > button', has_text='Second').click(); g.click('text=Delete'); g.wait_for_function("document.querySelectorAll('.run').length === 1")
        g.click('text=Won a game'); check('after a win', g.inner_text('#wl'), f"{E['wins']+1}–{E['losses']}"); g.click('#toast button'); check('undo', g.inner_text('#wl'), f"{E['wins']}–{E['losses']}")
        g.evaluate("localStorage.setItem('arena-draft-log-v1', JSON.stringify(JSON.parse(localStorage.getItem('arena-draft-log-v1')).map(({ id, ...d }) => d)))"); g.reload(); a = g.evaluate("JSON.parse(localStorage.getItem('arena-draft-log-v1'))[0].id"); g.reload(); check('a draft from the first version gets a lasting id', bool(a) and a == g.evaluate("JSON.parse(localStorage.getItem('arena-draft-log-v1'))[0].id"), True)
        g.reload(); check('kept after reload', g.inner_text('#wl'), f"{E['wins']}–{E['losses']}")
        with g.expect_download() as d: g.click('#backup')
        f = out / 'backup.json'; d.value.save_as(f)
        g.click('.run > button'); g.screenshot(path=str(out / f'{mode}-3-home.png'), full_page=True)
        g.click('text=Delete'); check('deleted', g.locator('.run').count(), 0)
        g.set_input_files('#restore', str(f)); g.wait_for_selector('.run'); check('restored', g.inner_text('#wl'), f"{E['wins']}–{E['losses']}")
        check('fits the screen', g.evaluate('document.documentElement.scrollWidth <= innerWidth'), True); check('page errors', errs, []); c.close()
    b.close()
print('FAILED' if bad else 'ALL PASSED'); sys.exit(bool(bad))
