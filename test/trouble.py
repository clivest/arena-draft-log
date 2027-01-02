"""Things going wrong: old backups, impatient taps and damaged data. Nothing outside this computer is contacted."""
import json, sys, threading, functools, http.server, pathlib
from playwright.sync_api import sync_playwright

here = pathlib.Path(__file__).parent
deck, event = (str(here / 'fixtures' / name) for name in ('deck.png', 'event.png'))
KEY = 'arena-draft-log-v1'
bad = 0


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(here.parent / 'dist')))
threading.Thread(target=server.serve_forever, daemon=True).start()
HOME = f'http://127.0.0.1:{server.server_port}/'


def check(what, got, want=True):
    global bad
    ok = got == want
    bad += not ok
    print('ok  ' if ok else 'FAIL', what, '' if ok else f'got {got!r} want {want!r}')


def draft(**changes):
    return dict(id='a', date='2026-12-30', set='Foundations', format='Quick Draft', colours=['W'], wins=2, losses=0,
                finished=False, deck=[], notes='', created=1, updated=1000) | changes


def open_app(browser, stored=None):
    context = browser.new_context(viewport={'width': 390, 'height': 844})
    context.route('**/*', lambda r: r.continue_() if r.request.url.startswith((HOME, 'blob:')) else r.abort())
    page = context.new_page()
    page.goto(HOME)
    if stored is not None:
        page.evaluate('([k, v]) => localStorage.setItem(k, v)', [KEY, stored if isinstance(stored, str) else json.dumps(stored)])
        page.reload()
    return page


def saved(page, key=KEY):
    return json.loads(page.evaluate('k => localStorage.getItem(k)', key) or '[]')


def restore(page, drafts):
    data = json.dumps({'app': 'arena-draft-log', 'version': 1, 'drafts': drafts}).encode()
    page.set_input_files('#restore', {'name': 'backup.json', 'mimeType': 'application/json', 'buffer': data})
    page.wait_for_selector('#toast:not([hidden])')
    return page.inner_text('#toast span')


with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome')

    page = open_app(browser, [draft(wins=6, losses=2, notes='newer', updated=5000)])
    told = restore(page, [draft(), draft(id='lost', wins=7)])
    check('an old backup keeps newer drafts', {d['id']: d['wins'] for d in saved(page)}, {'a': 6, 'lost': 7})
    check('and says so', told, '1 draft restored. 1 already here and up to date')
    page.click('.run > button >> nth=0')
    page.click('text=Delete')
    page.wait_for_function("() => document.querySelectorAll('.run').length === 1")
    page.reload()
    restore(page, [draft(), draft(id='lost', wins=7)])
    check('a deleted draft can be restored', page.locator('.run').count(), 2)

    page = open_app(browser)
    page.click('#add')
    page.set_input_files('#pick', [deck, event])
    check('cannot save while reading', page.is_disabled('#saveBtn'))
    page.focus('#f-set')
    page.keyboard.press('Enter')
    check('not with the keyboard either', saved(page), [])
    page.click('#cancel')
    page.click('#add')
    check('cancelling frees the buttons', (page.inner_text('#pickText'), page.is_disabled('#pick'), page.is_disabled('#saveBtn')), ('Choose screenshots', False, False))
    page.set_input_files('#pick', [event])
    page.wait_for_function("() => !document.getElementById('pick').disabled", timeout=60000)
    check('and the next reading is its own', (page.input_value('#f-wins'), page.input_value('#f-losses'), page.input_value('#f-deck')), ('4', '1', ''))

    for broken in ('{broken', '{"not": "a list"}', 'null'):
        page = open_app(browser, broken)
        check(f'damaged data is explained: {broken}', 'damaged' in page.inner_text('#msg'))
        check('and kept aside', page.evaluate('k => localStorage.getItem(k)', KEY + '-damaged'), broken)
        restore(page, [draft()])
        check('and the app still works', len(saved(page)), 1)

    page = open_app(browser)
    page.click('#add')
    page.fill('#f-deck', 'Deck\n17 Plains\n23 Shock\n\nSideboard\n5 Opt')
    check('the sideboard is not counted', page.inner_text('#size'), '40 cards')
    browser.close()

print('FAILED' if bad else 'ALL PASSED')
sys.exit(bool(bad))
