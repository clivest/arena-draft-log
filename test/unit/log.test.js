import assert from 'node:assert/strict';
import test from 'node:test';
import { toDraft } from '../../src/app/core/draft.js';
import {
  draftsToCsv,
  draftsToRestore,
  isSameLog,
  logFromJson,
  logToJson,
  mergeLogs,
} from '../../src/app/core/log.js';
import { matchingDrafts } from '../../src/app/core/matching.js';

const draft = (id, updated, wins) => ({ id, updated, wins, date: '2027-01-01', created: 1 });
const idsAndWins = (drafts) => drafts.map(({ id, wins }) => [id, wins]);

test('bad stored data is made safe', () => {
  const safe = toDraft({
    id: '../x',
    wins: -4,
    losses: 'abc',
    deck: [null, { n: 0, name: 'Plains' }],
    date: 'soon',
  });
  assert.match(safe.id, /^d\w+$/);
  assert.match(safe.date, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual([safe.wins, safe.losses], [0, 0]);
  assert.deepEqual(safe.deck, [{ n: 1, name: 'Plains' }]);
  assert.equal(toDraft(null).wins, 0);
});

test('every new draft gets its own id, and keeps it', () => {
  const ids = [{}, {}, { id: undefined }, { id: null }, { id: 7 }].map((data) => toDraft(data).id);
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(toDraft({ id: 'd1' }).id, 'd1');
});

test('merging two copies keeps the newest changes, and deletions stick', () => {
  const phone = { drafts: [draft('a', 10, 1), draft('b', 10, 1)], deleted: { c: 20 } };
  const file = {
    drafts: [draft('a', 15, 2), draft('c', 12, 3), draft('e', 5, 4)],
    deleted: { b: 11, e: 4 },
  };
  const merged = mergeLogs(phone, file);
  assert.deepEqual(idsAndWins(merged.drafts), [
    ['a', 2],
    ['e', 4],
  ]);
  assert.deepEqual(merged.deleted, { b: 11, c: 20 });
  assert.ok(isSameLog(merged, mergeLogs(file, phone)), 'the order does not matter');
  assert.ok(!isSameLog(merged, phone));
  assert.deepEqual(mergeLogs({}, null), { drafts: [], deleted: {} });
});

test('restoring a backup brings back lost drafts and leaves newer ones alone', () => {
  const current = [draft('changed', 50, 6), draft('stale', 10, 1)];
  const backup = [draft('changed', 20, 2), draft('stale', 20, 3), draft('lost', 5, 4)];
  assert.deepEqual(idsAndWins(draftsToRestore(current, backup)), [
    ['stale', 3],
    ['lost', 4],
  ]);
});

test('backups survive being written and read, and other files are refused', () => {
  const log = mergeLogs({ drafts: [draft('a', 10, 1)], deleted: { b: 11 } });
  assert.ok(isSameLog(logFromJson(logToJson(log)), log));
  const firstVersion = '{"app":"arena-draft-log","version":1,"drafts":[]}';
  assert.deepEqual(logFromJson(firstVersion).drafts, []);
  for (const other of ['{"oops', 'null', '[]', '{"app":"other","drafts":[]}']) {
    assert.equal(logFromJson(other), null, other);
  }
});

test('spreadsheet cells are quoted, and cannot run as formulas', () => {
  const [, row] = draftsToCsv([toDraft({ notes: '=1+1', set: 'One, "Two"' })]).split('\n');
  assert.ok(row.endsWith("'=1+1"));
  assert.ok(row.includes('"One, ""Two"""'));
});

const deckOf = (prefix) => [
  ...['A', 'B', 'C', 'D', 'E'].map((letter) => ({ n: 1, name: prefix + letter })),
  { n: 9, name: 'Plains' },
];
const event = (wins, losses, set = 'S') => ({ set, format: 'Quick Draft', wins, losses });
const saved = (id, wins, losses, more) =>
  toDraft({ id, ...event(wins, losses), deck: deckOf('x'), ...more });
const matches = (...args) => matchingDrafts(...args).map((each) => each.id);

test('a later screenshot finds the draft it belongs to', () => {
  const drafts = [saved('mine', 4, 1)];
  assert.deepEqual(matches(drafts, event(6, 2), []), ['mine']);
  assert.deepEqual(matches(drafts, event(6, 2), deckOf('x')), ['mine']);
  assert.deepEqual(matches(drafts, null, deckOf('x')), ['mine']);
});

test('a screenshot of something else does not', () => {
  const drafts = [saved('mine', 4, 1)];
  assert.deepEqual(matches(drafts, event(3, 1), []), [], 'wins cannot go down');
  assert.deepEqual(matches(drafts, event(6, 2, 'T'), []), [], 'another set');
  assert.deepEqual(matches(drafts, event(6, 2), deckOf('y')), [], 'another deck');
  assert.deepEqual(matches(drafts, null, [{ n: 17, name: 'Plains' }]), [], 'lands say nothing');
});

test('a finished draft only matches the same screenshots again', () => {
  const drafts = [saved('done', 7, 2, { finished: true })];
  assert.deepEqual(matches(drafts, event(7, 2), deckOf('x')), ['done']);
  assert.deepEqual(matches(drafts, event(7, 2), []), []);
});

test('the newest draft is offered first', () => {
  const drafts = [
    saved('old', 0, 0, { deck: [], created: 1 }),
    saved('new', 1, 0, { deck: [], created: 2 }),
  ];
  assert.deepEqual(matches(drafts, event(2, 1), []), ['new', 'old']);
});
