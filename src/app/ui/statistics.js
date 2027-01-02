import { groupDrafts, rankCards } from '../core/statistics.js';
import { state, subscribe } from '../state.js';
import { byId, element } from './dom.js';
import { drawProgress } from './progress.js';
import { plural, record } from './words.js';

const TOP_CARDS = 10;

let groupBy = 'colour';
let chosenSet = '';
let showAllCards = false;

export function setUpStatistics() {
  byId('setPick').onchange = (event) => {
    chosenSet = event.target.value;
    redrawFromTop();
  };
  byId('by').onclick = (event) => {
    const chosen = event.target.closest('button');
    if (!chosen) return;
    groupBy = chosen.dataset.by;
    for (const each of byId('by').children) each.ariaPressed = String(each === chosen);
    redrawFromTop();
  };
  byId('more').onclick = () => {
    showAllCards = !showAllCards;
    drawStatistics();
  };
  subscribe(drawStatistics);
}

function redrawFromTop() {
  showAllCards = false;
  drawStatistics();
}

function drawStatistics() {
  drawSetPicker();
  const drafts = chosenSet ? state.drafts.filter((draft) => draft.set === chosenSet) : state.drafts;
  byId('why').hidden = groupBy !== 'cards';
  byId('more').hidden = true;
  if (groupBy === 'cards') drawCards(drafts);
  else byId('bars').replaceChildren(...groupDrafts(drafts, groupBy).map(rateBar));
  drawProgress(drafts);
}

function drawSetPicker() {
  const newestFirst = state.drafts.toSorted((a, b) => b.date.localeCompare(a.date));
  const sets = [...new Set(newestFirst.map((draft) => draft.set).filter(Boolean))];
  if (!sets.includes(chosenSet)) chosenSet = '';
  const option = (value, textContent) => element('option', { value, textContent });
  byId('setPick').replaceChildren(
    option('', 'All sets'),
    ...sets.map((name) => option(name, name)),
  );
  byId('setPick').value = chosenSet;
}

function rateBar(group) {
  const bar = element('i');
  bar.style.setProperty('--w', `${group.rate ?? 0}%`);
  const rate = group.rate === null ? '–' : `${group.rate}%`;
  return element(
    'div',
    { className: 'bar' },
    element('span', { textContent: group.name }),
    element('span', {}, element('b', { textContent: rate }), `  ${record(group)}`),
    bar,
  );
}

function drawCards(drafts) {
  const cards = rankCards(drafts);
  byId('why').textContent = explainRanking(cards, drafts);
  byId('bars').replaceChildren(
    ...cards.slice(0, showAllCards ? cards.length : TOP_CARDS).map(cardRow),
  );
  byId('more').hidden = cards.length <= TOP_CARDS;
  byId('more').textContent = showAllCards
    ? `Show the top ${TOP_CARDS}`
    : `Show all ${cards.length} cards`;
}

function explainRanking(cards, drafts) {
  if (!cards.length) return 'Cards appear here once you have logged a deck with at least one game.';
  if (cards.length > 1 && cards.at(-1).rank === 1) {
    return 'All your cards are level for now. They separate as you log decks with different cards and results.';
  }
  const used = drafts.filter((draft) => draft.deck.length && draft.wins + draft.losses).length;
  return `How decks with each card did, from ${plural(used, 'draft')}. Cards with few games rank closer to your average.`;
}

function cardRow(card) {
  return element(
    'div',
    { className: 'card' },
    element('span', { className: 'n', textContent: card.rank }),
    element('span', { textContent: card.name }),
    element('span', { className: 'r', textContent: `${card.rate}%` }),
    element('small', { textContent: `${record(card)} in ${plural(card.drafts, 'draft')}` }),
  );
}
