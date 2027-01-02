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
E = json.load(open(exp)); root = pathlib.Path(__file__).parent.parent / 'dist'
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
        c.route('**/*', route); g = c.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('console', lambda m: 'Content Security Policy' in m.text and errs.append(m.text))
        g.goto(f'http://127.0.0.1:{srv.server_port}/'); g.screenshot(path=str(out / f'{mode}-1-empty.png'))
        g.click('#add'); t = time.time(); g.set_input_files('#pick', [deck, event])
        g.wait_for_function("() => !document.getElementById('pick').disabled", timeout=180000); print('     read in %.1fs:' % (time.time() - t), g.inner_text('#read'))
        for k in ('set', 'format'): check(k, g.input_value('#f-' + k), E[k])
        check('wins', g.input_value('#f-wins'), str(E['wins'])); check('losses', g.input_value('#f-losses'), str(E['losses']))
        check('colours', ''.join(x for x in 'WUBRG' if g.is_checked('#c-' + x)), E['colours'])
        got = {m['name']: m['n'] for m in g.evaluate("Core.parseDeck(document.getElementById('f-deck').value)")}; want = {x['name']: x['n'] for x in E['deck']}
        if mode == 'lookup': check('deck', got, want)
        else: print('     deck offline: %d of %d names exact,' % (len(set(got) & set(want)), len(want)), 'misread:', sorted(set(got) ^ set(want))); check('deck size', sum(got.values()), sum(want.values())); check('at least 22 names exact offline', len(set(got) & set(want)) >= min(22, len(want)), True)
        g.screenshot(path=str(out / f'{mode}-2-form.png'), full_page=True)
        g.click('#saveBtn'); g.wait_for_selector('.run'); check('home record', g.inner_text('#wl'), f"{E['wins']}–{E['losses']}")
        g.click('#add'); g.fill('#f-set', 'Second'); g.click('#saveBtn'); g.wait_for_function("() => document.querySelectorAll('.run').length === 2"); g.reload(); check('a second draft is kept beside the first', g.locator('.run').count(), 2)
        g.locator('.run > button', has_text='Second').click(); g.click('text=Delete'); g.wait_for_function("() => document.querySelectorAll('.run').length === 1")
        g.click('text=Won a game'); check('after a win', g.inner_text('#wl'), f"{E['wins']+1}–{E['losses']}"); g.click('#toast button'); check('undo', g.inner_text('#wl'), f"{E['wins']}–{E['losses']}")
        g.evaluate("localStorage.setItem('arena-draft-log-v1', JSON.stringify(JSON.parse(localStorage.getItem('arena-draft-log-v1')).map(({ id, ...d }) => d)))"); g.reload(); a = g.evaluate("JSON.parse(localStorage.getItem('arena-draft-log-v1'))[0].id"); g.reload(); check('a draft from the first version gets a lasting id', bool(a) and a == g.evaluate("JSON.parse(localStorage.getItem('arena-draft-log-v1'))[0].id"), True)
        g.reload(); check('kept after reload', g.inner_text('#wl'), f"{E['wins']}–{E['losses']}")
        with g.expect_download() as d: g.click('#backup')
        f = out / 'backup.json'; d.value.save_as(f)
        g.click('.run > button'); g.screenshot(path=str(out / f'{mode}-3-home.png'), full_page=True)
        g.click('text=Delete'); check('deleted', g.locator('.run').count(), 0)
        g.set_input_files('#restore', str(f)); g.wait_for_selector('.run'); check('restored', g.inner_text('#wl'), f"{E['wins']}–{E['losses']}")
        check('fits the screen', g.evaluate('document.documentElement.scrollWidth <= innerWidth'), True); check('page errors', errs, []); c.close()
    print('--- a later screenshot, and pasting')
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True); c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=f'http://127.0.0.1:{srv.server_port}'); c.route('**/*', lambda r: r.continue_() if r.request.url.startswith(('http://127.0.0.1', 'blob:')) else r.abort()); g = c.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('console', lambda m: 'Content Security Policy' in m.text and errs.append(m.text))
    early = dict(id='early', date='2026-12-30', set=E['set'], format=E['format'], colours=['W', 'R'], wins=E['wins'] - 2, losses=0, notes='Keep me', deck=E['deck'])
    g.goto(f'http://127.0.0.1:{srv.server_port}/'); g.evaluate("d => localStorage.setItem('arena-draft-log-v1', JSON.stringify(d))", [early]); g.reload()
    done = lambda: g.wait_for_function("() => !document.getElementById('pick').disabled && document.getElementById('read').textContent.startsWith('Read')", timeout=120000)
    g.click('#add'); box = lambda q: g.evaluate("q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.width, r.height, r.top] }", q); check('date and format boxes match', box('#f-date'), box('#f-format'))
    g.set_input_files('#pick', [event]); done(); check('asks about the draft in progress', g.is_visible('#which'), True); g.screenshot(path=str(out / 'later-1-ask.png'))
    g.click('#which button >> nth=0'); check('updates it', (g.input_value('#f-wins'), g.input_value('#f-losses'), g.input_value('#f-date'), g.input_value('#f-notes')), (str(E['wins']), str(E['losses']), '2026-12-30', 'Keep me')); check('keeps its colours', [x for x in 'WUBRG' if g.is_checked('#c-' + x)], ['W', 'R'])
    g.click('#saveBtn'); g.wait_for_selector('.run'); check('still one draft', (g.locator('.run').count(), g.inner_text('#wl')), (1, f"{E['wins']}–{E['losses']}"))
    g.click('#add'); g.evaluate("async b => navigator.clipboard.write([new ClipboardItem({ 'image/png': await (await fetch('data:image/png;base64,' + b).catch(() => 0) || new Response(Uint8Array.from(atob(b), c => c.charCodeAt(0)), { headers: { 'Content-Type': 'image/png' } })).blob() })])", __import__('base64').b64encode(open(event, 'rb').read()).decode()); errs.clear()
    g.click('#paste'); done(); check('a pasted screenshot is read', (g.input_value('#f-set'), g.input_value('#f-wins')), (E['set'], str(E['wins']))); g.click('#which button >> nth=-1'); g.click('#saveBtn'); g.wait_for_function("() => document.querySelectorAll('.run').length === 2"); check('or kept as a new draft', g.locator('.run').count(), 2)
    g.click('#add'); g.evaluate("navigator.clipboard.writeText('hello')"); g.click('#paste'); g.wait_for_function("() => document.getElementById('read').textContent.includes('no picture')"); check('nothing to paste is explained', True, True); check('page errors', errs, []); c.close()
    print('--- statistics')
    c = b.new_context(viewport={'width': 360, 'height': 780}, device_scale_factor=2, is_mobile=True, has_touch=True); c.route('**/*', lambda r: r.continue_() if r.request.url.startswith('http://127.0.0.1') else r.abort()); g = c.new_page(); errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('console', lambda m: 'Content Security Policy' in m.text and errs.append(m.text))
    deck = lambda names: [{'n': 1, 'name': n} for n in names] + [{'n': 8, 'name': 'Plains'}]; base = [f'Common {i}' for i in range(12)]
    data = [dict(id='a', date='2027-01-01', set=E['set'], format='Quick Draft', colours=['W', 'R'], wins=7, losses=1, deck=deck(base + ['Strong Card'])), dict(id='b', date='2027-01-02', set=E['set'], format='Quick Draft', colours=['B', 'R'], wins=1, losses=3, deck=deck(base + ['Weak Card'])), dict(id='c', date='2026-12-01', set='Bloomburrow', format='Sealed', colours=['G'], wins=3, losses=3, deck=deck(['Other Set Card']))]
    g.goto(f'http://127.0.0.1:{srv.server_port}/'); g.evaluate("d => localStorage.setItem('arena-draft-log-v1', JSON.stringify(d))", data); g.reload()
    rows = lambda: [x.replace('\n', ' ') for x in g.locator('#bars > div').all_inner_texts()]
    check('single colours', rows()[0].split()[:2] + [len(rows())], ['Red', '67%', 4]); g.screenshot(path=str(out / 'stats-1-colour.png'), full_page=True)
    g.select_option('#setPick', E['set']); check('colours for one set', len(rows()), 3); g.click('[data-by=cards]')
    check('top ten cards first', (len(rows()), 'Strong Card' in rows()[0], any('Plains' in r for r in rows())), (10, True, False)); g.click('#more'); check('all cards of the set', (len(rows()), 'Weak Card' in rows()[-1], any('Other Set' in r for r in rows())), (14, True, False)); g.screenshot(path=str(out / 'stats-2-cards.png'), full_page=True)
    g.select_option('#setPick', 'Bloomburrow'); check('another set', rows()[0].startswith('1 Other Set Card'), True); check('fits a small phone', g.evaluate('document.documentElement.scrollWidth <= innerWidth'), True); check('page errors', errs, [])
    run = [(7, 2), (2, 3), (4, 3), (1, 3), (7, 1), (5, 3), (3, 3), (7, 2), (6, 3), (7, 0)]
    g.evaluate("d => localStorage.setItem('arena-draft-log-v1', JSON.stringify(d))", [dict(id=f'p{i}', date=f'2026-12-{i+10}', set=E['set'], format='Quick Draft', colours=['W', 'R'], wins=w, losses=l, finished=True, deck=[]) for i, (w, l) in enumerate(run)]); g.reload()
    check('progress figures', g.locator('#tiles dd').all_inner_texts(), ['72%', '4 of 10', '4.9']); box = g.locator('#plot').bounding_box(); g.mouse.click(box['x'] + 40, box['y'] + 60); check('tap a point', 'Boros went 7–2. 78% over 1 draft' in g.inner_text('#tip'), True); g.keyboard.press('Tab'); g.focus('#plot'); g.keyboard.press('ArrowRight'); check('arrow keys', 'went 2–3' in g.inner_text('#tip'), True); g.screenshot(path=str(out / 'stats-3-progress.png'), full_page=True)
    g.emulate_media(color_scheme='dark'); g.screenshot(path=str(out / 'stats-4-progress-dark.png'), full_page=True); check('still fits', g.evaluate('document.documentElement.scrollWidth <= innerWidth'), True); check('page errors', errs, [])
    b.close()
print('FAILED' if bad else 'ALL PASSED'); sys.exit(bool(bad))
