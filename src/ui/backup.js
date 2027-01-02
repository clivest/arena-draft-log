import { isoDate } from '../core/draft.js';
import { draftsToCsv, logFromJson, logToJson } from '../core/log.js';
import { readLog, restoreDrafts } from '../services/store.js';
import { state } from '../state.js';
import { copyText } from './actions.js';
import { byId, element } from './dom.js';
import { showToast } from './toast.js';
import { plural } from './words.js';

const MINUTE = 60_000;

export function setUpBackup() {
  byId('copyCsv').onclick = () =>
    copyText(draftsToCsv(state.drafts), 'Copied. Paste it into a spreadsheet.');
  byId('backup').onclick = () => download(`magpick-${isoDate()}.json`, logToJson(readLog()));
  byId('restore').onchange = ({ target }) => {
    const [file] = target.files;
    if (file && state.canSave) restore(file);
    target.value = ''; // so that the same file can be chosen again
  };
}

function download(filename, json) {
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  element('a', { href: url, download: filename }).click();
  setTimeout(() => URL.revokeObjectURL(url), MINUTE);
}

async function restore(file) {
  const backup = logFromJson(await file.text());
  if (!backup) {
    showToast('That file is not a Magpick backup.');
    return;
  }
  try {
    const restored = restoreDrafts(backup.drafts);
    const kept = backup.drafts.length - restored;
    const note = kept ? `. ${kept} already here and up to date` : '';
    showToast(`${plural(restored, 'draft')} restored${note}`);
  } catch {
    showToast('The backup could not be saved here. Please try again.');
  }
}
