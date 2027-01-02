import { isValidId, toDraft } from './draft.js';

// The log is { drafts, deleted }. "deleted" holds the time each draft was deleted, by its id,
// so that a deleted draft does not come back from another copy of the log.

// Backups and the Drive file carry the app's first name. Changing it would orphan older files.
const APP = 'arena-draft-log';

/**
 * Joins two copies of the log, from two phones or a phone and a file.
 * For each draft the newest change wins, and a deletion counts as a change.
 */
export function mergeLogs(first, second) {
  const logs = [first, second].filter(Boolean);
  const deleted = latestDeletions(logs);
  const drafts = latestDrafts(logs).filter((draft) => !(deleted.get(draft.id) >= draft.updated));
  for (const draft of drafts) deleted.delete(draft.id);
  // Sorted, so that equal logs are also equal as text.
  return {
    drafts: drafts.sort((a, b) => compareText(a.id, b.id)),
    deleted: Object.fromEntries([...deleted].sort(([a], [b]) => compareText(a, b))),
  };
}

function latestDrafts(logs) {
  const latest = new Map();
  for (const draft of logs.flatMap((log) => log.drafts ?? []).map(toDraft)) {
    const known = latest.get(draft.id);
    if (!known || draft.updated > known.updated) latest.set(draft.id, draft);
  }
  return [...latest.values()];
}

function latestDeletions(logs) {
  const latest = new Map();
  for (const [id, time] of logs.flatMap((log) => Object.entries(log.deleted ?? {}))) {
    if (isValidId(id) && Number(time) > (latest.get(id) ?? 0)) latest.set(id, Number(time));
  }
  return latest;
}

function compareText(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function isSameLog(first, second) {
  return JSON.stringify(mergeLogs(first)) === JSON.stringify(mergeLogs(second));
}

/** What restoring a backup should save. A draft changed since the backup was made is left as it is. */
export function draftsToRestore(current, backup) {
  const updated = new Map(current.map((draft) => [draft.id, draft.updated]));
  return backup
    .map(toDraft)
    .filter((draft) => !updated.has(draft.id) || draft.updated > updated.get(draft.id));
}

export function logToJson({ drafts, deleted }) {
  return JSON.stringify({ app: APP, version: 2, drafts, deleted }, null, 1);
}

/** The log in a backup or Drive file, or null if the text is not one. */
export function logFromJson(json) {
  try {
    const log = JSON.parse(json);
    return log.app === APP && Array.isArray(log.drafts) ? log : null;
  } catch {
    return null;
  }
}

const COLUMNS = {
  date: (draft) => draft.date,
  set: (draft) => draft.set,
  format: (draft) => draft.format,
  colours: (draft) => draft.colours.join(''),
  wins: (draft) => draft.wins,
  losses: (draft) => draft.losses,
  finished: (draft) => (draft.finished ? 'yes' : 'no'),
  deck: (draft) => draft.deck.map((card) => `${card.n} ${card.name}`).join('; '),
  notes: (draft) => draft.notes,
};

export function draftsToCsv(drafts) {
  const rows = drafts.map((draft) => Object.values(COLUMNS).map((column) => column(draft)));
  return [Object.keys(COLUMNS), ...rows].map((row) => row.map(csvCell).join(',')).join('\n');
}

function csvCell(value) {
  // A leading = + - @ would run as a formula in a spreadsheet.
  const safe = String(value).replace(/^(?=[=+\-@])/, "'");
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}
