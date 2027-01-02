/** Makes two spellings of one name compare equal: case, curly apostrophes and spacing are ignored. */
export function normalise(name) {
  return name.toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();
}

/** How many single-letter changes turn one text into another. Gives up once it passes `limit`. */
export function editDistance(from, to, limit = Infinity) {
  if (Math.abs(from.length - to.length) > limit) return limit + 1;
  let previous = Array.from({ length: to.length + 1 }, (_, i) => i);
  for (let i = 1; i <= from.length; i++) {
    const current = [i];
    for (let j = 1; j <= to.length; j++) {
      const swap = previous[j - 1] + (from[i - 1] === to[j - 1] ? 0 : 1);
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, swap);
    }
    if (Math.min(...current) > limit) return limit + 1;
    previous = current;
  }
  return previous[to.length];
}

const MOST_WORDS_DROPPED = 2;

/**
 * The real name closest to a misread one, or null if none is close.
 * Also tries without the last words, which are often misread mana symbols.
 */
export function nearestName(misread, names) {
  const words = normalise(misread).split(' ');
  let best = { name: null, score: Infinity };
  for (let dropped = 0; dropped <= MOST_WORDS_DROPPED && dropped < words.length; dropped++) {
    const text = words.slice(0, words.length - dropped).join(' ');
    const { name, distance } = closest(text, names);
    const score = distance + dropped * 0.5;
    if (score < best.score) best = { name, score };
    if (best.score === 0) break;
  }
  return best.name;
}

/** The name with the fewest letters different. Longer names are allowed more mistakes. */
function closest(text, names) {
  const limit = Math.max(1, Math.floor(text.length / 7));
  let best = { name: null, distance: Infinity };
  for (const name of names) {
    const distance = editDistance(text, normalise(name), limit);
    if (distance <= limit && distance < best.distance) best = { name, distance };
    if (best.distance === 0) break;
  }
  return best;
}
