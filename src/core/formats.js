export const FORMATS = [
  'Quick Draft',
  'Premier Draft',
  'Traditional Draft',
  'Pick-Two Draft',
  'Sealed',
  'Traditional Sealed',
  'Other',
];

// Events that end at a fixed number of wins or losses.
const LIMITS = {
  'Quick Draft': { wins: 7, losses: 3 },
  'Premier Draft': { wins: 7, losses: 3 },
  Sealed: { wins: 7, losses: 3 },
};

/** The wins and losses that end an event, or undefined if the format has no fixed end. */
export function limitsOf(format) {
  return LIMITS[format];
}

export function isOver(format, wins, losses) {
  const limits = limitsOf(format);
  return Boolean(limits) && (wins >= limits.wins || losses >= limits.losses);
}

/** True for a run that reached the most wins its event allows. */
export function isTrophy({ format, wins }) {
  const limits = limitsOf(format);
  return Boolean(limits) && wins >= limits.wins;
}
