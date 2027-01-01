// Keeps the draft log in one file in the user's own Google Drive. There is no server in between.
// The drive.file permission only reaches files this app created, never the rest of the Drive.
{
  const C = globalThis.Core, ID = globalThis.CONFIG?.googleClientId || '';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file', NAME = 'Magpick draft log.json', API = 'https://www.googleapis.com/';
  const STATE = 'adl-oauth', TOKEN = 'adl-token';
  const fail = code => { throw { code }; };
  const back = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const read = (s, k) => { try { return JSON.parse(s.getItem(k)); } catch { return null; } };

  // Leaves the page for Google, which comes back with the token after the #.
  function signIn(email) {
    const state = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(STATE, JSON.stringify({ state, at: Date.now() }));
    const q = new URLSearchParams({ client_id: ID, redirect_uri: back(), response_type: 'token', scope: SCOPE, state });
    if (email) q.set('login_hint', email);
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + q);
  }
  // Call once on load. null: an ordinary visit. Otherwise 'ok' or the reason it did not work.
  function returned() {
    const q = new URLSearchParams(location.hash.slice(1)); if (!q.has('state')) return null;
    history.replaceState(null, '', location.pathname);
    const want = read(localStorage, STATE); localStorage.removeItem(STATE);
    if (!want) return 'elsewhere'; // came back in a different browser from the one that asked
    if (want.state !== q.get('state') || Date.now() - want.at > 36e5) return 'mismatch';
    if (!q.get('access_token')) return 'declined';
    if (!(q.get('scope') || '').split(' ').includes(SCOPE)) return 'noscope';
    sessionStorage.setItem(TOKEN, JSON.stringify({ token: q.get('access_token'), until: Date.now() + (Number(q.get('expires_in')) - 60) * 1000 }));
    return 'ok';
  }
  const token = () => { const t = read(sessionStorage, TOKEN); return t && t.until > Date.now() ? t.token : null; };
  const signOut = () => sessionStorage.removeItem(TOKEN);

  async function call(path, options = {}) {
    const t = token(); if (!t) fail('signin');
    let r; try { r = await fetch(API + path, { ...options, headers: { ...options.headers, Authorization: 'Bearer ' + t }, signal: AbortSignal.timeout(20000) }); } catch { fail('offline'); }
    if (r.status === 401) { signOut(); fail('signin'); }
    if (!r.ok) fail(r.status === 403 ? 'refused' : 'google');
    return r;
  }
  async function find() {
    const q = new URLSearchParams({ q: "appProperties has { key='app' and value='arena-draft-log' } and trashed=false", orderBy: 'createdTime', pageSize: '1', fields: 'files(id)' });
    return (await (await call('drive/v3/files?' + q)).json()).files?.[0]?.id || null;
  }
  // Merges this phone's log with the file, saves the result to the file if it changed, and returns it.
  async function sync(local) {
    const id = await find(); let merged = C.mergeLogs(local, {}), remote = null;
    if (id) {
      const text = await (await call(`drive/v3/files/${id}?alt=media`)).text();
      try { remote = JSON.parse(text); } catch {}
      if (!remote || remote.app !== 'arena-draft-log' || !Array.isArray(remote.drafts)) fail('badfile'); // never overwrite what cannot be read
      merged = C.mergeLogs(local, remote);
    }
    if (!id || !C.sameLog(merged, C.mergeLogs(remote, {}))) {
      const body = JSON.stringify({ app: 'arena-draft-log', version: 2, ...merged }, null, 1);
      if (id) await call(`upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
      else {
        const b = 'adl' + Math.random().toString(36).slice(2), meta = JSON.stringify({ name: NAME, mimeType: 'application/json', appProperties: { app: 'arena-draft-log' } });
        await call('upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b },
          body: `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--` });
      }
    }
    return merged;
  }
  const email = async () => String((await (await call('drive/v3/about?fields=user(emailAddress)')).json()).user?.emailAddress || '');
  globalThis.Drive = { ready: !!ID, signIn, returned, token, signOut, sync, email };
}
