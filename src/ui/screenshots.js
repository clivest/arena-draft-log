import { combinationName } from '../core/colours.js';
import { deckColours, deckSize } from '../core/deck.js';
import { isOver } from '../core/formats.js';
import { matchingDrafts } from '../core/matching.js';
import { NotAScreenshotError, readScreenshots } from '../reader/read-screenshots.js';
import { getCardNames } from '../services/scryfall.js';
import { state } from '../state.js';
import { button, byId, element, setText } from './dom.js';
import { fillForm, isEditing, isFormOpen, lockForm, openForm, readForm } from './form.js';
import { longDate, record } from './words.js';

const MESSAGES = {
  nothingFound:
    'Nothing could be read from that. Use a full screenshot of the deck or event page, or fill in the form by hand.',
  notAScreenshot:
    'Those do not look like full, sideways Arena screenshots. Please use uncropped ones.',
  failed: 'Reading did not work this time. Try again, or fill in the form by hand.',
  notPasted:
    'Nothing was pasted. Copy a screenshot, tap this button again, then tap Paste if your phone asks.',
  noPicture: 'There is no picture to paste. Copy a screenshot first.',
};

/** Cancels the reading that is under way, or null. */
let reading = null;

export function setUpScreenshots() {
  const picker = byId('pick');
  picker.onchange = () => {
    const files = [...picker.files];
    picker.value = ''; // so that the same files can be chosen again
    fillFromScreenshots(files);
  };
  byId('paste').hidden = !navigator.clipboard?.read;
  byId('paste').onclick = pasteFromClipboard;
  addEventListener('paste', (event) => {
    const files = [...event.clipboardData.files].filter((file) => isImage(file.type));
    if (!files.length || !isFormOpen() || reading) return;
    event.preventDefault();
    fillFromScreenshots(files);
  });
}

export function resetScreenshots() {
  reading?.abort();
  setReading(null);
  setText('read');
  byId('which').hidden = true;
}

function setReading(controller) {
  reading = controller;
  const isReading = controller !== null;
  lockForm(isReading);
  byId('pick').disabled = isReading;
  byId('paste').disabled = isReading;
  byId('pickText').textContent = isReading ? 'Reading…' : 'Choose screenshots';
}

const isImage = (type) => type.startsWith('image/');

// iPhones do not let web apps into the share menu, but they can read a copied picture after a tap.
async function pasteFromClipboard() {
  const pictures = [];
  try {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find(isImage);
      if (type) pictures.push(await item.getType(type));
    }
  } catch {
    setText('read', MESSAGES.notPasted);
    return;
  }
  if (pictures.length) fillFromScreenshots(pictures);
  else setText('read', MESSAGES.noPicture);
}

async function fillFromScreenshots(files) {
  if (!files.length) return;
  resetScreenshots();
  const controller = new AbortController();
  const { signal } = controller;
  setReading(controller);
  const onStep = (text) => {
    if (!signal.aborted) setText('read', `${text}…`);
  };
  try {
    onStep('Getting card names');
    const cardNames = await getCardNames();
    const found = await readScreenshots(files, {
      cardNames,
      setNames: state.setNames,
      signal,
      onStep,
    });
    if (!signal.aborted) showFound(found);
  } catch (error) {
    if (signal.aborted) return;
    const isWrongKind = error instanceof NotAScreenshotError;
    setText('read', isWrongKind ? MESSAGES.notAScreenshot : MESSAGES.failed);
  } finally {
    if (!signal.aborted) setReading(null);
  }
}

function showFound({ event, deck }) {
  const parts = [event && 'the record', deck.length && `${deckSize(deck)} cards`].filter(Boolean);
  if (!parts.length) {
    setText('read', MESSAGES.nothingFound);
    return;
  }
  if (event) {
    fillForm({ format: event.format });
    fillResult(event, event.format);
    if (event.set) fillForm({ set: event.set });
  }
  if (deck.length) fillForm({ deck, colours: deckColours(deck) });
  setText('read', `Read ${parts.join(' and ')}. Check it below, then save.`);
  if (!isEditing()) offerMatches({ event, deck });
}

function fillResult({ wins, losses }, format) {
  fillForm({ wins, losses, finished: isOver(format, wins, losses) });
}

/** A later screenshot of a saved draft should update that one, so that it is not counted twice. */
function offerMatches(found) {
  const matches = matchingDrafts(state.drafts, found.event, found.deck);
  if (!matches.length) return;
  const question =
    matches.length > 1
      ? 'You have drafts like this already. Is it one of these?'
      : 'You have a draft like this already. Is it the same one?';
  const updateLabel = (draft) =>
    `Update ${combinationName(draft.colours)} ${record(draft)}, ${longDate(draft.date)}`;
  byId('which').replaceChildren(
    element('p', { textContent: question }),
    ...matches.map((draft) => button(updateLabel(draft), () => updateFrom(draft, found))),
    button('No, it is a new draft', () => {
      byId('which').hidden = true;
    }),
  );
  byId('which').hidden = false;
}

/** Opens a saved draft with the new record and deck, and keeps its date, notes and colours. */
function updateFrom(draft, { event, deck }) {
  const { notes } = readForm();
  openForm(draft);
  if (notes.trim() && !draft.notes) fillForm({ notes });
  if (event) fillResult(event, draft.format);
  if (deck.length && deckSize(deck) >= deckSize(draft.deck)) {
    fillForm({ deck, colours: draft.colours.length ? draft.colours : deckColours(deck) });
  }
  const change = event ? `: ${record(draft)} becomes ${record(event)}` : '';
  setText(
    'read',
    `Updating your ${combinationName(draft.colours)} draft from ${longDate(draft.date)}${change}. Check it, then save.`,
  );
}
