{
  const C = globalThis.Core, $ = id => document.getElementById(id);
  const inClaude = !!(window.claude && window.claude.use);
  const PIPS = { W: '#f7efc9', U: '#8ec9ee', B: '#b3a6ad', R: '#f0957a', G: '#8fcf9c' };
  let drafts = [], store = null, by = 'colours', openId = null, editing = null, reading = null, names = [], sets = C.SETS, sample = null, busy = false;

  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
  const show = (id, text) => { $(id).textContent = text || ''; $(id).hidden = !text; };
  let toastT;
  function toast(text, action, fn) {
    const [s, b] = $('toast').children; s.textContent = text; b.hidden = !action; b.textContent = action || '';
    b.onclick = () => { $('toast').hidden = true; fn(); };
    $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 7000);
  }

  // ---- storage: this browser on a normal page, the artifact's database inside Claude
  const KEY = 'arena-draft-log-v1';
  function localStore(onChange) {
    const load = () => JSON.parse(localStorage.getItem(KEY) || '[]').map(C.clean);
    const write = list => { localStorage.setItem(KEY, JSON.stringify(list)); onChange(list); };
    addEventListener('storage', e => { if (e.key === KEY) onChange(load()); });
    onChange(load());
    return { put: async d => write([...load().filter(x => x.id !== d.id), d]), remove: async id => write(load().filter(x => x.id !== id)) };
  }
  async function claudeStore(onChange) {
    const db = await window.claude.use('db'); if (!db) return null;
    const t = setTimeout(() => show('msg', 'Your drafts are taking a while to load. They will appear here when they do.'), 10000);
    db.collection('drafts').onSnapshot(s => {
      if (!s.metadata.fromCache) { clearTimeout(t); show('msg'); }
      onChange(s.docs.map(x => C.clean({ ...x.data(), id: x.id })));
    }, () => { clearTimeout(t); show('msg', 'Your drafts could not be loaded. Close this page and open it again.'); });
    return { put: d => db.doc('drafts/' + d.id).set(d), remove: id => db.doc('drafts/' + id).delete() };
  }
  async function save(d) {
    try { await store.put(C.clean(d)); return true; }
    catch { toast('That did not save. Please try again.'); return false; }
  }

  // ---- home
  function pips(d) {
    const [W, L] = C.ENDS[d.format] || [d.wins, d.losses], p = el('div', { className: 'pips' });
    p.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < Math.max(W, d.wins); i++) p.append(el('i', { className: i < d.wins ? 'w' : '' }));
    p.append(el('i', { className: 'gap' }));
    for (let i = 0; i < Math.max(L, d.losses); i++) p.append(el('i', { className: i < d.losses ? 'l' : 'x' }));
    return p;
  }
  const day = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }); };
  function bump(d, w, l) {
    const n = { ...d, wins: d.wins + w, losses: d.losses + l }; n.finished = C.isOver(n.format, n.wins, n.losses);
    save(n).then(ok => ok && toast(`Now ${n.wins}–${n.losses}`, 'Undo', () => save(d)));
  }
  function run(d) {
    const open = openId === d.id, r = el('article', { className: 'run' });
    const b = el('button', { type: 'button', onclick: () => { openId = open ? null : d.id; list(); } },
      el('h3', { textContent: C.colourName(d.colours) }), el('span', { className: 'rec', textContent: `${d.wins}–${d.losses}` }),
      el('span', { className: 'sub', textContent: [d.set, d.format, day(d.date), d.finished ? '' : 'in progress'].filter(Boolean).join(' · ') }));
    b.setAttribute('aria-expanded', open); r.append(b, pips(d));
    if (!d.finished) r.append(el('div', { className: 'acts' }, el('button', { textContent: 'Won a game', onclick: () => bump(d, 1, 0) }), el('button', { textContent: 'Lost a game', onclick: () => bump(d, 0, 1) })));
    if (open) {
      if (d.deck.length) r.append(el('ul', { className: 'deck' }, ...d.deck.map(c => el('li', {}, el('b', { textContent: c.n }), c.name))));
      if (d.notes) r.append(el('p', { className: 'notes', textContent: d.notes }));
      r.append(el('div', { className: 'acts' }, el('button', { textContent: 'Edit', onclick: () => form(d) }),
        d.deck.length ? el('button', { textContent: 'Copy deck', onclick: () => copy('Deck\n' + C.deckText(d.deck), 'Deck copied') }) : null,
        el('button', { textContent: 'Delete', onclick: async () => { try { await store.remove(d.id); toast('Draft deleted', 'Undo', () => save(d)); } catch { toast('That did not delete. Please try again.'); } } })));
    }
    return r;
  }
  function list() {
    const s = C.summary(drafts);
    $('rate').replaceChildren(s.rate == null ? '–' : String(s.rate), s.rate == null ? '' : el('small', { textContent: '%' }));
    $('wl').textContent = `${s.wins}–${s.losses}`;
    $('count').textContent = s.drafts ? `${s.drafts} ${s.drafts === 1 ? 'draft' : 'drafts'}` : 'No drafts yet';
    $('stats').hidden = $('listHead').hidden = !s.drafts; $('empty').hidden = !!s.drafts || !store;
    $('bars').replaceChildren(...C.groups(drafts, by).map(g => {
      const i = el('i'); i.style.setProperty('--w', (g.rate || 0) + '%');
      return el('div', { className: 'bar' }, el('span', { textContent: g.name }), el('span', {}, el('b', { textContent: g.rate == null ? '–' : g.rate + '%' }), `  ${g.wins}–${g.losses}`), i);
    }));
    $('list').replaceChildren(...[...drafts].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created).map(run));
    $('sets').replaceChildren(...[...new Set([...drafts.map(d => d.set).filter(Boolean), ...sets])].map(value => el('option', { value })));
  }
  $('by').onclick = e => { const b = e.target.closest('button'); if (!b) return; by = b.dataset.by; for (const x of $('by').children) x.setAttribute('aria-pressed', x === b); list(); };

  // ---- form
  $('f-format').append(...C.FORMATS.map(f => el('option', { textContent: f })));
  $('cols').append(...C.COLOURS.map((c, i) => { const l = el('label', {}, el('input', { type: 'checkbox', id: 'c-' + c }), c); l.style.setProperty('--c', PIPS[c]); l.firstChild.setAttribute('aria-label', ['White', 'Blue', 'Black', 'Red', 'Green'][i]); return l; }));
  const F = k => $('f-' + k);
  const values = () => ({ set: F('set').value.trim(), format: F('format').value, date: F('date').value, wins: +F('wins').value, losses: +F('losses').value, finished: F('finished').checked, colours: C.COLOURS.filter(c => $('c-' + c).checked), deckText: F('deck').value, notes: F('notes').value });
  function fill(v) {
    for (const k of ['set', 'format', 'date', 'wins', 'losses', 'notes']) if (v[k] != null) F(k).value = v[k];
    if (v.finished != null) F('finished').checked = v.finished;
    if (v.colours) for (const c of C.COLOURS) $('c-' + c).checked = v.colours.includes(c);
    if (v.deckText != null) F('deck').value = v.deckText;
    size();
  }
  function size() { const n = C.deckSize(C.parseDeck(F('deck').value)), bad = n > 0 && n !== 40; $('size').textContent = n ? (bad ? `${n} cards, usually 40` : '40 cards') : ''; $('size').className = bad ? 'bad' : ''; }
  const over = () => { F('finished').checked = C.isOver(F('format').value, +F('wins').value, +F('losses').value); };
  F('deck').oninput = size; F('wins').oninput = F('losses').oninput = F('format').onchange = over;
  document.querySelectorAll('[data-step]').forEach(b => b.onclick = () => { const [k, n] = b.dataset.step.split(','); F(k).value = Math.min(99, Math.max(0, (+F(k).value || 0) + +n)); over(); });
  function form(d) {
    editing = d || null; $('formTitle').textContent = d ? 'Edit draft' : 'Add a draft';
    fill(d ? { ...d, deckText: C.deckText(d.deck) } : { set: '', format: 'Quick Draft', date: C.today(), wins: 0, losses: 0, notes: '', finished: false, colours: [], deckText: '' });
    show('read'); $('pick').value = ''; $('home').hidden = true; $('edit').hidden = false; $('toast').hidden = true; scrollTo(0, 0);
  }
  function home() { reading?.abort(); reading = null; $('edit').hidden = true; $('home').hidden = false; scrollTo(0, 0); }
  $('add').onclick = () => form(); $('cancel').onclick = home;
  $('form').onsubmit = async e => {
    e.preventDefault(); if (busy) return;
    if (!store) return toast('Saving is not available here.');
    busy = true; $('saveBtn').disabled = true; const v = values();
    const d = C.clean({ ...(editing || {}), ...v, deck: C.parseDeck(v.deckText) });
    if (await save(d)) { openId = d.id; home(); list(); toast('Draft saved'); }
    busy = false; $('saveBtn').disabled = false;
  };

  // ---- screenshots
  const WHY = { portrait: 'Those do not look like full, sideways Arena screenshots. Please use uncropped ones.', not_granted: 'Claude was not allowed to read screenshots, so please fill in the form by hand.', rate_limited: 'Claude is busy or you have reached a usage limit. Try again later, or fill in the form by hand.', image_rejected: 'That image could not be opened. Please choose a PNG or JPEG screenshot.' };
  $('pick').onchange = async () => {
    const files = [...$('pick').files]; $('pick').value = ''; if (!files.length) return;
    reading?.abort(); const ctl = reading = new AbortController(), live = () => reading === ctl;
    $('pickText').textContent = 'Reading…'; $('pick').disabled = true;
    try {
      const ctx = { step: t => live() && show('read', t + '…'), names, sets, sample, signal: ctl.signal };
      if (!inClaude) { ctx.step('Getting card names'); await cardNames; ctx.names = names; ctx.sets = sets; }
      const r = await (sample ? Read.withClaude : Read.onDevice)(files, ctx);
      if (!live()) return;
      const got = [], v = {};
      if (r.event) { Object.assign(v, { format: r.event.format, wins: r.event.wins, losses: r.event.losses, finished: C.isOver(r.event.format, r.event.wins, r.event.losses) }); if (r.event.set) v.set = r.event.set; if (r.event.colours?.length) v.colours = r.event.colours; got.push('the record'); }
      if (r.deck.length) { v.deckText = C.deckText(r.deck); if (!v.colours) v.colours = C.coloursOf(r.deck); got.push(`${C.deckSize(r.deck)} cards`); }
      fill(v);
      show('read', got.length ? `Read ${got.join(' and ')}. Check it below, then save.` : 'Nothing could be read from that. Use a full screenshot of the deck or event page, or fill in the form by hand.');
    } catch (e) { if (live()) show('read', WHY[e && e.code] || 'Reading did not work this time. Try again, or fill in the form by hand.'); }
    finally { if (live()) reading = null; $('pick').disabled = false; $('pickText').textContent = 'Choose screenshots'; }
  };

  // Real card and set names fix small misreadings. Without them (offline) the raw reading is used.
  async function cached(key, url, pick) {
    try { const c = JSON.parse(localStorage.getItem(key)); if (c && Date.now() - c.at < 6048e5) return c.list; } catch {}
    const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000) }); if (!r.ok) throw 0;
    const list = pick(await r.json()); try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), list })); } catch {}
    return list;
  }
  const cardNames = inClaude ? null : Promise.allSettled([
    cached('adl-cards', 'https://api.scryfall.com/catalog/card-names', j => [...new Set(j.data.flatMap(n => n.split(' // ')))]).then(l => names = l),
    cached('adl-sets', 'https://api.scryfall.com/sets', j => j.data.filter(s => /^(core|expansion|masters|draft_innovation|alchemy)$/.test(s.set_type)).map(s => s.name)).then(l => { sets = l; list(); }),
  ]);

  // ---- copy, backup, restore
  async function copy(text, done) { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast('Copying was blocked here.'); } }
  $('copyCsv').onclick = () => copy(C.csv(drafts), 'Copied. Paste it into a spreadsheet.');
  $('backup').onclick = async () => {
    const data = JSON.stringify({ app: 'arena-draft-log', version: 1, drafts }, null, 2), filename = `draft-log-${C.today()}.json`;
    if (inClaude) { const d = await window.claude.use('downloads'); if (!d) return copy(data, 'Backup copied'); try { await d.save({ filename, data }); } catch {} return; }
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' })); el('a', { href: url, download: filename }).click(); setTimeout(() => URL.revokeObjectURL(url), 6e4);
  };
  $('restore').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !store) return;
    try { const j = JSON.parse(await f.text()); if (j.app !== 'arena-draft-log' || !Array.isArray(j.drafts)) throw 0; for (const d of j.drafts) await store.put(C.clean(d)); toast(`${j.drafts.length} drafts restored`); }
    catch { toast('That file is not a draft log backup.'); }
  };

  // ---- start
  const update = l => { drafts = l; list(); };
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => $('edit').hidden ? {} : { edit: 1, d: editing, v: values() });
  const boot = s => { if (s && s.edit) { form(s.d); fill(s.v); } }; if (hot?.ready) hot.ready(boot); else boot(hot?.data);
  (async () => {
    if (inClaude) {
      $('where').textContent = 'Your drafts are saved with this page. Reading a screenshot uses your own Claude plan.'; $('shots').hidden = true;
      window.claude.use('sample').then(async s => { const l = s && await s.limits().catch(() => null); if (l?.images) { sample = s; $('shots').hidden = false; } });
      store = await claudeStore(update); if (!store) show('msg', 'Saving is not available in this view. Sign in to Claude to keep a log.');
    } else {
      $('where').textContent = 'Your drafts stay in this browser and your screenshots never leave your phone. Add this page to your Home Screen and save a backup now and then, because browsers can clear saved data.';
      try { store = localStore(update); } catch { show('msg', 'This browser is blocking saved data, so drafts cannot be kept. Private browsing can cause this.'); }
    }
    list();
  })();
}
