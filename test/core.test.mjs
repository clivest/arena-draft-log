import test from 'node:test';
import assert from 'node:assert/strict';
import '../docs/core.js';
const C = globalThis.Core;

test('event titles, including misread ones', () => {
  assert.deepEqual(C.parseEvent('QUICK DRAFT TARKIR: DRAGONSTORVG'), { format: 'Quick Draft', set: 'Tarkir: Dragonstorm' });
  assert.deepEqual(C.parseEvent('Premier Draft Bloomburrow'), { format: 'Premier Draft', set: 'Bloomburrow' });
  assert.deepEqual(C.parseEvent('TRADITIONAL SEALED SOME NEW SET'), { format: 'Traditional Sealed', set: 'Some New Set' });
  assert.deepEqual(C.parseEvent('Ck QUICK DRAFT TARKIR: DRAGONSTORMe®'), { format: 'Quick Draft', set: 'Tarkir: Dragonstorm' });
  assert.equal(C.parseEvent('Pick-Two Draft Final Fantasy').format, 'Pick-Two Draft');
});
test('card names snap to the nearest real one, or to nothing', () => {
  const l = ['Dalkovan Packbeasts', 'Salt Road Packbeast', 'Bone-Cairn Butcher', 'Reigning Victor', 'War Effort'];
  assert.equal(C.nearest('Dalkoyan Packbeasts', l), 'Dalkovan Packbeasts');
  assert.equal(C.nearest('Bone-Cairn Butcher We', l), 'Bone-Cairn Butcher');
  assert.equal(C.nearest('Creature Demon', l), null);
});
test('decks: parse, count, merge overlapping screenshots, find colours', () => {
  const d = C.parseDeck('Deck\n2 Descendant of Storms\n8x Plains\nSwamp\n1 War Effort (TDM) 131\n');
  assert.deepEqual(d, [{ n: 2, name: 'Descendant of Storms' }, { n: 8, name: 'Plains' }, { n: 1, name: 'Swamp' }, { n: 1, name: 'War Effort' }]);
  assert.equal(C.deckSize(C.mergeDecks(d, [{ n: 8, name: 'Plains' }, { n: 1, name: 'Shock Brigade' }])), 13);
  assert.deepEqual(C.coloursOf(d), ['W', 'B']);
});
test('runs end at seven wins or three losses', () => {
  assert.equal(C.isOver('Quick Draft', 4, 1), false); assert.equal(C.isOver('Quick Draft', 7, 2), true);
  assert.equal(C.isOver('Premier Draft', 0, 3), true); assert.equal(C.isOver('Other', 9, 9), false);
});
test('win rates', () => {
  const ds = [{ colours: ['R', 'W'], wins: 4, losses: 1, set: 'A', format: 'Sealed' }, { colours: ['W', 'R'], wins: 2, losses: 3, set: 'B', format: 'Sealed' }].map(C.clean);
  assert.deepEqual(C.groups(ds, 'colours'), [{ name: 'Boros', drafts: 2, wins: 6, losses: 4, rate: 60 }]);
  assert.equal(C.summary([]).rate, null);
});
test('bad stored data is made safe, and CSV cells cannot run as formulas', () => {
  const d = C.clean({ id: '../x', wins: -4, losses: 'abc', deck: [null, { n: 0, name: 'Plains' }], date: 'soon', notes: '=1+1' });
  assert.match(d.id, /^d\w+$/); assert.equal(d.wins, 0); assert.equal(d.losses, 0); assert.deepEqual(d.deck, [{ n: 1, name: 'Plains' }]); assert.match(d.date, /^\d{4}-/);
  assert.ok(C.csv([d]).includes("'=1+1")); assert.equal(C.clean(null).wins, 0);
});
test('merging two copies: newest change wins, and deletions stick', () => {
  const d = (id, updated, wins) => ({ id, updated, wins, date: '2027-01-01', created: 1 });
  const phone = { drafts: [d('a', 10, 1), d('b', 10, 1)], deleted: { c: 20 } }, file = { drafts: [d('a', 15, 2), d('c', 12, 3), d('e', 5, 4)], deleted: { b: 11, e: 4 } };
  const m = C.mergeLogs(phone, file);
  assert.deepEqual(m.drafts.map(x => [x.id, x.wins]), [['a', 2], ['e', 4]]); assert.deepEqual(m.deleted, { b: 11, c: 20 });
  assert.ok(C.sameLog(m, C.mergeLogs(file, phone))); assert.ok(C.sameLog(m, C.mergeLogs(m, m)));
  assert.deepEqual(C.mergeLogs({}, null), { drafts: [], deleted: {} });
});
test('every new draft gets its own id', () => {
  const ids = [{}, {}, { id: undefined }, { id: null }, { id: 7 }].map(x => C.clean(x).id);
  assert.equal(new Set(ids).size, 5); for (const id of ids) assert.match(id, /^d\w+$/); assert.equal(C.clean({ id: 'd1' }).id, 'd1');
});
const made = (wins, losses, colours, names, set = 'A') => C.clean({ wins, losses, colours, set, format: 'Sealed', deck: names.map(name => ({ n: 1, name })) });
test('win rate for each single colour counts a draft once per colour', () => {
  const g = C.groups([made(4, 1, ['W', 'R'], []), made(1, 3, ['R', 'G'], []), made(0, 0, [], [])], 'colour');
  assert.deepEqual(g.map(x => [x.name, x.wins, x.losses, x.rate]), [['Red', 5, 4, 56], ['White', 4, 1, 80], ['Green', 1, 3, 25], ['No colours', 0, 0, null]]);
});
test('card ranking: shared results tie, few games count for less, basics are left out', () => {
  const ds = [made(7, 1, ['W'], ['Good', 'Always', 'Plains']), made(6, 3, ['W'], ['Good', 'Always', 'Plains']), made(1, 3, ['R'], ['Bad', 'Always', 'Mountain']), made(1, 0, ['R'], ['Lucky']), made(0, 0, ['R'], ['Unplayed'])];
  const r = C.cardRanks(ds); assert.deepEqual(r.map(x => x.name), ['Good', 'Lucky', 'Always', 'Bad']);
  assert.deepEqual([r[0].wins, r[0].losses, r[0].drafts, r[0].rate], [13, 4, 2, 76]); assert.equal(r[1].rate, 100);
  assert.deepEqual(C.cardRanks([made(4, 1, ['W'], ['X', 'Y', 'Y'])]).map(x => [x.rank, x.name, x.drafts]), [[1, 'X', 1], [1, 'Y', 1]]); assert.deepEqual(C.cardRanks([]), []);
});
test('colour combinations use the names players know', () => {
  assert.deepEqual([['R', 'W', 'B'], ['W', 'R'], ['U'], [], ['G', 'R', 'B', 'U', 'W'], ['W', 'U', 'B', 'R']].map(C.colourName), ['Mardu', 'Boros', 'Mono-blue', 'No colours', 'Five-colour', 'White-blue-black-red']);
});
