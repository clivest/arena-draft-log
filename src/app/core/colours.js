export const COLOURS = ['W', 'U', 'B', 'R', 'G'];

export const COLOUR_NAMES = { W: 'White', U: 'Blue', B: 'Black', R: 'Red', G: 'Green' };

// What players call these combinations. They are labels for a deck's colours only,
// never part of the app's own name or logo.
const COMBINATIONS = {
  W: 'Mono-white',
  U: 'Mono-blue',
  B: 'Mono-black',
  R: 'Mono-red',
  G: 'Mono-green',
  WU: 'Azorius',
  UB: 'Dimir',
  BR: 'Rakdos',
  RG: 'Gruul',
  WG: 'Selesnya',
  WB: 'Orzhov',
  UR: 'Izzet',
  BG: 'Golgari',
  WR: 'Boros',
  UG: 'Simic',
  WUB: 'Esper',
  UBR: 'Grixis',
  BRG: 'Jund',
  WRG: 'Naya',
  WUG: 'Bant',
  WBG: 'Abzan',
  WUR: 'Jeskai',
  UBG: 'Sultai',
  WBR: 'Mardu',
  URG: 'Temur',
  WUBRG: 'Five-colour',
};

/** Puts colours in the usual order and drops anything that is not one. */
export function sortColours(colours) {
  return COLOURS.filter((colour) => colours.includes(colour));
}

/** "Boros" for white and red, "White-blue-black-red" where there is no usual name. */
export function combinationName(colours) {
  const sorted = sortColours(colours);
  if (!sorted.length) return 'No colours';
  const words = sorted.map((colour) => COLOUR_NAMES[colour]).join('-');
  return COMBINATIONS[sorted.join('')] ?? words[0] + words.slice(1).toLowerCase();
}
