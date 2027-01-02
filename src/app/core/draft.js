import { sortColours } from './colours.js';
import { FORMATS } from './formats.js';

const VALID_ID = /^[\w-]{1,60}$/;

export function isValidId(id) {
  return typeof id === 'string' && VALID_ID.test(id);
}

function newId() {
  return `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** A date as YYYY-MM-DD, in the phone's own time zone. */
export function isoDate(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function wholeNumber(value, most) {
  return Math.min(most, Math.max(0, Math.round(Number(value)) || 0));
}

function text(value, longest) {
  return String(value || '').slice(0, longest);
}

function list(value) {
  return Array.isArray(value) ? value : [];
}

/** Turns anything read from storage, a backup or the form into a draft that is safe to show and count. */
export function toDraft(data) {
  const from = data ?? {};
  const created = Number(from.created) || Date.now();
  return {
    id: isValidId(from.id) ? from.id : newId(),
    date: /^\d{4}-\d\d-\d\d$/.test(from.date) ? from.date : isoDate(),
    set: text(from.set, 80),
    format: FORMATS.includes(from.format) ? from.format : 'Other',
    colours: sortColours(list(from.colours)),
    wins: wholeNumber(from.wins, 99),
    losses: wholeNumber(from.losses, 99),
    finished: Boolean(from.finished),
    deck: list(from.deck)
      .slice(0, 200)
      .map((card) => ({ n: wholeNumber(card?.n, 99) || 1, name: text(card?.name, 120) }))
      .filter((card) => card.name),
    notes: text(from.notes, 2000),
    created,
    updated: Number(from.updated) || created,
  };
}

/** For sorting: oldest first. */
export function byDate(a, b) {
  return a.date.localeCompare(b.date) || a.created - b.created;
}
