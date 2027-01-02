import { parseEventTitle } from '../core/event.js';
import { cutOut, invert, pixelsOf } from './image.js';

// The event page shows the rewards along a line, with "0 Wins", "1 Win" and so on below them.
const LABELS = { left: 600, top: 1082, height: 48, zoom: 2 };
const PROGRESS_LINE = { top: 1070, height: 10 };
const TITLE = { x: 440, y: 180, height: 78 };
const LOSSES = { fromRight: 620, y: 930, width: 480, height: 75 };
const LOSS_GEMS = { fromRight: [515, 423, 331], y: 885, width: 24, height: 20 };

/** Where "0 Wins" sits and how far apart the steps are, or null if this is not an event page. */
export async function findWinLabels(screenshot, readText) {
  const { left, top, height, zoom } = LABELS;
  const row = { x: left, y: top, width: Math.min(1300, screenshot.width - 1100), height };
  const { words } = await readText(cutOut(screenshot, row, { zoom, tone: invert }));
  const labels = words
    .map((word, i) => ({
      isLabel: /^\W*[0-9OoIl]?\W*w[il1]ns?\W*$/i.test(word.text),
      x: left + (word.bbox.x0 + word.bbox.x1) / 2 / zoom - 14,
      wins: numberBefore(word.text) ?? numberIn(words[i - 1]?.text),
    }))
    .filter((label) => label.isLabel);
  if (labels.length < 3) return null;

  // One or two labels are often misread, so the middle value of all of them is used.
  const pitch = middle(labels.slice(1).map((label, i) => label.x - labels[i].x));
  const numbered = labels.filter((label) => label.wins !== null);
  const zero = numbered.length
    ? middle(numbered.map((label) => label.x - label.wins * pitch))
    : labels[0].x;
  return { zero, pitch, mostWins: Math.round((labels.at(-1).x - zero) / pitch) };
}

/** The number in "4Wins", which is sometimes read as one word. */
function numberBefore(text) {
  return toNumber(text.match(/^\W*([0-9OoIl])\W*w/i)?.[1]);
}

function numberIn(text = '') {
  return toNumber(text.match(/^\W*([0-9OoIl])\W*$/)?.[1]);
}

/** Zero and one are often read as letters. */
function toNumber(character) {
  if (!character) return null;
  return Number(character.replace(/o/i, '0').replace(/[il]/i, '1'));
}

function middle(numbers) {
  return numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
}

/** The { format, set, wins, losses } in an event screenshot. */
export async function readEventPage(screenshot, winLabels, { readText, setNames }) {
  const title = { ...TITLE, width: Math.min(1100, screenshot.width - 1000) };
  const { text } = await readText(cutOut(screenshot, title, { zoom: 2, tone: invert }));
  return {
    ...parseEventTitle(text, setNames),
    wins: findWins(screenshot, winLabels),
    losses: (await readLosses(screenshot, readText)) ?? countLossGems(screenshot),
  };
}

/**
 * The progress line is orange up to the current number of wins. This follows it from the left and stops
 * where it stops, so that orange artwork further along is not mistaken for it.
 */
function findWins(screenshot, { zero, pitch, mostWins }) {
  const { top, height } = PROGRESS_LINE;
  const pixels = pixelsOf(screenshot, { x: 0, y: top, width: screenshot.width, height });
  const isLine = (x) => {
    let orange = 0;
    for (let y = 0; y < height; y++) {
      const [red, , blue] = pixels.at(x, y);
      if (red > 170 && red - blue > 55) orange += 1;
    }
    return orange >= 2;
  };

  const start = Math.round(zero) - 10;
  let end = zero;
  for (let x = start, last = start + 20; x < screenshot.width && x - last < 30; x++) {
    if (isLine(x)) {
      last = x;
      end = x;
    }
  }
  const wins = Math.round((end - 20 - zero) / pitch);
  return Math.max(0, Math.min(mostWins, wins));
}

async function readLosses(screenshot, readText) {
  const { fromRight, ...size } = LOSSES;
  const words = { ...size, x: screenshot.width - fromRight };
  const { text } = await readText(cutOut(screenshot, words, { zoom: 2, tone: invert }));
  const losses = text.match(/(\d)\s*loss/i)?.[1];
  return losses ? Number(losses) : null;
}

/** Used when the words cannot be read: each loss lights an orange gem above them. */
function countLossGems(screenshot) {
  const { fromRight, y, width, height } = LOSS_GEMS;
  const isLit = (distance) => {
    const x = screenshot.width - distance - width / 2;
    const pixels = pixelsOf(screenshot, { x, y, width, height });
    let orange = 0;
    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) {
        const [red, , blue] = pixels.at(column, row);
        orange += red - blue;
      }
    }
    return orange / (width * height) > 60;
  };
  return fromRight.filter(isLit).length;
}
