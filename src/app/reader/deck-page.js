import { BASIC_LAND_NAMES } from '../core/deck.js';
import { nearestName } from '../core/names.js';
import { blackAbove, brightness, cutOut, HEIGHT, pixelsOf, stretchContrast } from './image.js';
import { ONE_WORD } from './text.js';

// On the deck page, cards overlap in columns. Each shows at least the bar with its name.
const FIRST_NAME_BAR = 316;
const BAR_TO_BAR = 102;
const MOST_IN_COLUMN = 8;
const LOWEST_NAME_BAR = HEIGHT - 40;

/** The cards in a deck screenshot, as { n, name }. */
export async function readDeckPage(screenshot, { readText, cardNames, onStep }) {
  const deck = [];
  const columns = findColumns(screenshot);
  for (const [i, left] of columns.entries()) {
    onStep(`reading column ${i + 1} of ${columns.length}`);
    for (let row = 0; row < MOST_IN_COLUMN; row++) {
      const card = { left, top: FIRST_NAME_BAR + BAR_TO_BAR * row };
      if (card.top > LOWEST_NAME_BAR) break;
      const name = await readName(screenshot, card, { readText, cardNames });
      if (!name) break;
      deck.push({ n: await readCount(screenshot, card, { readText, name }), name });
    }
  }
  return deck;
}

/** Left edges of the columns: bright runs about one card wide, along the first row of name bars. */
function findColumns(screenshot) {
  const strip = { x: 0, y: FIRST_NAME_BAR - 10, width: screenshot.width, height: 20 };
  const pixels = pixelsOf(screenshot, strip);
  const isBright = (x) => {
    let total = 0;
    for (let y = 0; y < strip.height; y++) total += brightness(...pixels.at(x, y));
    return total / strip.height > 60;
  };

  const columns = [];
  let start = null;
  let lastBright = 0;
  for (let x = 0; x <= strip.width; x++) {
    if (x < strip.width && isBright(x)) {
      start ??= x;
      lastBright = x;
    } else if (start !== null && x - lastBright > 12) {
      const width = lastBright - start;
      if (width > 235 && width < 285) columns.push(start);
      start = null;
    }
  }
  return columns;
}

// A name that is unclear at one size is often clear at another, or a pixel higher or lower.
const NAME_TRIES = [
  { zoom: 3, shift: 0 },
  { zoom: 4, shift: 1 },
  { zoom: 2, shift: 0 },
  { zoom: 4, shift: -1 },
];

/** The name on a card, or null if there is no card here or its name cannot be read. */
async function readName(screenshot, { left, top }, { readText, cardNames }) {
  for (const { zoom, shift } of NAME_TRIES) {
    const bar = { x: left + 8, y: top - 14 + shift, width: 197, height: 29 };
    const reading = await readText(
      cutOut(screenshot, bar, { zoom, tone: stretchContrast, margin: 6 }),
    );
    if (isTypeLine(reading.text)) return null;
    const name = nameFrom(reading, cardNames);
    if (name) return name;
  }
  return readLandName(screenshot, { left, top }, readText);
}

// Below the last card of a column come its picture, type line and rules text. The column ends there.
const TYPE_LINE =
  /^\W*(Legendary |Basic |Artifact |Token )*(Creature|Land|Instant|Sorcery|Enchantment|Planeswalker)\b\s*([-~—–]|$)/;

function isTypeLine(text) {
  return TYPE_LINE.test(text.trim());
}

function nameFrom({ text, words, confidence }, cardNames) {
  const clearWords = words.filter(
    (word) => word.confidence > 55 && /[a-z]{2}|^[a-z]$/i.test(word.text),
  );
  const clear = trimSymbols(clearWords.map((word) => word.text).join(' '));
  for (const attempt of [clear, trimSymbols(text)]) {
    const name = attempt.length > 3 && nearestName(attempt, cardNames);
    if (name) return name;
  }
  // No real name is close. Keep the reading only if it is clear, and more so if it should have matched.
  const needed = cardNames.length ? 75 : 60;
  const isClear = clear.length > 3 && /^[A-Z]/.test(clear) && confidence >= needed;
  return isClear ? clear : null;
}

function trimSymbols(text) {
  return text.replace(/^[^A-Za-z]+|[^A-Za-z']+$/g, '');
}

/** Short names on a long bar can be missed, so this looks for a basic land on its own. */
async function readLandName(screenshot, { left, top }, readText) {
  const startOfBar = { x: left + 8, y: top - 14, width: 112, height: 29 };
  for (const zoom of [2, 3, 4]) {
    const picture = cutOut(screenshot, startOfBar, { zoom, tone: stretchContrast, margin: 8 });
    const { text } = await readText(picture, { layout: ONE_WORD });
    const letters = text.replace(/[^a-z]/gi, '');
    const name = letters.length > 3 && nearestName(letters, BASIC_LAND_NAMES);
    if (name) return name;
  }
  return null;
}

const COUNT_TRIES = [
  { cut: 235, zoom: 2 },
  { cut: 205, zoom: 2 },
  { cut: 235, zoom: 3 },
  { cut: 220, zoom: 3 },
];

/**
 * The number on a card's "x2" badge, or 1 if it has none, as most do not.
 * Two readings that agree settle it. Otherwise the first number found is used.
 */
async function readCount(screenshot, { left, top }, { readText, name }) {
  const badge = { x: left + 150, y: top + 20, width: 97, height: 42 };
  const most = BASIC_LAND_NAMES.includes(name) ? 19 : 9;
  const seen = [];
  for (const { cut, zoom } of COUNT_TRIES) {
    const picture = cutOut(screenshot, badge, { zoom, tone: blackAbove(cut), margin: 20 });
    const { text } = await readText(picture, { letters: 'x0123456789' });
    const count = Number(text.match(/x\s*([1-9]\d?)/)?.[1]);
    if (!count || count > most) continue;
    if (seen.includes(count)) return count;
    seen.push(count);
  }
  return seen[0] ?? 1;
}
