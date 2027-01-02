import { deckOverlap } from './deck.js';
import { normalise } from './names.js';

const SAME_DECK = 0.6; // decks change a little between games
const SAME_FINISHED_DECK = 0.8; // but not once the draft is over
const SAME_DECK_ALONE = 0.9; // and a deck with no event to go with it needs to be closer still
const MOST_OFFERED = 3;

/**
 * Which saved drafts a new screenshot could belong to, likeliest first: the same event,
 * a record that can only have gone up, and much the same deck.
 */
export function matchingDrafts(drafts, event, deck) {
  return drafts
    .map((draft) => ({ draft, overlap: deckOverlap(draft.deck, deck) }))
    .filter(({ draft, overlap }) => couldBe(draft, event, overlap))
    .sort((a, b) => (b.overlap ?? 0) - (a.overlap ?? 0) || b.draft.created - a.draft.created)
    .slice(0, MOST_OFFERED)
    .map(({ draft }) => draft);
}

function couldBe(draft, event, overlap) {
  if (overlap !== null && overlap < SAME_DECK) return false;
  if (!event) return overlap !== null && (!draft.finished || overlap >= SAME_DECK_ALONE);
  if (!isSameEvent(draft, event) || !couldBecome(draft, event)) return false;
  if (!draft.finished) return true;
  const unchanged = event.wins === draft.wins && event.losses === draft.losses;
  return unchanged && overlap !== null && overlap >= SAME_FINISHED_DECK;
}

function isSameEvent(draft, event) {
  return draft.format === event.format && normalise(draft.set) === normalise(event.set);
}

function couldBecome(draft, event) {
  return event.wins >= draft.wins && event.losses >= draft.losses;
}
