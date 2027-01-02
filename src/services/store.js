import { toDraft } from '../core/draft.js';
import { draftsToRestore } from '../core/log.js';
import { update } from '../state.js';

// The log is kept in this browser. Google Drive, if it is connected, holds a copy.

const DRAFTS = 'arena-draft-log-v1';
const DELETED = 'arena-draft-log-v1-deleted';

let onEdit = () => {};

/** Runs after the player changes something, but not when the log is replaced by a synced copy. */
export function whenEdited(listener) {
  onEdit = listener;
}

/**
 * Loads the saved drafts and shows them. Throws if the browser does not allow saving.
 * Returns whether the saved drafts were damaged. Damaged data is moved aside, not thrown away.
 */
export function openStore() {
  const wereDamaged = setAsideIfDamaged(DRAFTS, Array.isArray);
  setAsideIfDamaged(DELETED, (value) => typeof value === 'object' && !Array.isArray(value));
  // An early version saved drafts without an id. Saving once here gives them one that lasts.
  if (parse(DRAFTS, []).some((draft) => !draft?.id)) replaceLog(readLog());
  addEventListener('storage', (event) => {
    if (event.key === DRAFTS) update({ drafts: readLog().drafts });
  });
  update({ drafts: readLog().drafts, canSave: true });
  return wereDamaged;
}

export function readLog() {
  return { drafts: parse(DRAFTS, []).map(toDraft), deleted: parse(DELETED, {}) };
}

export function replaceLog({ drafts, deleted }) {
  localStorage.setItem(DRAFTS, JSON.stringify(drafts));
  localStorage.setItem(DELETED, JSON.stringify(deleted));
  update({ drafts });
}

export function saveDraft(draft) {
  saveAll(readLog(), [toDraft(draft)]);
}

export function deleteDraft(id) {
  const { drafts, deleted } = readLog();
  const draft = drafts.find((each) => each.id === id);
  deleted[id] = Math.max(Date.now(), draft?.updated ?? 0);
  replaceLog({ drafts: drafts.filter((each) => each.id !== id), deleted });
  onEdit();
}

/** Returns how many drafts were brought back. Newer ones already here are kept. */
export function restoreDrafts(backup) {
  const log = readLog();
  const restored = draftsToRestore(log.drafts, backup);
  saveAll(log, restored);
  return restored.length;
}

function saveAll({ drafts, deleted }, changed) {
  const byId = new Map(drafts.map((draft) => [draft.id, draft]));
  for (const draft of changed) {
    // Always later than the last change, even if this phone's clock is behind another's.
    const last = Math.max(byId.get(draft.id)?.updated ?? 0, deleted[draft.id] ?? 0);
    byId.set(draft.id, { ...draft, updated: Math.max(Date.now(), last + 1) });
    delete deleted[draft.id];
  }
  replaceLog({ drafts: [...byId.values()], deleted });
  onEdit();
}

function parse(key, empty) {
  return JSON.parse(localStorage.getItem(key)) ?? empty;
}

function setAsideIfDamaged(key, isValid) {
  const saved = localStorage.getItem(key);
  if (saved === null) return false;
  try {
    const value = JSON.parse(saved);
    if (value !== null && isValid(value)) return false;
  } catch {
    // Not JSON, so it is moved aside below.
  }
  localStorage.setItem(`${key}-damaged`, saved);
  localStorage.removeItem(key);
  return true;
}
