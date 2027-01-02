{
  const C = globalThis.Core, $ = id => document.getElementById(id);
  const inClaude = !!(window.claude && window.claude.use);
  const BLOCK = { W: ['White', '#ffffff', '#15171c'], U: ['Blue', '#2f7fc4', '#ffffff'], B: ['Black', '#2b2f36', '#ffffff'], R: ['Red', '#c23b2b', '#ffffff'], G: ['Green', '#2f7d4a', '#ffffff'] };
  let drafts = [], store = null, by = 'colour', setIs = '', allCards = false, openId = null, editing = null, reading = null, names = [], sets = C.SETS, sample = null, busy = false;

  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(k => k != null)); return e; };
  const show = (id, text) => { $(id).textContent = text || ''; $(id).hidden = !text; };
  let toastT;
  function toast(text, action, fn) {
    const [s, b] = $('toast').children; s.textContent = text; b.hidden = !action; b.textContent = action || '';
    b.onclick = () => { $('toast').hidden = true; fn(); };
    $('toast').hidden = false; clearTimeout(toastT); toastT = setTimeout(() => $('toast').hidden = true, 7000);
  }

  // ---- storage: this browser on a normal page, the artifact's database inside Claude
  const KEY = 'arena-draft-log-v1', GONE = KEY + '-deleted';
  const DAMAGED = 'The drafts saved on this phone were damaged and could not be opened. To get them back, use Google Drive or a saved backup below.';
  function localStore(onChange) {
    const get = (k, none) => { const v = JSON.parse(localStorage.getItem(k) || none); if (!v || Array.isArray(v) !== (none === '[]')) throw new Error('damaged'); return v; };
    // Saved data that cannot be read is moved aside, not thrown away, so the app still works.
    for (const [k, none] of [[KEY, '[]'], [GONE, '{}']]) {
      try { get(k, none); } catch { localStorage.setItem(k + '-damaged', localStorage.getItem(k)); localStorage.removeItem(k); if (k === KEY) show('msg', DAMAGED); }
    }
    const log = () => ({ drafts: get(KEY, '[]').map(C.clean), deleted: get(GONE, '{}') });
    const write = l => { localStorage.setItem(KEY, JSON.stringify(l.drafts)); localStorage.setItem(GONE, JSON.stringify(l.deleted)); onChange(l.drafts); };
    addEventListener('storage', e => { if (e.key === KEY) onChange(log().drafts); });
    // An early version saved drafts without an id. Saving once here gives them one that lasts.
    if (get(KEY, '[]').some(d => !d || !d.id)) write(log()); else onChange(log().drafts);
    return {
      log, write,
      restore: async backup => { const l = log(), t = Date.now(), back = C.toRestore(l.drafts, backup), ids = new Set(back.map(d => d.id)); for (const id of ids) delete l.deleted[id]; write({ drafts: [...l.drafts.filter(d => !ids.has(d.id)), ...back.map(d => ({ ...d, updated: Math.max(t, d.updated) }))], deleted: l.deleted }); changed(); return back.length; },
      put: async d => { const l = log(), old = l.drafts.find(x => x.id === d.id), t = Math.max(Date.now(), (l.deleted[d.id] || 0) + 1, (old ? old.updated : 0) + 1); delete l.deleted[d.id]; write({ drafts: [...l.drafts.filter(x => x.id !== d.id), { ...d, updated: t }], deleted: l.deleted }); changed(); },
      remove: async id => { const l = log(), old = l.drafts.find(x => x.id === id); l.deleted[id] = Math.max(Date.now(), old ? old.updated : 0); write({ drafts: l.drafts.filter(x => x.id !== id), deleted: l.deleted }); changed(); },
    };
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
    const [W, L] = C.ENDS[d.format] || [d.wins, d.losses], p = el('div', { className: C.ENDS[d.format] && d.wins >= W ? 'pips won' : 'pips' });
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
  const many = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  function stats() {
    const mine = [...new Set([...drafts].sort((a, b) => a.date < b.date ? 1 : -1).map(d => d.set).filter(Boolean))];
    if (!mine.includes(setIs)) setIs = '';
    $('setPick').replaceChildren(el('option', { value: '', textContent: 'All sets' }), ...mine.map(s => el('option', { value: s, textContent: s }))); $('setPick').value = setIs;
    const ds = setIs ? drafts.filter(d => d.set === setIs) : drafts;
    $('why').hidden = $('more').hidden = true; progress(ds);
    if (by !== 'cards') {
      $('bars').replaceChildren(...C.groups(ds, by).map(g => {
        const i = el('i'); i.style.setProperty('--w', (g.rate || 0) + '%');
        return el('div', { className: 'bar' }, el('span', { textContent: g.name }), el('span', {}, el('b', { textContent: g.rate == null ? '–' : g.rate + '%' }), `  ${g.wins}–${g.losses}`), i);
      }));
      return;
    }
    const cards = C.cardRanks(ds), tied = cards.length > 1 && cards[cards.length - 1].rank === 1, used = ds.filter(d => d.deck.length && d.wins + d.losses).length;
    $('why').hidden = false;
    $('why').textContent = !cards.length ? 'Cards appear here once you have logged a deck with at least one game.'
      : tied ? 'All your cards are level for now. They separate as you log decks with different cards and results.'
      : `How decks with each card did, from ${many(used, 'draft')}. Cards with few games rank closer to your average.`;
    $('bars').replaceChildren(...(allCards ? cards : cards.slice(0, 10)).map(c => el('div', { className: 'card' }, el('span', { className: 'n', textContent: c.rank }), el('span', { textContent: c.name }), el('span', { className: 'r', textContent: c.rate + '%' }), el('small', { textContent: `${c.wins}–${c.losses} in ${many(c.drafts, 'draft')}` }))));
    $('more').hidden = cards.length <= 10; $('more').textContent = allCards ? 'Show the top 10' : `Show all ${cards.length} cards`;
  }
  // ---- progress
  const NS = (tag, at, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in at) e.setAttribute(k, at[k]); if (text != null) e.textContent = text; return e; };
  let trend = [], mark = null;
  function progress(ds) {
    const p = C.progress(ds), all = C.summary(ds), pts = trend = p.points, last = pts[pts.length - 1];
    $('prog').hidden = pts.length < 2; if (pts.length < 2) return;
    const tile = (name, value) => el('div', {}, el('dt', { textContent: name }), el('dd', { textContent: value }));
    $('tiles').replaceChildren(tile(`Last ${last.drafts} drafts`, Math.round(last.rate) + '%'), ...(p.runs ? [tile('7-win runs', `${p.trophies} of ${p.runs}`), tile('Average wins', p.average.toFixed(1))] : []));
    $('trend').hidden = pts.length < 3; $('tip').textContent = ''; mark = null; if (pts.length < 3) return;
    $('trendCap').textContent = `Win rate over five drafts at a time. The dotted line is your overall ${all.rate}%.`;
    draw();
  }
  const at = { l: 44, r: 46, t: 14, b: 26, h: 170 };
  const px = (i, w) => at.l + (w - at.l - at.r) * i / (trend.length - 1), py = v => at.t + (at.h - at.t - at.b) * (1 - v / 100);
  function draw() {
    const w = $('plot').clientWidth; if (!w || trend.length < 3) return;
    const all = C.summary(trend.map(p => p.draft)), last = trend[trend.length - 1], mean = 100 * all.wins / (all.wins + all.losses), x = i => px(i, w);
    const g = NS('svg', { viewBox: `0 0 ${w} ${at.h}`, role: 'img', 'aria-label': `Win rate across ${trend.length} drafts, now ${Math.round(last.rate)}%, overall ${all.rate}%` });
    for (const v of [0, 50, 100]) g.append(NS('line', { class: 'grid', x1: at.l, x2: w - at.r, y1: py(v), y2: py(v) }), NS('text', { x: at.l - 7, y: py(v) + 4, 'text-anchor': 'end' }, v + '%'));
    g.append(NS('line', { class: 'mean', x1: at.l, x2: w - at.r, y1: py(mean), y2: py(mean) }), NS('path', { class: 'line', d: trend.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${py(p.rate).toFixed(1)}`).join('') }));
    if (mark != null) g.append(NS('line', { class: 'cross', x1: x(mark), x2: x(mark), y1: at.t, y2: at.h - at.b }), NS('circle', { class: 'dot', r: 6, cx: x(mark), cy: py(trend[mark].rate) }));
    g.append(NS('circle', { class: 'dot', r: 5, cx: x(trend.length - 1), cy: py(last.rate) }), NS('text', { class: 'end', x: w - at.r + 9, y: py(last.rate) + 5 }, Math.round(last.rate) + '%'));
    const short = s => day(s).replace(/,? \d{4}$/, '');
    g.append(NS('text', { x: at.l, y: at.h - 5 }, short(trend[0].draft.date)), NS('text', { x: w - at.r, y: at.h - 5, 'text-anchor': 'end' }, short(last.draft.date)));
    $('plot').replaceChildren(g);
  }
  function point(i) {
    mark = Math.max(0, Math.min(trend.length - 1, i)); const p = trend[mark], d = p.draft; draw();
    $('tip').textContent = `${day(d.date)}: ${C.colourName(d.colours)} went ${d.wins}–${d.losses}. ${Math.round(p.rate)}% over ${many(p.drafts, 'draft')}.`;
  }
  const near = e => { const b = $('plot').getBoundingClientRect(); if (trend.length > 2) point(Math.round((e.clientX - b.left - at.l) / (b.width - at.l - at.r) * (trend.length - 1))); };
  $('plot').onpointerdown = near; $('plot').onpointermove = e => { if (e.pointerType === 'mouse' || e.buttons) near(e); };
  $('plot').onkeydown = e => { const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (k && trend.length > 2) { e.preventDefault(); point(mark == null ? trend.length - 1 : mark + k); } };
  new ResizeObserver(draw).observe($('plot'));
  $('setPick').onchange = () => { setIs = $('setPick').value; allCards = false; stats(); };
  $('more').onclick = () => { allCards = !allCards; stats(); };
  function list() {
    const s = C.summary(drafts);
    $('rate').replaceChildren(s.rate == null ? '–' : String(s.rate), s.rate == null ? '' : el('small', { textContent: '%' }));
    $('rate').classList.toggle('full', s.rate === 100); $('wl').textContent = s.drafts ? `${s.wins}–${s.losses}` : '';
    $('count').textContent = s.drafts ? `in ${s.drafts} ${s.drafts === 1 ? 'draft' : 'drafts'}` : 'No drafts yet';
    $('stats').hidden = $('listHead').hidden = !s.drafts; $('empty').hidden = !!s.drafts || !store;
    stats();
    $('list').replaceChildren(...[...drafts].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : b.created - a.created).map(run));
    $('sets').replaceChildren(...[...new Set([...drafts.map(d => d.set).filter(Boolean), ...sets])].map(value => el('option', { value })));
  }
  $('by').onclick = e => { const b = e.target.closest('button'); if (!b) return; by = b.dataset.by; for (const x of $('by').children) x.setAttribute('aria-pressed', x === b); allCards = false; stats(); };

  // ---- form
  $('f-format').append(...C.FORMATS.map(f => el('option', { textContent: f })));
  $('cols').append(...C.COLOURS.map(c => { const l = el('label', {}, el('input', { type: 'checkbox', id: 'c-' + c }), BLOCK[c][0]); l.style.setProperty('--c', BLOCK[c][1]); l.style.setProperty('--t', BLOCK[c][2]); return l; }));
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
    $('which').hidden = true;
    editing = d || null; $('formTitle').textContent = d ? 'Edit draft' : 'Add a draft';
    fill(d ? { ...d, deckText: C.deckText(d.deck) } : { set: '', format: 'Quick Draft', date: C.today(), wins: 0, losses: 0, notes: '', finished: false, colours: [], deckText: '' });
    show('read'); $('pick').value = ''; $('home').hidden = true; $('edit').hidden = false; $('toast').hidden = true; scrollTo(0, 0);
  }
  function readingNow(ctl) {
    reading = ctl; $('pick').disabled = $('paste').disabled = $('saveBtn').disabled = !!ctl;
    $('pickText').textContent = ctl ? 'Reading…' : 'Choose screenshots';
  }
  function home() { reading?.abort(); readingNow(null); $('edit').hidden = true; $('home').hidden = false; scrollTo(0, 0); }
  $('add').onclick = () => form(); $('cancel').onclick = home;
  $('form').onsubmit = async e => {
    e.preventDefault(); if (busy || reading) return;
    if (!store) return toast('Saving is not available here.');
    busy = true; $('saveBtn').disabled = true; const v = values();
    const d = C.clean({ ...(editing || {}), ...v, deck: C.parseDeck(v.deckText) });
    if (await save(d)) { openId = d.id; home(); list(); toast('Draft saved'); }
    busy = false; $('saveBtn').disabled = false;
  };

  // ---- screenshots
  const WHY = { portrait: 'Those do not look like full, sideways Arena screenshots. Please use uncropped ones.', not_granted: 'Claude was not allowed to read screenshots, so please fill in the form by hand.', rate_limited: 'Claude is busy or you have reached a usage limit. Try again later, or fill in the form by hand.', image_rejected: 'That image could not be opened. Please choose a PNG or JPEG screenshot.' };
  $('pick').onchange = () => { const files = [...$('pick').files]; $('pick').value = ''; read(files); };
  async function read(files) {
    if (!files.length) return; $('which').hidden = true;
    reading?.abort(); const ctl = new AbortController(), live = () => reading === ctl; readingNow(ctl);
    try {
      const ctx = { step: t => live() && show('read', t + '…'), names, sets, sample, signal: ctl.signal };
      if (!inClaude) { ctx.step('Getting card names'); await cardNames; ctx.names = names; ctx.sets = sets; }
      const r = await (sample ? Read.withClaude : Read.onDevice)(files, ctx);
      if (!live()) return;
      const got = [], v = {};
      if (r.event) { Object.assign(v, { format: r.event.format, wins: r.event.wins, losses: r.event.losses, finished: C.isOver(r.event.format, r.event.wins, r.event.losses) }); if (r.event.set) v.set = r.event.set; if (r.event.colours?.length) v.colours = r.event.colours; got.push('the record'); }
      if (r.deck.length) { v.deckText = C.deckText(r.deck); if (!v.colours) v.colours = C.coloursOf(r.deck); got.push(`${C.deckSize(r.deck)} cards`); }
      fill(v); if (!editing && got.length) ask(r);
      show('read', got.length ? `Read ${got.join(' and ')}. Check it below, then save.` : 'Nothing could be read from that. Use a full screenshot of the deck or event page, or fill in the form by hand.');
    } catch (e) { if (live()) show('read', WHY[e && e.code] || 'Reading did not work this time. Try again, or fill in the form by hand.'); }
    finally { if (live()) readingNow(null); }
  }
  // A later screenshot of a draft already in the log: offer to update that one, so it is not counted twice.
  function ask(r) {
    const found = C.matches(drafts, r.event, r.deck); if (!found.length) return;
    const name = d => `${C.colourName(d.colours)} ${d.wins}–${d.losses}, ${day(d.date)}`;
    $('which').replaceChildren(el('p', { textContent: found.length > 1 ? 'You have drafts like this already. Is it one of these?' : 'You have a draft like this already. Is it the same one?' }),
      ...found.map(d => el('button', { type: 'button', textContent: 'Update ' + name(d), onclick: () => merge(d, r) })),
      el('button', { type: 'button', textContent: 'No, it is a new draft', onclick: () => { $('which').hidden = true; } }));
    $('which').hidden = false;
  }
  function merge(d, r) {
    const notes = F('notes').value.trim(); form(d);
    const v = {}; if (notes && !d.notes) v.notes = notes;
    if (r.event) Object.assign(v, { wins: r.event.wins, losses: r.event.losses, finished: C.isOver(d.format, r.event.wins, r.event.losses) });
    if (r.deck.length && C.deckSize(r.deck) >= C.deckSize(d.deck)) { v.deckText = C.deckText(r.deck); if (!d.colours.length) v.colours = C.coloursOf(r.deck); }
    fill(v);
    show('read', `Updating your ${C.colourName(d.colours)} draft from ${day(d.date)}${r.event ? `: ${d.wins}–${d.losses} becomes ${r.event.wins}–${r.event.losses}` : ''}. Check it, then save.`);
  }
  // iPhones do not let web apps into the share menu, but they can read a copied picture after a tap.
  const images = l => [...l].filter(f => f.type.startsWith('image/'));
  $('paste').hidden = !(navigator.clipboard && navigator.clipboard.read) || inClaude;
  $('paste').onclick = async () => {
    let files = [];
    try { for (const c of await navigator.clipboard.read()) { const t = c.types.find(t => t.startsWith('image/')); if (t) files.push(await c.getType(t)); } }
    catch { return show('read', 'Nothing was pasted. Copy a screenshot, tap this button again, then tap Paste if your phone asks.'); }
    if (files.length) read(files); else show('read', 'There is no picture to paste. Copy a screenshot first.');
  };
  addEventListener('paste', e => { const files = images(e.clipboardData?.files || []); if (!files.length || $('edit').hidden || $('pick').disabled) return; e.preventDefault(); read(files); });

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
    const data = JSON.stringify({ app: 'arena-draft-log', version: 1, drafts }, null, 2), filename = `magpick-${C.today()}.json`;
    if (inClaude) { const d = await window.claude.use('downloads'); if (!d) return copy(data, 'Backup copied'); try { await d.save({ filename, data }); } catch {} return; }
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' })); el('a', { href: url, download: filename }).click(); setTimeout(() => URL.revokeObjectURL(url), 6e4);
  };
  $('restore').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f || !store) return;
    let j; try { j = JSON.parse(await f.text()); if (j.app !== 'arena-draft-log' || !Array.isArray(j.drafts)) throw 0; j = j.drafts; }
    catch { return toast('That file is not a Magpick backup.'); }
    try {
      let n = j.length; if (store.restore) n = await store.restore(j); else for (const d of j) await store.put(C.clean(d));
      const kept = j.length - n; toast(`${many(n, 'draft')} restored${kept ? `. ${kept} already here and up to date` : ''}`);
    } catch { toast('The backup could not be saved here. Please try again.'); }
  };

  // ---- Google Drive: drafts are always saved here first, then synced when Google allows it
  const DK = 'adl-drive', useDrive = !inClaude && Drive.ready;
  let link = null, syncing = null, note = '';
  const TROUBLE = {
    signin: '', offline: 'Google Drive could not be reached. Your drafts are still saved on this phone.', google: 'Google Drive had a problem. Your drafts are still saved on this phone. Try again later.',
    refused: 'Google Drive refused the change. Check that your Drive is not full, and that the Google Drive API is turned on.',
    badfile: 'The draft log file in your Drive could not be read, so it was left alone. In Google Drive, restore an earlier version of it, or move it to the bin to start a new one.',
    declined: 'Google Drive was not connected.', noscope: 'To save to Drive, leave the Google Drive box ticked on the Google page.', mismatch: 'That sign-in had expired. Please try again.',
    elsewhere: 'Google sent you back to a different browser from the one you started in. Open Magpick in Safari and connect from there.',
  };
  function setLink(x) { link = x; if (x) localStorage.setItem(DK, JSON.stringify(x)); else localStorage.removeItem(DK); drawDrive(); }
  function drawDrive() {
    if (!useDrive) return; $('drive').hidden = false;
    const live = !!Drive.token(), when = link?.at ? new Date(link.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
    $('driveText').textContent = !link ? 'Keep your log in your own Google Drive, so it is there when you change phones.'
      : syncing ? 'Syncing with Google Drive…'
      : note || (link.dirty ? 'You have changes that are not in Google Drive yet.' : `Saved in Google Drive${link.email ? ' for ' + link.email : ''}, ${when}.`);
    $('driveGo').textContent = !link ? 'Connect Google Drive' : 'Sync now'; $('driveGo').disabled = !!syncing; $('driveGo').className = !link || link.dirty ? 'go' : '';
    $('driveOff').hidden = !link || !!syncing;
    $('drive').classList.toggle('due', !!(link && link.dirty && !live && !syncing));
  }
  function changed() { if (!link) return; setLink({ ...link, dirty: true }); if (Drive.token()) sync(); }
  function sync() {
    if (syncing) { syncing.again = true; return; }
    const job = syncing = {}; note = ''; drawDrive();
    (async () => {
      try {
        const sent = store.log(), merged = await Drive.sync(sent);
        store.write(C.mergeLogs(store.log(), merged)); // keep anything logged while this was running
        const email = link?.email || await Drive.email().catch(() => '');
        const same = C.sameLog(C.mergeLogs(store.log(), {}), merged);
        syncing = null; if (link) setLink({ email, at: Date.now(), dirty: !same });
        if (link && (job.again || !same)) sync();
      } catch (e) { syncing = null; note = TROUBLE[e && e.code] ?? TROUBLE.google; drawDrive(); }
    })();
  }
  $('driveGo').onclick = () => { if (Drive.token() && link) sync(); else Drive.signIn(link?.email); };
  $('driveOff').onclick = () => { Drive.signOut(); note = ''; setLink(null); toast('Disconnected. The file stays in your Drive.'); };
  function startDrive() {
    if (!useDrive) return; try { link = JSON.parse(localStorage.getItem(DK)); } catch {}
    const r = Drive.returned();
    if (r === 'ok') { if (!link) setLink({ dirty: true }); sync(); }
    else if (r) { note = TROUBLE[r]; if (!link) show('msg', note); }
    else if (link && Drive.token()) sync();
    drawDrive();
  }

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
      $('where').textContent = useDrive ? 'Your screenshots never leave your phone. Drafts are saved in this browser, and in your Google Drive if you connect it. Without Drive, save a backup now and then, because browsers can clear saved data.'
        : 'Your drafts stay in this browser and your screenshots never leave your phone. Add this page to your Home Screen and save a backup now and then, because browsers can clear saved data.';
      try { store = localStore(update); } catch { show('msg', 'This browser is blocking saved data, so drafts cannot be kept. Private browsing can cause this.'); }
      if (store) startDrive();
    }
    list();
  })();
}
