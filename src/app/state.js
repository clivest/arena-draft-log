import { RECENT_SETS } from './core/event.js';

/** What the screens share. They subscribe, and redraw when it changes. */
export const state = {
  drafts: [],
  canSave: false,
  /** The draft whose deck and notes are showing in the list. */
  openDraftId: null,
  setNames: RECENT_SETS,
};

const subscribers = [];

export function subscribe(redraw) {
  subscribers.push(redraw);
}

export function update(changes) {
  Object.assign(state, changes);
  for (const redraw of subscribers) redraw();
}
