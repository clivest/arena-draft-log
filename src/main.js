import { isAvailable as canUseDrive } from './services/google-drive.js';
import { startLoadingNames } from './services/scryfall.js';
import { openStore } from './services/store.js';
import { update } from './state.js';
import { setUpBackup } from './ui/backup.js';
import { byId, setText } from './ui/dom.js';
import { setUpDrive } from './ui/drive-panel.js';
import { setUpForm } from './ui/form.js';
import { setUpHome } from './ui/home.js';
import { setUpProgress } from './ui/progress.js';
import { resetScreenshots, setUpScreenshots } from './ui/screenshots.js';
import { setUpStatistics } from './ui/statistics.js';

const MESSAGES = {
  damaged:
    'The drafts saved on this phone were damaged and could not be opened. To get them back, use Google Drive or a saved backup below.',
  blocked:
    'This browser is blocking saved data, so drafts cannot be kept. Private browsing can cause this.',
  withDrive:
    'Your screenshots never leave your phone. Drafts are saved in this browser, and in your Google Drive if you connect it. Without Drive, save a backup now and then, because browsers can clear saved data.',
  withoutDrive:
    'Your drafts stay in this browser and your screenshots never leave your phone. Add this page to your Home Screen and save a backup now and then, because browsers can clear saved data.',
};

setUpHome();
setUpStatistics();
setUpProgress();
setUpForm({ reset: resetScreenshots });
setUpScreenshots();
setUpBackup();
byId('where').textContent = canUseDrive ? MESSAGES.withDrive : MESSAGES.withoutDrive;

startLoadingNames();
if (openDrafts()) setUpDrive();

/** Returns whether this browser can keep drafts. */
function openDrafts() {
  try {
    if (openStore()) setText('msg', MESSAGES.damaged);
    return true;
  } catch {
    update({ canSave: false });
    setText('msg', MESSAGES.blocked);
    return false;
  }
}
