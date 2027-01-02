import { combinationName } from '../core/colours.js';
import { deckToText } from '../core/deck.js';
import { byDate } from '../core/draft.js';
import { isTrophy, limitsOf } from '../core/formats.js';
import { summarise } from '../core/statistics.js';
import { state, subscribe, update } from '../state.js';
import { addResult, copyText, removeDraft } from './actions.js';
import { button, byId, element } from './dom.js';
import { openForm } from './form.js';
import { longDate, plural, record } from './words.js';

export function setUpHome() {
  byId('add').onclick = () => openForm();
  subscribe(drawHome);
}

function drawHome() {
  const { drafts, openDraftId } = state;
  drawHeadline(summarise(drafts));
  byId('stats').hidden = !drafts.length;
  byId('listHead').hidden = !drafts.length;
  byId('empty').hidden = drafts.length > 0 || !state.canSave;
  const newestFirst = drafts.toSorted(byDate).reverse();
  byId('list').replaceChildren(
    ...newestFirst.map((draft) => draftCard(draft, draft.id === openDraftId)),
  );
}

function drawHeadline(summary) {
  const { drafts, rate } = summary;
  const figure = rate === null ? ['–'] : [rate, element('small', { textContent: '%' })];
  byId('rate').replaceChildren(...figure);
  byId('rate').classList.toggle('full', rate === 100);
  byId('wl').textContent = drafts ? record(summary) : '';
  byId('count').textContent = drafts ? `in ${plural(drafts, 'draft')}` : 'No drafts yet';
}

function draftCard(draft, isOpen) {
  const card = element('article', { className: 'run' }, draftHeading(draft, isOpen), pips(draft));
  if (!draft.finished) card.append(resultButtons(draft));
  if (isOpen) card.append(...draftDetails(draft));
  return card;
}

function draftHeading(draft, isOpen) {
  const facts = [draft.set, draft.format, longDate(draft.date), !draft.finished && 'in progress'];
  const heading = element(
    'button',
    { type: 'button', onclick: () => update({ openDraftId: isOpen ? null : draft.id }) },
    element('h3', { textContent: combinationName(draft.colours) }),
    element('span', { className: 'rec', textContent: record(draft) }),
    element('span', { className: 'sub', textContent: facts.filter(Boolean).join(' · ') }),
  );
  heading.setAttribute('aria-expanded', isOpen);
  return heading;
}

/** One mark for each win and loss, with empty ones for those still to come. */
function pips(draft) {
  const { wins, losses } = draft;
  const limits = limitsOf(draft.format) ?? { wins, losses };
  const marks = (count, most, filled, empty) =>
    Array.from({ length: Math.max(count, most) }, (_, i) =>
      element('i', { className: i < count ? filled : empty }),
    );
  return element(
    'div',
    { className: isTrophy(draft) ? 'pips won' : 'pips', ariaHidden: 'true' },
    ...marks(wins, limits.wins, 'w', ''),
    element('i', { className: 'gap' }),
    ...marks(losses, limits.losses, 'l', 'x'),
  );
}

function resultButtons(draft) {
  return element(
    'div',
    { className: 'acts' },
    button('Won a game', () => addResult(draft, { wins: 1 })),
    button('Lost a game', () => addResult(draft, { losses: 1 })),
  );
}

function draftDetails(draft) {
  const { deck, notes } = draft;
  const cards = deck.map((card) =>
    element('li', {}, element('b', { textContent: card.n }), card.name),
  );
  const copyDeck = () => copyText(`Deck\n${deckToText(deck)}`, 'Deck copied');
  return [
    deck.length && element('ul', { className: 'deck' }, ...cards),
    notes && element('p', { className: 'notes', textContent: notes }),
    element(
      'div',
      { className: 'acts' },
      button('Edit', () => openForm(draft)),
      deck.length ? button('Copy deck', copyDeck) : null,
      button('Delete', () => removeDraft(draft)),
    ),
  ].filter(Boolean);
}
