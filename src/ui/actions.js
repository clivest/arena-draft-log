// Changes to saved drafts, with a message if they work or fail.
import { isOver } from '../core/formats.js';
import { deleteDraft, saveDraft } from '../services/store.js';
import { state } from '../state.js';
import { showToast } from './toast.js';
import { record } from './words.js';

/** Returns whether the draft was saved. */
export function trySave(draft) {
  if (!state.canSave) {
    showToast('Saving is not available here.');
    return false;
  }
  try {
    saveDraft(draft);
    return true;
  } catch {
    showToast('That did not save. Please try again.');
    return false;
  }
}

export function addResult(draft, { wins = 0, losses = 0 }) {
  const changed = { ...draft, wins: draft.wins + wins, losses: draft.losses + losses };
  changed.finished = isOver(changed.format, changed.wins, changed.losses);
  if (trySave(changed)) showToast(`Now ${record(changed)}`, undoTo(draft));
}

export function removeDraft(draft) {
  try {
    deleteDraft(draft.id);
    showToast('Draft deleted', undoTo(draft));
  } catch {
    showToast('That did not delete. Please try again.');
  }
}

function undoTo(draft) {
  return { label: 'Undo', run: () => trySave(draft) };
}

export async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(message);
  } catch {
    showToast('Copying was blocked here.');
  }
}
