// Turns Arena screenshots into { event, deck }. Two readers:
//  - on a normal web page, Tesseract runs on the phone and nothing is uploaded;
//  - inside Claude, the viewer's own Claude reads the image.
{
  const C = globalThis.Core;
  const LANDS = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'];
  const H = 1170; // every screenshot is scaled to this height, so the numbers below are in those pixels

  const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('load')); document.head.append(s); });
  let workerP;
  const worker = () => workerP ||= (async () => {
    const base = new URL('vendor/', document.baseURI).href;
    await loadScript(base + 'tesseract.min.js');
    return Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base, gzip: true });
  })().catch(e => { workerP = null; throw e; });

  async function bitmap(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image(); img.src = url; await img.decode();
      const c = document.createElement('canvas');
      c.height = H; c.width = Math.round(img.naturalWidth * H / img.naturalHeight);
      const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, H);
      return c;
    } finally { URL.revokeObjectURL(url); }
  }
  // Cut out a piece, enlarge it, turn it grey, and apply f to each grey value.
  function piece(src, x, y, w, h, zoom, f, pad = 0) {
    const c = document.createElement('canvas'); c.width = w * zoom + pad * 2; c.height = h * zoom + pad * 2;
    const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(src, x, y, w, h, pad, pad, w * zoom, h * zoom);
    const d = g.getImageData(pad, pad, w * zoom, h * zoom), p = d.data; let lo = 255, hi = 0;
    for (let i = 0; i < p.length; i += 4) { const v = p[i] * .299 + p[i + 1] * .587 + p[i + 2] * .114; p[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = f(p[i], lo, hi);
    g.putImageData(d, pad, pad); return c;
  }
  const stretch = (v, lo, hi) => 255 * (v - lo) / Math.max(1, hi - lo);
  const invert = v => 255 - v;

  // Each reading gets its own copy, so cancelling one stops it at the next piece of text.
  const ocrUntil = signal => async (canvas, mode, letters = '') => {
    const w = await worker(); signal.throwIfAborted();
    await w.setParameters({ tessedit_pageseg_mode: String(mode), tessedit_char_whitelist: letters });
    const d = (await w.recognize(canvas, {}, { blocks: true })).data; // words come nested, and only when asked for
    return { text: d.text, confidence: d.confidence, words: (d.blocks || []).flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(l => l.words) };
  };

  // Left edges of the card columns: bright runs about one card wide along the first row of name bars.
  function columns(img) {
    const d = img.getContext('2d').getImageData(0, 306, img.width, 20).data, W = img.width, out = [];
    let start = -1, last = -99;
    for (let x = 0; x <= W; x++) {
      let s = 0; if (x < W) for (let y = 0; y < 20; y++) { const i = (y * W + x) * 4; s += d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; }
      if (s / 20 > 60) { if (start < 0) start = x; last = x; }
      else if (start >= 0 && x - last > 12) { const w = last - start; if (w > 235 && w < 285) out.push(start); start = -1; }
    }
    return out;
  }

  // A reading of one name bar: the name, '' if unclear (try again), or null if this is not a name bar.
  // Below the last card of a stack come its picture, type line and rules text, and the stack ends there.
  function cardName(d, names) {
    const text = d.text.trim();
    if (/^\W*(Legendary |Basic |Artifact |Token )*(Creature|Land|Instant|Sorcery|Enchantment|Planeswalker)\b\s*([-~—–]|$)/.test(text)) return null;
    const tidy = t => t.replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, '');
    const raw = tidy(d.words.filter(w => w.confidence > 55 && /[a-z]{2}|^[a-z]$/i.test(w.text)).map(w => w.text).join(' '));
    if (names.length) for (const t of [raw, tidy(text)]) { const hit = t.length > 3 && C.nearest(t, names); if (hit) return hit; }
    return raw.length > 3 && /^[A-Z]/.test(raw) && d.confidence >= (names.length ? 75 : 60) ? raw : '';
  }

  async function readDeck(ocr, img, names, step) {
    const cards = [], cols = columns(img);
    for (const [i, x] of cols.entries()) {
      step(`Reading column ${i + 1} of ${cols.length}`);
      for (let r = 0; r < 8; r++) {
        const y = 316 + 102 * r; if (y > H - 40) break;
        let name = null;
        for (const [zoom, dy] of [[3, 0], [4, 1], [2, 0], [4, -1]]) {
          name = cardName(await ocr(piece(img, x + 8, y - 14 + dy, 197, 29, zoom, stretch, 6), 7), names);
          if (name !== '') break;
        }
        // Short names on a long bar can be missed, so look again for a basic land on its own.
        if (name === '') for (const zoom of [2, 3, 4]) {
          const t = (await ocr(piece(img, x + 8, y - 14, 112, 29, zoom, stretch, 8), 8)).text.replace(/[^a-z]/gi, '');
          name = t.length > 3 && C.nearest(t, LANDS) || ''; if (name) break;
        }
        if (!name) break;
        // Most cards have no badge. Two readings that agree settle it, otherwise the first count found.
        // Two-digit counts only happen with basic lands.
        const seen = []; let n = 1;
        for (const [cut, zoom] of [[235, 2], [205, 2], [235, 3], [220, 3]]) {
          const q = (await ocr(piece(img, x + 150, y + 20, 97, 42, zoom, v => v > cut ? 0 : 255, 20), 7, 'x0123456789')).text.match(/x\s*([1-9]\d?)/);
          const v = q && (+q[1] < 10 || (LANDS.includes(name) && +q[1] < 20)) ? +q[1] : 0;
          if (!v) continue;
          if (seen.includes(v)) { n = v; break; }
          if (!seen.length) n = v;
          seen.push(v);
        }
        cards.push({ n, name });
      }
    }
    return cards;
  }

  // Where "0 Wins" sits and how far apart the steps are. One or two labels are often misread, so fit them all.
  function winScale(words) {
    const at = [];
    words.forEach((w, i) => {
      const m = w.text.match(/^\W*([0-9OoIl]?)\W*w[il1]ns?\W*$/i); if (!m) return;
      const n = (m[1] || (words[i - 1]?.text.match(/^\W*([0-9OoIl])\W*$/) || [])[1] || '').replace(/o/i, '0').replace(/[il]/i, '1');
      at.push({ x: 600 + (w.bbox.x0 + w.bbox.x1) / 4 - 14, n: n === '' ? null : +n });
    });
    if (at.length < 3) return null;
    const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
    const pitch = mid(at.slice(1).map((a, i) => a.x - at[i].x)), known = at.filter(a => a.n != null);
    const zero = known.length ? mid(known.map(a => a.x - a.n * pitch)) : at[0].x;
    return { zero, pitch, most: Math.round((at[at.length - 1].x - zero) / pitch) };
  }

  async function readEvent(ocr, img, scale, sets) {
    const W = img.width;
    const t = await ocr(piece(img, 440, 180, Math.min(1100, W - 1000), 78, 2, invert), 7);
    const ev = C.parseEvent(t.text, sets);
    // The progress line is orange up to the current number of wins. Follow it from the left and stop
    // where it stops, so that orange artwork further along is not mistaken for it.
    const pix = img.getContext('2d'), d = pix.getImageData(0, 1070, W, 10).data; let end = scale.zero;
    for (let x = Math.round(scale.zero) - 10, seen = x + 20; x < W && x - seen < 30; x++) {
      let hit = 0; for (let y = 0; y < 10; y++) { const i = (y * W + x) * 4; if (d[i] > 170 && d[i] - d[i + 2] > 55) hit++; }
      if (hit >= 2) seen = end = x;
    }
    ev.wins = Math.max(0, Math.min(scale.most, Math.round((end - 20 - scale.zero) / scale.pitch)));
    // Losses are written out; the lit gems above the words are the fallback.
    const l = (await ocr(piece(img, W - 620, 930, 480, 75, 2, invert), 7)).text.match(/(\d)\s*loss/i);
    if (l) ev.losses = +l[1];
    else ev.losses = [515, 423, 331].filter(r => { const g = pix.getImageData(W - r - 12, 885, 24, 20).data; let t = 0; for (let i = 0; i < g.length; i += 4) t += g[i] - g[i + 2]; return t / 480 > 60; }).length;
    return ev;
  }

  async function onDevice(files, ctx) {
    let event = null, deck = []; const ocr = ocrUntil(ctx.signal);
    for (const [i, f] of files.entries()) {
      const tag = files.length > 1 ? `Screenshot ${i + 1} of ${files.length}: ` : '';
      ctx.step(tag + 'getting the reader ready');
      const img = await bitmap(f); if (img.width < 1400) throw { code: 'portrait' };
      const row = await ocr(piece(img, 600, 1082, Math.min(1300, img.width - 1100), 48, 2, invert), 7);
      const scale = winScale(row.words);
      if (scale) { ctx.step(tag + 'reading the record'); event = await readEvent(ocr, img, scale, ctx.sets); }
      else deck = C.mergeDecks(deck, await readDeck(ocr, img, ctx.names, s => ctx.step(tag + s.toLowerCase())));
    }
    return { event, deck };
  }

  const PROMPT = `These are screenshots from the card game Magic: The Gathering Arena. Each shows either a 40-card Limited deck or an event page with the player's record.
Reply with only this JSON:
{"event": {"set": "...", "format": "...", "wins": 0, "losses": 0, "colours": ["W"]} or null, "deck": [{"n": 1, "name": "..."}]}
Event page: the large title holds the format and the set name. format is one of ${C.FORMATS.join(', ')}. wins is the number under the one highlighted reward on the progress line. losses is the number written beside "Loss" or "Losses". colours are the mana symbols on the deck box: W white, U blue, B black, R red, G green.
Deck: cards are in columns, overlapping, with each name in the bar at the top of a card. A badge such as x2 on a card's picture is that card's count; with no badge the count is 1. List every card, lands included, each name once, using only the name in the card's top bar. Do not guess a name you cannot read: leave it out. If several screenshots show the same deck, combine them without counting a card twice.
Use null or an empty list for whatever the screenshots do not show.`;
  async function withClaude(files, ctx) {
    ctx.step('Claude is reading your screenshots');
    const r = await ctx.sample.json(PROMPT, { images: files, signal: ctx.signal });
    const d = C.clean({ ...(r && r.event || {}), deck: r && r.deck });
    return { event: r && r.event ? { set: d.set, format: d.format, wins: d.wins, losses: d.losses, colours: d.colours } : null, deck: d.deck };
  }
  globalThis.Read = { onDevice, withClaude, PROMPT };
}
