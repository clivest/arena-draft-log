import { nearestName } from './names.js';

/** Used until the full list has been downloaded, or when there is no connection. */
export const RECENT_SETS = [
  'Aetherdrift',
  'Avatar: The Last Airbender',
  'Bloomburrow',
  'Duskmourn: House of Horror',
  'Edge of Eternities',
  'Final Fantasy',
  'Foundations',
  'Lorwyn Eclipsed',
  'Tarkir: Dragonstorm',
];

// Longer names come first, because "sealed" is also part of "traditional sealed".
const FORMAT_WORDS = [
  [/quick draft/i, 'Quick Draft'],
  [/premier draft/i, 'Premier Draft'],
  [/traditional draft/i, 'Traditional Draft'],
  [/trad(itional)? sealed/i, 'Traditional Sealed'],
  [/pick[- ]two draft/i, 'Pick-Two Draft'],
  [/sealed/i, 'Sealed'],
  [/draft/i, 'Other'],
];

/** Splits an event page's title, such as "QUICK DRAFT TARKIR: DRAGONSTORM", into its format and set. */
export function parseEventTitle(title, setNames = RECENT_SETS) {
  const line = title.replace(/\s+/g, ' ').trim();
  const [words, format] = FORMAT_WORDS.find(([pattern]) => pattern.test(line)) ?? [null, 'Other'];
  const set = tidySetName(words ? textAround(line, words) : line);
  return { format, set: set && (nearestName(set, setNames) ?? titleCase(set)) };
}

/** The set follows the format. Anything before it is usually the event's icon, misread as letters. */
function textAround(line, pattern) {
  const found = line.match(pattern);
  return line.slice(found.index + found[0].length).trim() || line.slice(0, found.index);
}

function tidySetName(name) {
  return name.replace(/[^\p{L}\p{N}:'’,.&! -]/gu, '').replace(/^[\s:-]+|[\s:-]+$/g, '');
}

const SMALL_WORDS = ['of', 'the', 'and', 'in', 'to', 'for', 'a', 'on'];

function titleCase(name) {
  return name
    .toLowerCase()
    .split(' ')
    .map((word, i) =>
      i > 0 && SMALL_WORDS.includes(word) ? word : word.charAt(0).toUpperCase() + word.slice(1),
    )
    .join(' ');
}
