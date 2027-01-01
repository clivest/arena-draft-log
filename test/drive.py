"""Google Drive syncing, in real browsers against a stand-in for Google. Nothing outside this computer is contacted."""
import functools, http.server, json, pathlib, re, sys, threading, urllib.parse as U
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).parent.parent / 'docs'; out = pathlib.Path('test-output'); out.mkdir(exist_ok=True)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
HOME = f'http://127.0.0.1:{srv.server_port}/'; SCOPE = 'https://www.googleapis.com/auth/drive.file'
bad = 0
def check(what, got, want=True):
    global bad; ok = got == want; bad += not ok; print('ok  ' if ok else 'FAIL', what, '' if ok else f'got {got!r} want {want!r}')

class Google:
    file = None; token = 'tok1'; writes = 0; asked = []; mode = 'grant'; down = False
    def signin(self, route):
        q = dict(U.parse_qsl(U.urlparse(route.request.url).query)); self.asked.append(q); state = q['state'] if self.mode != 'forged' else 'x' * 32
        r = {'error': 'access_denied', 'state': state} if self.mode == 'deny' else {'access_token': self.token, 'expires_in': '3599', 'token_type': 'Bearer', 'state': state, 'scope': SCOPE if self.mode != 'noscope' else 'openid'}
        route.fulfill(content_type='text/html', body=f'<script>location.replace({json.dumps(q["redirect_uri"] + "#" + U.urlencode(r))})</script>')
    def api(self, route):
        rq = route.request; cors = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*'}
        if self.down: return route.abort()
        if rq.method == 'OPTIONS': return route.fulfill(status=204, headers=cors)
        if rq.headers.get('authorization') != 'Bearer ' + self.token: return route.fulfill(status=401, json={}, headers=cors)
        p = U.urlparse(rq.url).path
        if p.endswith('/about'): return route.fulfill(json={'user': {'emailAddress': 'me@example.com'}}, headers=cors)
        if rq.method == 'GET' and p.endswith('/files'): return route.fulfill(json={'files': [{'id': 'F1'}] if self.file is not None else []}, headers=cors)
        if rq.method == 'GET': return route.fulfill(body=self.file, content_type='application/json', headers=cors)
        self.writes += 1; body = rq.post_data
        if rq.method == 'POST':
            b = re.search('boundary=(.+)', rq.headers['content-type']).group(1); parts = body.split('--' + b); meta = json.loads(parts[1].split('\r\n\r\n', 1)[1]); check('file is named and tagged', (meta['name'], meta['appProperties']), ('Magpick draft log.json', {'app': 'arena-draft-log'})); body = parts[2].split('\r\n\r\n', 1)[1]
        json.loads(body); self.file = body; route.fulfill(json={'id': 'F1'}, headers=cors)
    def drafts(self): return {d['set']: (d['wins'], d['losses']) for d in json.loads(self.file)['drafts']}

def phone(b, g, client='test.apps.googleusercontent.com'):
    c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True); errs = []
    def route(r):
        u = r.request.url
        if u.endswith('/config.js'): return r.fulfill(content_type='text/javascript', body=f"globalThis.CONFIG={{googleClientId:'{client}'}}")
        if u.startswith(HOME) or u.startswith('blob:'): return r.continue_()
        if 'accounts.google.com/o/oauth2' in u: return g.signin(r)
        if 'www.googleapis.com' in u: return g.api(r)
        r.abort()
    c.route('**/*', route); p = c.new_page(); p.on('pageerror', lambda e: errs.append(str(e))); p.on('console', lambda m: 'Content Security Policy' in m.text and errs.append(m.text)); p.errs = errs; p.goto(HOME); return p
def add(p, name, w, l):
    p.click('#add'); p.fill('#f-set', name); p.fill('#f-wins', str(w)); p.fill('#f-losses', str(l)); p.click('#saveBtn'); p.wait_for_selector('#home:not([hidden])')
def settled(p, text='Saved in Google Drive'): p.wait_for_function('t=>document.getElementById("driveText").textContent.includes(t)', arg=text, timeout=8000)
def shown(p): return sorted(p.locator('.run .sub').all_inner_texts()).__len__(), p.inner_text('#wl')

with sync_playwright() as pw:
    b = pw.chromium.launch(channel='chrome'); g = Google()
    off = phone(b, g, ''); check('hidden without a client ID', off.is_visible('#drive'), False)
    A = phone(b, g); add(A, 'Alpha', 4, 1); check('nothing sent before connecting', g.writes, 0); A.screenshot(path=str(out / 'drive-1-before.png'), full_page=True)
    A.click('#driveGo'); settled(A); q = g.asked[0]
    check('asks only for its own files', (q['scope'], q['response_type'], q['redirect_uri']), (SCOPE, 'token', HOME)); check('first draft in Drive', g.drafts(), {'Alpha': (4, 1)})
    check('token removed from the address', A.evaluate('location.hash'), ''); check('token not kept for good', A.evaluate('JSON.stringify(localStorage).includes("tok1")'), False)
    check('shows the account', 'me@example.com' in A.inner_text('#driveText')); A.screenshot(path=str(out / 'drive-2-saved.png'), full_page=True)
    n = g.writes; A.click('text=Won a game'); A.wait_for_timeout(300); settled(A); check('a win goes to Drive by itself', (g.drafts(), g.writes), ({'Alpha': (5, 1)}, n + 1))
    n = g.writes; A.click('#driveGo'); A.wait_for_timeout(300); settled(A); check('no write when nothing changed', g.writes, n)

    B = phone(b, g); check('new phone starts empty', shown(B)[0], 0); B.click('#driveGo'); settled(B); check('new phone gets the log back', shown(B), (1, '5–1'))
    add(B, 'Beta', 2, 3); B.wait_for_timeout(300); settled(B); add(A, 'Gamma', 7, 0); A.wait_for_timeout(300); settled(A)
    check('both phones merge', g.drafts(), {'Alpha': (5, 1), 'Beta': (2, 3), 'Gamma': (7, 0)}); check('first phone sees the second one\'s draft', shown(A)[0], 3)
    A.locator('.run > button', has_text='Beta').click(); A.click('text=Delete'); A.wait_for_timeout(300); settled(A); B.click('#driveGo'); B.wait_for_timeout(300); settled(B)
    check('a deletion stays deleted', (sorted(g.drafts()), shown(B)[0]), (['Alpha', 'Gamma'], 2))
    A.click('text=Won a game'); A.click('#toast button'); A.wait_for_timeout(400); settled(A); check('undo reaches Drive', g.drafts()['Alpha'], (5, 1))

    g.token = 'tok2'; add(A, 'Delta', 3, 3); settled(A, 'not in Google Drive yet'); check('expired sign-in: saved on the phone, and flagged', (shown(A)[0], A.evaluate('document.getElementById("drive").classList.contains("due")')), (3, True)); A.screenshot(path=str(out / 'drive-3-due.png'), full_page=True)
    A.reload(); check('still flagged after reopening', 'not in Google Drive yet' in A.inner_text('#driveText')); A.click('#driveGo'); settled(A); check('one tap catches up', 'Delta' in g.drafts()); check('goes straight to the right account', g.asked[-1].get('login_hint'), 'me@example.com')
    g.down = True; add(A, 'Echo', 1, 3); settled(A, 'could not be reached'); g.down = False; A.click('#driveGo'); settled(A); check('offline draft sent later', 'Echo' in g.drafts())
    good = g.file; g.file = '{"oops'; n = g.writes; A.click('#driveGo'); settled(A, 'left alone'); check('a damaged file is not overwritten', (g.writes, g.file), (n, '{"oops')); g.file = good
    for mode, text in (('deny', 'was not connected'), ('noscope', 'box ticked'), ('forged', 'had expired')):
        g.mode = mode; C = phone(b, g); C.click('#driveGo'); C.wait_for_function('t=>document.getElementById("msg").textContent.includes(t)', arg=text, timeout=8000); check(f'{mode}: explained, not connected', C.evaluate('sessionStorage.length + (localStorage.getItem("adl-drive") ? 1 : 0)'), 0)
    g.mode = 'grant'; C = phone(b, g); C.goto('about:blank'); C.goto(HOME + '#state=abc&access_token=evil&expires_in=3599&scope=' + U.quote(SCOPE)); C.wait_for_timeout(200); check('a link cannot sign you in to someone else\'s Drive', (C.evaluate('sessionStorage.length'), C.evaluate('location.hash')), (0, ''))
    A.click('#driveOff'); check('disconnect keeps the drafts', (shown(A)[0], A.inner_text('#driveGo')), (4, 'Connect Google Drive')); check('fits the screen', A.evaluate('document.documentElement.scrollWidth <= innerWidth')); check('page errors', A.errs + B.errs, [])
    b.close()
print('FAILED' if bad else 'ALL PASSED'); sys.exit(bool(bad))
