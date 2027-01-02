import { sortColours } from './colours.js';
import { normalise } from './names.js';

// A deck is a list of cards, each { n: how many, name }.

const BASIC_LANDS = { Plains: 'W', Island: 'U', Swamp: 'B', Mountain: 'R', Forest: 'G' };

export const BASIC_LAND_NAMES = Object.keys(BASIC_LANDS);

export function isBasicLand(name) {
  return Object.hasOwn(BASIC_LANDS, name) || /^snow-covered /i.test(name);
}

// Arena's export puts the sideboard and companion under their own headings.
// Only the cards that were played count.
const HEADING = /^(about|commander|companion|deck|sideboard)$/i;
const PLAYED = ['commander', 'deck'];

// "2 Descendant of Storms", with or without the number, an x, or Arena's "(TDM) 12" at the end.
const CARD_LINE = /^(?:(\d+)\s*x?\s+)?(.+?)(?:\s+\([A-Z0-9]{2,6}\)\s*\S*)?$/;

export function parseDeck(text) {
  const deck = [];
  let section = 'deck';
  for (const line of text.split('\n').map((each) => each.trim())) {
    if (HEADING.test(line)) {
      section = line.toLowerCase();
    } else if (line && PLAYED.includes(section)) {
      const [, count, name] = line.match(CARD_LINE);
      deck.push({ n: Number(count) || 1, name });
    }
  }
  return deck;
}

export function deckToText(deck) {
  return deck.map((card) => `${card.n} ${card.name}`).join('\n');
}

export function deckSize(deck) {
  return deck.reduce((total, card) => total + card.n, 0);
}

/** Two screenshots of one deck can overlap, so this keeps the larger count of a card, not the sum. */
export function mergeDecks(first, second) {
  const cards = new Map(first.map((card) => [normalise(card.name), { ...card }]));
  for (const card of second) {
    const key = normalise(card.name);
    const n = Math.max(card.n, cards.get(key)?.n ?? 0);
    cards.set(key, { ...card, ...cards.get(key), n });
  }
  return [...cards.values()];
}

/** The colours a deck's basic lands make. */
export function deckColours(deck) {
  return sortColours(deck.map((card) => BASIC_LANDS[card.name]).filter(Boolean));
}

/** How much of the smaller deck is in the other one, from 0 to 1. Null if either has no spells to compare. */
export function deckOverlap(first, second) {
  const a = spellsIn(first);
  const b = spellsIn(second);
  if (!a.size || !b.size) return null;
  const shared = [...a].filter((name) => b.has(name)).length;
  return shared / Math.min(a.size, b.size);
}

function spellsIn(deck) {
  return new Set(
    deck.filter((card) => !isBasicLand(card.name)).map((card) => normalise(card.name)),
  );
}
