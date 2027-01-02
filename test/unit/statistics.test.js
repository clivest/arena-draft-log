import assert from 'node:assert/strict';
import test from 'node:test';
import { combinationName } from '../../src/app/core/colours.js';
import { toDraft } from '../../src/app/core/draft.js';
import { isOver } from '../../src/app/core/formats.js';
import { groupDrafts, rankCards, summarise, trackProgress } from '../../src/app/core/statistics.js';

/** draft('4-1', { colours: ['W'], cards: ['Shock'] }) */
function draft(result, { cards = [], ...rest } = {}) {
  const [wins, losses] = result.split('-').map(Number);
  const deck = cards.map((name) => ({ n: 1, name }));
  return toDraft({ format: 'Sealed', wins, losses, deck, ...rest });
}

test('runs end at seven wins or three losses', () => {
  assert.equal(isOver('Quick Draft', 4, 1), false);
  assert.equal(isOver('Quick Draft', 7, 2), true);
  assert.equal(isOver('Premier Draft', 0, 3), true);
  assert.equal(isOver('Other', 9, 9), false);
});

test('colour combinations use the names players know', () => {
  assert.equal(combinationName(['R', 'W', 'B']), 'Mardu');
  assert.equal(combinationName(['W', 'R']), 'Boros');
  assert.equal(combinationName(['U']), 'Mono-blue');
  assert.equal(combinationName(['G', 'R', 'B', 'U', 'W']), 'Five-colour');
  assert.equal(combinationName(['W', 'U', 'B', 'R']), 'White-blue-black-red');
  assert.equal(combinationName([]), 'No colours');
});

test('win rates add up games, not drafts', () => {
  const drafts = [draft('4-1', { colours: ['R', 'W'] }), draft('2-3', { colours: ['W', 'R'] })];
  assert.deepEqual(groupDrafts(drafts, 'deck'), [
    { name: 'Boros', drafts: 2, wins: 6, losses: 4, rate: 60 },
  ]);
  assert.equal(summarise([]).rate, null);
});

test('a draft counts once for each of its colours', () => {
  const drafts = [
    draft('4-1', { colours: ['W', 'R'] }),
    draft('1-3', { colours: ['R', 'G'] }),
    draft('0-0'),
  ];
  const rows = groupDrafts(drafts, 'colour').map(({ name, rate }) => [name, rate]);
  assert.deepEqual(rows, [
    ['Red', 56],
    ['White', 80],
    ['Green', 25],
    ['No colours', null],
  ]);
});

test('cards with few games count for less, and basic lands are left out', () => {
  const ranked = rankCards([
    draft('7-1', { cards: ['Good', 'Always', 'Plains'] }),
    draft('6-3', { cards: ['Good', 'Always', 'Plains'] }),
    draft('1-3', { cards: ['Bad', 'Always', 'Mountain'] }),
    draft('1-0', { cards: ['Lucky'] }),
    draft('0-0', { cards: ['Unplayed'] }),
  ]);
  assert.deepEqual(
    ranked.map((card) => card.name),
    ['Good', 'Lucky', 'Always', 'Bad'],
  );
  const [good] = ranked;
  assert.deepEqual([good.wins, good.losses, good.drafts, good.rate], [13, 4, 2, 76]);
});

test('cards with the same results share a rank', () => {
  const ranked = rankCards([draft('4-1', { cards: ['X', 'Y', 'Y'] })]);
  assert.deepEqual(
    ranked.map((card) => [card.rank, card.name, card.drafts]),
    [
      [1, 'X', 1],
      [1, 'Y', 1],
    ],
  );
  assert.deepEqual(rankCards([]), []);
});

test('progress is a win rate over five drafts at a time, in date order', () => {
  const on = (day, result) => draft(result, { date: `2027-01-0${day}` });
  const { points } = trackProgress([
    on(3, '7-1'),
    on(1, '0-3'),
    on(2, '3-3'),
    on(4, '2-1'),
    on(5, '0-0'),
    on(6, '3-0'),
    on(7, '6-3'),
  ]);
  assert.deepEqual(
    points.map(({ wins, losses, drafts }) => [wins, losses, drafts]),
    [
      [0, 3, 1],
      [3, 6, 2],
      [10, 7, 3],
      [12, 8, 4],
      [15, 8, 5],
      [21, 8, 5],
    ],
  );
});

test('trophies and average wins come from finished seven-win events only', () => {
  const progress = trackProgress([
    draft('7-1'),
    draft('0-3'),
    draft('2-1'),
    draft('3-0', { format: 'Traditional Draft', finished: true }),
    draft('5-3'),
  ]);
  assert.equal(progress.runs, 3);
  assert.equal(progress.trophies, 1);
  assert.equal(progress.averageWins, 4);
  assert.equal(trackProgress([]).averageWins, null);
});
