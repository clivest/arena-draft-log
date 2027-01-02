// Pure functions: no DOM, no network. Used by the page and by the tests.
(function (root) {
  const COLOURS = ['W', 'U', 'B', 'R', 'G'];
  const BASICS = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };
  // What players call these combinations. They are labels for a deck's colours only, never part of the app's own name or logo.
  const NAMES = {
    W: 'Mono-white', U: 'Mono-blue', B: 'Mono-black', R: 'Mono-red', G: 'Mono-green',
    WU: 'Azorius', UB: 'Dimir', BR: 'Rakdos', RG: 'Gruul', WG: 'Selesnya',
    WB: 'Orzhov', UR: 'Izzet', BG: 'Golgari', WR: 'Boros', UG: 'Simic',
    WUB: 'Esper', UBR: 'Grixis', BRG: 'Jund', WRG: 'Naya', WUG: 'Bant',
    WBG: 'Abzan', WUR: 'Jeskai', UBG: 'Sultai', WBR: 'Mardu', URG: 'Temur', WUBRG: 'Five-colour',
  };
  const WORD = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
  // Events that end at a fixed number of wins or losses.
  const ENDS = { 'Quick Draft': [7, 3], 'Premier Draft': [7, 3], 'Sealed': [7, 3] };
  const FORMATS = ['Quick Draft', 'Premier Draft', 'Traditional Draft', 'Pick-Two Draft', 'Sealed', 'Traditional Sealed', 'Other'];
  const SETS = ['Aetherdrift', 'Avatar: The Last Airbender', 'Bloomburrow', 'Duskmourn: House of Horror', 'Edge of Eternities', 'Final Fantasy', 'Foundations', 'Lorwyn Eclipsed', 'Tarkir: Dragonstorm'];

  const sortColours = c => COLOURS.filter(x => (c || []).includes(x));
  const colourName = c => { const k = sortColours(c); return NAMES[k.join('')] || (k.length ? k.map(x => WORD[x]).join('-').replace(/^./, x => x.toUpperCase()) : 'No colours'); };
  const isOver = (format, w, l) => { const e = ENDS[format]; return !!e && (w >= e[0] || l >= e[1]); };

  function distance(a, b, max = 99) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const n = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) {
        n[j] = Math.min(p[j] + 1, n[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (n[j] < low) low = n[j];
      }
      if (low > max) return max + 1;
      p = n;
    }
    return p[b.length];
  }
  const norm = s => s.toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();

  // Nearest real name, or null. Also tries without trailing words, which are often misread mana symbols.
  function nearest(raw, list) {
    const words = norm(raw).split(' ');
    let best = null;
    for (let drop = 0; drop <= 2 && drop < words.length; drop++) {
      const t = words.slice(0, words.length - drop).join(' ');
      const max = Math.max(1, Math.floor(t.length / 7));
      for (const name of list) {
        const d = distance(t, norm(name), max);
        if (d <= max && (!best || d + drop * 0.5 < best.score)) best = { name, score: d + drop * 0.5 };
        if (d === 0 && drop === 0) return name;
      }
    }
    return best && best.name;
  }

  const SMALL = new Set(['of', 'the', 'and', 'in', 'to', 'for', 'a', 'on']);
  const title = s => s.toLowerCase().split(' ').map((w, i) => i && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

  function parseEvent(raw, sets = SETS) {
    const t = raw.replace(/\s+/g, ' ').trim();
    const m = t.match(/(quick draft|premier draft|traditional draft|trad(?:itional)? sealed|pick[- ]two draft|sealed|draft)/i);
    let format = 'Other', rest = t;
    if (m) {
      const k = m[1].toLowerCase();
      format = k.startsWith('quick') ? 'Quick Draft' : k.startsWith('premier') ? 'Premier Draft' : k.startsWith('traditional draft') ? 'Traditional Draft'
        : k.startsWith('pick') ? 'Pick-Two Draft' : k.startsWith('trad') ? 'Traditional Sealed' : k === 'sealed' ? 'Sealed' : 'Other';
      rest = t.slice(m.index + m[1].length).trim() || t.slice(0, m.index); // what comes before is usually the event's icon
    }
    rest = rest.replace(/[^\p{L}\p{N}:'’,.&! -]/gu, '').replace(/^[\s:-]+|[\s:-]+$/g, '');
    return { format, set: rest ? nearest(rest, sets) || title(rest) : '' };
  }

  // "2 Descendant of Storms" per line, with or without the number, x, or Arena's "(TDM) 12" tail.
  // Arena's export puts the sideboard and companion under their own headings. Only the deck that was played counts.
  const HEADING = /^(about|commander|companion|deck|sideboard)$/i, PLAYED = ['commander', 'deck'];
  function parseDeck(text) {
    const out = []; let section = 'deck';
    for (const line of (text || '').split('\n')) {
      const s = line.trim();
      if (HEADING.test(s)) section = s.toLowerCase();
      if (!s || HEADING.test(s) || !PLAYED.includes(section)) continue;
      const m = s.match(/^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+\([A-Z0-9]{2,6}\)\s*\S*)?$/);
      if (m) out.push({ n: +(m[1] || 1), name: m[2] });
    }
    return out;
  }
  const deckText = cards => cards.map(c => `${c.n} ${c.name}`).join('\n');
  const deckSize = cards => cards.reduce((a, c) => a + c.n, 0);
  // Two screenshots of one deck can overlap, so keep the larger count, not the sum.
  function mergeDecks(a, b) {
    const m = new Map(a.map(c => [norm(c.name), { ...c }]));
    for (const c of b) { const k = norm(c.name), x = m.get(k); if (x) x.n = Math.max(x.n, c.n); else m.set(k, { ...c }); }
    return [...m.values()];
  }
  const coloursOf = cards => sortColours(cards.map(c => BASICS[c.name]).filter(Boolean));

  const rate = (w, l) => w + l ? Math.round(100 * w / (w + l)) : null;
  function summary(drafts) {
    const w = drafts.reduce((a, d) => a + d.wins, 0), l = drafts.reduce((a, d) => a + d.losses, 0);
    return { drafts: drafts.length, wins: w, losses: l, rate: rate(w, l) };
  }
  const COLOUR = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };
  function groups(drafts, by) {
    // A draft counts once for each of its colours, so the rows under "colour" add up to more than the total.
    const keys = { colour: d => d.colours.length ? d.colours.map(c => COLOUR[c]) : ['No colours'], colours: d => [colourName(d.colours)], set: d => [d.set || 'No set'], format: d => [d.format] }[by];
    const m = new Map();
    for (const d of drafts) for (const k of keys(d)) { if (!m.has(k)) m.set(k, []); m.get(k).push(d); }
    return [...m].map(([name, ds]) => ({ name, ...summary(ds) })).sort((a, b) => b.drafts - a.drafts || (b.rate ?? -1) - (a.rate ?? -1));
  }
  // Ranks cards by how the decks holding them did. The games are not seen, so this cannot know if a card was drawn.
  // A card with few games is pulled towards the player's average, so one lucky draft does not top the list.
  const PULL = 10;
  function cardRanks(drafts) {
    const all = summary(drafts), mean = all.wins + all.losses ? all.wins / (all.wins + all.losses) : 0, m = new Map();
    for (const d of drafts) {
      if (!(d.wins + d.losses)) continue;
      for (const [k, name] of new Map(d.deck.map(c => [norm(c.name), c.name]))) {
        if (BASICS[name] || /^snow-covered /i.test(name)) continue;
        const x = m.get(k) || { name, drafts: 0, wins: 0, losses: 0 }; x.drafts++; x.wins += d.wins; x.losses += d.losses; m.set(k, x);
      }
    }
    const list = [...m.values()].map(x => ({ ...x, rate: rate(x.wins, x.losses), score: (x.wins + PULL * mean) / (x.wins + x.losses + PULL) }));
    const near = (a, b) => Math.abs(a - b) < 1e-9;
    list.sort((a, b) => near(a.score, b.score) ? b.wins + b.losses - a.wins - a.losses || a.name.localeCompare(b.name) : b.score - a.score);
    list.forEach((x, i) => { x.rank = i && near(x.score, list[i - 1].score) ? list[i - 1].rank : i + 1; });
    return list;
  }

  // How a player is doing over time. Each point is the win rate across that draft and up to four before it.
  const SPAN = 5;
  function progress(drafts) {
    const played = drafts.filter(d => d.wins + d.losses).sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created);
    const points = played.map((d, i) => { const s = summary(played.slice(Math.max(0, i - SPAN + 1), i + 1)); return { draft: d, rate: 100 * s.wins / (s.wins + s.losses), wins: s.wins, losses: s.losses, drafts: s.drafts }; });
    // Only finished seven-win events can be compared for trophies and average wins.
    const runs = drafts.filter(d => ENDS[d.format] && (d.finished || isOver(d.format, d.wins, d.losses)));
    const trophies = runs.filter(d => d.wins >= ENDS[d.format][0]).length;
    return { points, runs: runs.length, trophies, average: runs.length ? runs.reduce((a, d) => a + d.wins, 0) / runs.length : null };
  }

  // Which saved drafts could a new screenshot belong to? Same event, a record that can only have gone up, and much the same deck.
  const spells = deck => new Set((deck || []).filter(c => !BASICS[c.name]).map(c => norm(c.name)));
  function alike(a, b) {
    const x = spells(a), y = spells(b); if (!x.size || !y.size) return null;
    let n = 0; for (const k of x) if (y.has(k)) n++;
    return n / Math.min(x.size, y.size);
  }
  function matches(drafts, event, deck) {
    const out = [];
    for (const d of drafts) {
      const same = alike(d.deck, deck);
      if (same != null && same < .6) continue;
      if (event) {
        if (norm(d.set) !== norm(event.set || '') || d.format !== event.format || event.wins < d.wins || event.losses < d.losses) continue;
        const repeat = event.wins === d.wins && event.losses === d.losses;
        if (d.finished && !(repeat && same != null && same >= .8)) continue; // a finished draft only matches itself
      } else if (same == null || (d.finished && same < .9)) continue;
      out.push({ draft: d, same });
    }
    return out.sort((a, b) => (b.same ?? 0) - (a.same ?? 0) || b.draft.created - a.draft.created).slice(0, 3).map(x => x.draft);
  }

  const int = (v, max) => Math.min(max, Math.max(0, Math.round(Number(v)) || 0));
  // Makes anything read from storage, a backup or a model safe to show and count.
  function clean(d) {
    d = d && typeof d === 'object' ? d : {};
    return {
      id: typeof d.id === 'string' && /^[\w-]{1,60}$/.test(d.id) ? d.id : 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
      date: /^\d{4}-\d\d-\d\d$/.test(d.date) ? d.date : today(),
      set: String(d.set || '').slice(0, 80), format: FORMATS.includes(d.format) ? d.format : 'Other',
      colours: sortColours(Array.isArray(d.colours) ? d.colours : []),
      wins: int(d.wins, 99), losses: int(d.losses, 99), finished: !!d.finished,
      deck: (Array.isArray(d.deck) ? d.deck : []).slice(0, 200).map(c => ({ n: int(c && c.n, 99) || 1, name: String(c && c.name || '').slice(0, 120) })).filter(c => c.name),
      notes: String(d.notes || '').slice(0, 2000), created: Number(d.created) || Date.now(), updated: Number(d.updated) || Number(d.created) || Date.now(),
    };
  }
  // Two copies of the log, from two phones or a phone and a file. For each draft the newest change wins,
  // and a deletion counts as a change, so a deleted draft does not come back from the other copy.
  function mergeLogs(a, b) {
    const gone = {}, by = new Map();
    for (const l of [a, b]) for (const [id, t] of Object.entries(l && l.deleted || {})) if (/^[\w-]{1,60}$/.test(id) && Number(t) > (gone[id] || 0)) gone[id] = Number(t);
    for (const l of [a, b]) for (const d of (l && l.drafts || []).map(clean)) { const x = by.get(d.id); if (!x || d.updated > x.updated) by.set(d.id, d); }
    const drafts = [...by.values()].filter(d => !(gone[d.id] >= d.updated)).sort((x, y) => x.id < y.id ? -1 : 1);
    for (const d of drafts) delete gone[d.id];
    return { drafts, deleted: Object.fromEntries(Object.entries(gone).sort(([x], [y]) => x < y ? -1 : 1)) };
  }
  // What restoring a backup should save. A draft changed since the backup was made is left as it is.
  function toRestore(current, backup) {
    const now = new Map(current.map(d => [d.id, d]));
    return backup.map(clean).filter(d => !now.has(d.id) || d.updated > now.get(d.id).updated);
  }
  const sameLog = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function today(t = new Date()) { return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; }
  function csv(drafts) {
    // A leading = + - @ would run as a formula in a spreadsheet.
    const q = v => { let s = String(v); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    return [['date', 'set', 'format', 'colours', 'wins', 'losses', 'finished', 'deck', 'notes'],
      ...drafts.map(d => [d.date, d.set, d.format, d.colours.join(''), d.wins, d.losses, d.finished ? 'yes' : 'no', d.deck.map(c => `${c.n} ${c.name}`).join('; '), d.notes])]
      .map(r => r.map(q).join(',')).join('\n');
  }
  root.Core = { COLOURS, FORMATS, SETS, ENDS, colourName, sortColours, isOver, distance, nearest, parseEvent, parseDeck, deckText, deckSize, mergeDecks, coloursOf, rate, summary, groups, cardRanks, progress, alike, matches, clean, mergeLogs, toRestore, sameLog, today, csv };
})(typeof globalThis !== 'undefined' ? globalThis : this);
