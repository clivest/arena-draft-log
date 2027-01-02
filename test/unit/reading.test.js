import assert from 'node:assert/strict';
import test from 'node:test';
import {
  deckColours,
  deckSize,
  deckToText,
  mergeDecks,
  parseDeck,
} from '../../src/app/core/deck.js';
import { parseEventTitle } from '../../src/app/core/event.js';
import { nearestName } from '../../src/app/core/names.js';

const namesIn = (text) => parseDeck(text).map((card) => card.name);

test('event titles give the format and set, even when misread', () => {
  const titles = {
    'QUICK DRAFT TARKIR: DRAGONSTORVG': ['Quick Draft', 'Tarkir: Dragonstorm'],
    'Ck QUICK DRAFT TARKIR: DRAGONSTORMe®': ['Quick Draft', 'Tarkir: Dragonstorm'],
    'Premier Draft Bloomburrow': ['Premier Draft', 'Bloomburrow'],
    'TRADITIONAL SEALED SOME NEW SET': ['Traditional Sealed', 'Some New Set'],
    'TRADITIONAL DRAFT THE END OF THE WORLD': ['Traditional Draft', 'The End of the World'],
    'Pick-Two Draft Final Fantasy': ['Pick-Two Draft', 'Final Fantasy'],
    'SEALED FOUNDATIONS': ['Sealed', 'Foundations'],
    '': ['Other', ''],
  };
  for (const [title, [format, set]] of Object.entries(titles)) {
    assert.deepEqual(parseEventTitle(title), { format, set }, title);
  }
});

test('a misread card name becomes the nearest real one, or nothing', () => {
  const names = ['Dalkovan Packbeasts', 'Salt Road Packbeast', 'Bone-Cairn Butcher', 'War Effort'];
  assert.equal(nearestName('Dalkoyan Packbeasts', names), 'Dalkovan Packbeasts');
  assert.equal(nearestName('Bone-Cairn Butcher We', names), 'Bone-Cairn Butcher');
  assert.equal(nearestName('war effort', names), 'War Effort');
  assert.equal(nearestName('Creature Demon', names), null);
  assert.equal(nearestName('War Effort', []), null);
});

test('deck lists can be written several ways', () => {
  const deck = parseDeck(
    'Deck\n2 Descendant of Storms\n8x Plains\nSwamp\n\n1 War Effort (TDM) 131\n',
  );
  assert.deepEqual(deck, [
    { n: 2, name: 'Descendant of Storms' },
    { n: 8, name: 'Plains' },
    { n: 1, name: 'Swamp' },
    { n: 1, name: 'War Effort' },
  ]);
  assert.equal(deckSize(deck), 12);
  assert.deepEqual(deckColours(deck), ['W', 'B']);
  assert.deepEqual(parseDeck(deckToText(deck)), deck);
});

test('an Arena export leaves out the sideboard, companion and deck name', () => {
  const draft = `About
Name My Draft

Companion
1 Lurrus of the Dream-Den (IKO) 226

Deck
2 Shock (TDM) 1
17 Mountain (TDM) 2

Sideboard
1 Opt (TDM) 3`;
  assert.deepEqual(namesIn(draft), ['Shock', 'Mountain']);
  assert.deepEqual(namesIn('Commander\n1 Zurgo\n\nDeck\n1 Shock\n\nSideboard\n1 Opt'), [
    'Zurgo',
    'Shock',
  ]);
});

test('two screenshots of one deck are not added together', () => {
  const top = parseDeck('2 Shock\n8 Plains');
  const bottom = parseDeck('8 Plains\n1 Opt');
  assert.equal(deckToText(mergeDecks(top, bottom)), '2 Shock\n8 Plains\n1 Opt');
});
