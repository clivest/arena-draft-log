// Drafts are always saved on the phone first, then synced when Google allows it.
import { isSameLog, mergeLogs } from '../core/log.js';
import * as drive from '../services/google-drive.js';
import { readSavedJson } from '../services/saved-json.js';
import { readLog, replaceLog, whenEdited } from '../services/store.js';
import { byId, setText } from './dom.js';
import { showToast } from './toast.js';
import { dateAndTime } from './words.js';

const LINK_KEY = 'adl-drive';

const PROBLEMS = {
  signedOut: '',
  offline: 'Google Drive could not be reached. Your drafts are still saved on this phone.',
  unknown:
    'Google Drive had a problem. Your drafts are still saved on this phone. Try again later.',
  refused:
    'Google Drive refused the change. Check that your Drive is not full, and that the Google Drive API is turned on.',
  damagedFile:
    'The draft log file in your Drive could not be read, so it was left alone. In Google Drive, restore an earlier version of it, or move it to the bin to start a new one.',
  declined: 'Google Drive was not connected.',
  notAllowed: 'To save to Drive, leave the Google Drive box ticked on the Google page.',
  expired: 'That sign-in had expired. Please try again.',
  otherBrowser:
    'Google sent you back to a different browser from the one you started in. Open Magpick in Safari and connect from there.',
};

/** { email, at: when it last synced, dirty: whether there are changes to send }, or null if not connected. */
let link = null;
let isSyncing = false;
let syncAgain = false;
let problem = '';

export function setUpDrive() {
  if (!drive.isAvailable) return;
  link = readSavedJson(localStorage, LINK_KEY);
  byId('driveGo').onclick = () => {
    if (link && drive.isSignedIn()) sync();
    else drive.signIn(link?.email);
  };
  byId('driveOff').onclick = disconnect;
  whenEdited(() => {
    if (!link) return;
    setLink({ ...link, dirty: true });
    if (drive.isSignedIn()) sync();
  });
  startUp(drive.finishSignIn());
  byId('drive').hidden = false;
  drawPanel();
}

function startUp(signInResult) {
  if (signInResult === 'ok') {
    if (!link) setLink({ dirty: true });
    sync();
  } else if (signInResult) {
    problem = PROBLEMS[signInResult];
    if (!link) setText('msg', problem);
  } else if (link && drive.isSignedIn()) {
    sync();
  }
}

function disconnect() {
  drive.signOut();
  problem = '';
  setLink(null);
  showToast('Disconnected. The file stays in your Drive.');
}

function setLink(value) {
  link = value;
  if (link) localStorage.setItem(LINK_KEY, JSON.stringify(link));
  else localStorage.removeItem(LINK_KEY);
  drawPanel();
}

async function sync() {
  if (isSyncing) {
    syncAgain = true;
    return;
  }
  isSyncing = true;
  syncAgain = false;
  problem = '';
  drawPanel();
  try {
    const synced = await drive.syncLog(readLog());
    const log = mergeLogs(readLog(), synced); // keeps anything logged while this was running
    replaceLog(log);
    const email = link?.email || (await drive.accountEmail().catch(() => ''));
    isSyncing = false;
    if (!link) return drawPanel(); // disconnected while this was running
    const dirty = syncAgain || !isSameLog(readLog(), synced);
    setLink({ email, at: Date.now(), dirty });
    if (dirty) sync();
  } catch (error) {
    isSyncing = false;
    problem = PROBLEMS[error.reason] ?? PROBLEMS.unknown;
    drawPanel();
  }
}

function drawPanel() {
  const isDue = Boolean(link?.dirty);
  byId('driveText').textContent = describe();
  byId('driveGo').textContent = link ? 'Sync now' : 'Connect Google Drive';
  byId('driveGo').disabled = isSyncing;
  byId('driveGo').className = !link || isDue ? 'go' : '';
  byId('driveOff').hidden = !link || isSyncing;
  byId('drive').classList.toggle('due', isDue && !drive.isSignedIn() && !isSyncing);
}

function describe() {
  if (!link) {
    return 'Keep your log in your own Google Drive, so it is there when you change phones.';
  }
  if (isSyncing) return 'Syncing with Google Drive…';
  if (problem) return problem;
  if (link.dirty) return 'You have changes that are not in Google Drive yet.';
  const account = link.email ? ` for ${link.email}` : '';
  return `Saved in Google Drive${account}, ${dateAndTime(link.at)}.`;
}
