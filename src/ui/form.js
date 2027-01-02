import { COLOUR_NAMES, COLOURS } from '../core/colours.js';
import { deckSize, deckToText, parseDeck } from '../core/deck.js';
import { toDraft } from '../core/draft.js';
import { FORMATS, isOver } from '../core/formats.js';
import { state, subscribe, update } from '../state.js';
import { trySave } from './actions.js';
import { byId, element } from './dom.js';
import { hideToast, showToast } from './toast.js';

const USUAL_DECK_SIZE = 40;
const MOST_GAMES = 99;

/** The saved draft being changed, or null for a new one. */
let editing = null;
let isLocked = false;
let onReset = () => {};

const field = (name) => byId(`f-${name}`);
const colourBox = (colour) => byId(`c-${colour}`);

/** `reset` runs whenever the form opens or closes. */
export function setUpForm({ reset }) {
  onReset = reset;
  field('format').append(...FORMATS.map((name) => element('option', { textContent: name })));
  byId('cols').append(...COLOURS.map(colourLabel));
  for (const name of ['wins', 'losses', 'format']) field(name).oninput = guessFinished;
  for (const stepper of document.querySelectorAll('[data-step]')) stepper.onclick = takeStep;
  field('deck').oninput = showDeckSize;
  byId('cancel').onclick = closeForm;
  byId('form').onsubmit = (event) => {
    event.preventDefault();
    if (!isLocked) saveForm();
  };
  subscribe(suggestSets);
}

function colourLabel(colour) {
  const box = element('input', { type: 'checkbox', id: `c-${colour}` });
  const label = element('label', {}, box, COLOUR_NAMES[colour]);
  label.dataset.colour = colour;
  return label;
}

function suggestSets() {
  const played = state.drafts.map((draft) => draft.set).filter(Boolean);
  const names = [...new Set([...played, ...state.setNames])];
  byId('sets').replaceChildren(...names.map((value) => element('option', { value })));
}

export function openForm(draft = null) {
  editing = draft;
  onReset();
  byId('formTitle').textContent = draft ? 'Edit draft' : 'Add a draft';
  fillForm(draft ?? toDraft({ format: FORMATS[0] }));
  hideToast();
  showScreen('edit');
}

function closeForm() {
  onReset();
  showScreen('home');
}

function showScreen(name) {
  byId('home').hidden = name !== 'home';
  byId('edit').hidden = name !== 'edit';
  scrollTo(0, 0);
}

export function isEditing() {
  return editing !== null;
}

export function isFormOpen() {
  return !byId('edit').hidden;
}

/** Stops the form being saved while screenshots are read. */
export function lockForm(locked) {
  isLocked = locked;
  byId('saveBtn').disabled = locked;
}

/** Fills in the parts of a draft it is given, and leaves the rest of the form as it is. */
export function fillForm({ colours, finished, deck, ...rest }) {
  for (const name of ['set', 'format', 'date', 'wins', 'losses', 'notes']) {
    if (name in rest) field(name).value = rest[name];
  }
  if (finished !== undefined) field('finished').checked = finished;
  if (colours) for (const each of COLOURS) colourBox(each).checked = colours.includes(each);
  if (deck) field('deck').value = deckToText(deck);
  showDeckSize();
}

export function readForm() {
  return {
    set: field('set').value.trim(),
    format: field('format').value,
    date: field('date').value,
    wins: Number(field('wins').value),
    losses: Number(field('losses').value),
    finished: field('finished').checked,
    colours: COLOURS.filter((colour) => colourBox(colour).checked),
    deck: parseDeck(field('deck').value),
    notes: field('notes').value,
  };
}

function saveForm() {
  const draft = toDraft({ ...editing, ...readForm() });
  if (!trySave(draft)) return;
  update({ openDraftId: draft.id });
  closeForm();
  showToast('Draft saved');
}

function takeStep({ currentTarget }) {
  const [name, step] = currentTarget.dataset.step.split(',');
  const value = Number(field(name).value) + Number(step);
  field(name).value = Math.min(MOST_GAMES, Math.max(0, value));
  guessFinished();
}

function guessFinished() {
  const { format, wins, losses } = readForm();
  field('finished').checked = isOver(format, wins, losses);
}

function showDeckSize() {
  const size = deckSize(readForm().deck);
  const isUnusual = size > 0 && size !== USUAL_DECK_SIZE;
  byId('size').className = isUnusual ? 'bad' : '';
  byId('size').textContent = size
    ? `${size} cards${isUnusual ? `, usually ${USUAL_DECK_SIZE}` : ''}`
    : '';
}
