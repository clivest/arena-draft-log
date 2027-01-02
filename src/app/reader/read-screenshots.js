import { mergeDecks } from '../core/deck.js';
import { readDeckPage } from './deck-page.js';
import { findWinLabels, readEventPage } from './event-page.js';
import { loadScreenshot } from './image.js';
import { createTextReader } from './text.js';

// A full, sideways phone screenshot is at least this wide once it is scaled.
const NARROWEST = 1400;

export class NotAScreenshotError extends Error {}

/**
 * Reads Arena screenshots on the phone. Nothing is uploaded.
 * Returns { event, deck }: event is null if there was no event page, and deck is empty if there was no deck.
 */
export async function readScreenshots(files, { cardNames, setNames, signal, onStep }) {
  const readText = createTextReader(signal);
  let event = null;
  let deck = [];
  for (const [i, file] of files.entries()) {
    const step = (text) =>
      onStep(
        files.length > 1 ? `Screenshot ${i + 1} of ${files.length}: ${text}` : capitalise(text),
      );
    step('getting the reader ready');
    const screenshot = await loadScreenshot(file);
    if (screenshot.width < NARROWEST) throw new NotAScreenshotError();

    const winLabels = await findWinLabels(screenshot, readText);
    if (winLabels) {
      step('reading the record');
      event = await readEventPage(screenshot, winLabels, { readText, setNames });
    } else {
      const cards = await readDeckPage(screenshot, { readText, cardNames, onStep: step });
      deck = mergeDecks(deck, cards);
    }
  }
  return { event, deck };
}

function capitalise(text) {
  return text[0].toUpperCase() + text.slice(1);
}
