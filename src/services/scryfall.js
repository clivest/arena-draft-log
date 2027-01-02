// Real card and set names, used to correct small misreadings.
// Without them (offline, say) the app keeps the names as they were read.
import { update } from '../state.js';

const API = 'https://api.scryfall.com';
const KEEP_FOR = 7 * 24 * 60 * 60 * 1000;
const TIMEOUT = 12_000;
const DRAFTABLE_SETS = ['core', 'expansion', 'masters', 'draft_innovation', 'alchemy'];

let cardNames = [];
let loading;

export function startLoadingNames() {
  loading = Promise.allSettled([loadCardNames(), loadSetNames()]);
}

/** Waits for the names to load or fail. The list is empty if it could not be downloaded. */
export async function getCardNames() {
  await loading;
  return cardNames;
}

async function loadCardNames() {
  cardNames = await cached('adl-cards', '/catalog/card-names', ({ data }) => [
    // Cards with two halves are listed as "One // Other", but show one name at the top.
    ...new Set(data.flatMap((name) => name.split(' // '))),
  ]);
}

async function loadSetNames() {
  const setNames = await cached('adl-sets', '/sets', ({ data }) =>
    data.filter((set) => DRAFTABLE_SETS.includes(set.set_type)).map((set) => set.name),
  );
  update({ setNames });
}

async function cached(key, path, pickNames) {
  const saved = readCache(key);
  if (saved) return saved;
  const response = await fetch(API + path, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!response.ok) throw new Error(`Scryfall answered ${response.status}`);
  const list = pickNames(await response.json());
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), list }));
  } catch {
    // No room to keep them, so they are downloaded again next time.
  }
  return list;
}

function readCache(key) {
  try {
    const { at, list } = JSON.parse(localStorage.getItem(key));
    return Date.now() - at < KEEP_FOR ? list : null;
  } catch {
    return null;
  }
}
