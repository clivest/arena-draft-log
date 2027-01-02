import { COLOUR_NAMES, combinationName } from './colours.js';
import { isBasicLand } from './deck.js';
import { byDate } from './draft.js';
import { isOver, isTrophy, limitsOf } from './formats.js';
import { normalise } from './names.js';

const games = ({ wins, losses }) => wins + losses;

/** Win rate as a whole percentage, or null before any games. */
function winRate(record) {
  return games(record) ? Math.round((100 * record.wins) / games(record)) : null;
}

export function summarise(drafts) {
  const wins = drafts.reduce((total, draft) => total + draft.wins, 0);
  const losses = drafts.reduce((total, draft) => total + draft.losses, 0);
  return { drafts: drafts.length, wins, losses, rate: winRate({ wins, losses }) };
}

// A draft counts once for each of its colours, so the rows under "colour" add up to more than the total.
const GROUPS = {
  colour: (draft) =>
    draft.colours.length ? draft.colours.map((colour) => COLOUR_NAMES[colour]) : ['No colours'],
  deck: (draft) => [combinationName(draft.colours)],
  set: (draft) => [draft.set || 'No set'],
  format: (draft) => [draft.format],
};

/** Win rates for each colour, deck, set or format, most played first. */
export function groupDrafts(drafts, by) {
  const groups = new Map();
  for (const draft of drafts) {
    for (const name of GROUPS[by](draft)) {
      groups.set(name, [...(groups.get(name) ?? []), draft]);
    }
  }
  return [...groups]
    .map(([name, members]) => ({ name, ...summarise(members) }))
    .sort((a, b) => b.drafts - a.drafts || (b.rate ?? -1) - (a.rate ?? -1));
}

// A card's score starts as this many games at the player's average, so one lucky draft does not top the list.
const STARTING_GAMES = 10;

/**
 * Ranks cards by how the decks holding them did.
 * Single games are not seen, so this cannot know whether a card was drawn.
 */
export function rankCards(drafts) {
  const overall = summarise(drafts);
  const average = games(overall) ? overall.wins / games(overall) : 0;
  const score = (card) => (card.wins + STARTING_GAMES * average) / (games(card) + STARTING_GAMES);

  const cards = [...cardRecords(drafts).values()]
    .map((card) => ({ ...card, rate: winRate(card), score: score(card) }))
    .sort((a, b) =>
      isLevel(a, b) ? games(b) - games(a) || a.name.localeCompare(b.name) : b.score - a.score,
    );
  for (const [i, card] of cards.entries()) {
    const above = cards[i - 1];
    card.rank = above && isLevel(above, card) ? above.rank : i + 1;
  }
  return cards;
}

function isLevel(a, b) {
  return Math.abs(a.score - b.score) < 1e-9;
}

function cardRecords(drafts) {
  const records = new Map();
  for (const draft of drafts.filter(games)) {
    const names = new Map(draft.deck.map((card) => [normalise(card.name), card.name]));
    for (const [key, name] of names) {
      if (isBasicLand(name)) continue;
      const record = records.get(key) ?? { name, drafts: 0, wins: 0, losses: 0 };
      record.drafts += 1;
      record.wins += draft.wins;
      record.losses += draft.losses;
      records.set(key, record);
    }
  }
  return records;
}

const DRAFTS_PER_POINT = 5;

/** How a player is doing over time. Each point is the win rate across that draft and up to four before it. */
export function trackProgress(drafts) {
  const played = drafts.filter(games).sort(byDate);
  const points = played.map((draft, i) => {
    const recent = summarise(played.slice(Math.max(0, i - DRAFTS_PER_POINT + 1), i + 1));
    return { ...recent, draft, rate: (100 * recent.wins) / games(recent) };
  });
  // Only finished events with a fixed end can be compared for trophies and average wins.
  const runs = drafts.filter(
    (draft) =>
      limitsOf(draft.format) && (draft.finished || isOver(draft.format, draft.wins, draft.losses)),
  );
  return {
    points,
    runs: runs.length,
    trophies: runs.filter(isTrophy).length,
    averageWins: runs.length ? summarise(runs).wins / runs.length : null,
  };
}
