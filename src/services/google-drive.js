// Keeps the draft log in one file in the user's own Google Drive. There is no server in between.
// The drive.file permission only reaches files this app created, never the rest of the Drive.
import { googleClientId } from '../config.js';
import { isSameLog, logFromJson, logToJson, mergeLogs } from '../core/log.js';
import { readSavedJson } from './saved-json.js';

const API = 'https://www.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const FILE_NAME = 'Magpick draft log.json';
// The app's first name, kept so that files made before it was renamed are still found.
const FILE_TAG = { key: 'app', value: 'arena-draft-log' };

const SIGN_IN_KEY = 'adl-oauth';
const TOKEN_KEY = 'adl-token';
const SIGN_IN_LASTS = 60 * 60 * 1000;
const TIMEOUT = 20_000;

/** `reason` is one of the keys of PROBLEMS in ui/drive-panel.js. */
export class DriveError extends Error {
  constructor(reason) {
    super(`Google Drive: ${reason}`);
    this.reason = reason;
  }
}

export const isAvailable = Boolean(googleClientId);

/** Leaves the page for Google, which comes back with the token after the # in the address. */
export function signIn(email) {
  const state = crypto.randomUUID();
  localStorage.setItem(SIGN_IN_KEY, JSON.stringify({ state, at: Date.now() }));
  const query = new URLSearchParams({
    client_id: googleClientId,
    redirect_uri: location.origin + location.pathname.replace(/index\.html$/, ''),
    response_type: 'token',
    scope: SCOPE,
    state,
  });
  if (email) query.set('login_hint', email);
  location.assign(`https://accounts.google.com/o/oauth2/v2/auth?${query}`);
}

/**
 * Call once when the page loads. Returns null for an ordinary visit, 'ok' after signing in,
 * or the reason signing in did not work.
 */
export function finishSignIn() {
  const reply = new URLSearchParams(location.hash.slice(1));
  if (!reply.has('state')) return null;
  history.replaceState(null, '', location.pathname);
  const asked = readSavedJson(localStorage, SIGN_IN_KEY);
  localStorage.removeItem(SIGN_IN_KEY);

  if (!asked) return 'otherBrowser';
  if (asked.state !== reply.get('state')) return 'expired';
  if (Date.now() - asked.at > SIGN_IN_LASTS) return 'expired';
  if (!reply.get('access_token')) return 'declined';
  if (!reply.get('scope')?.split(' ').includes(SCOPE)) return 'notAllowed';

  const seconds = Number(reply.get('expires_in')) - 60;
  const token = { token: reply.get('access_token'), until: Date.now() + seconds * 1000 };
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  return 'ok';
}

export function isSignedIn() {
  return currentToken() !== null;
}

export function signOut() {
  sessionStorage.removeItem(TOKEN_KEY);
}

export async function accountEmail() {
  const response = await request('/drive/v3/about?fields=user(emailAddress)');
  const { user } = await response.json();
  return String(user?.emailAddress ?? '');
}

/** Merges this phone's log with the file, saves the result to the file if that changed it, and returns it. */
export async function syncLog(local) {
  const fileId = await findFile();
  if (!fileId) {
    const merged = mergeLogs(local);
    await createFile(logToJson(merged));
    return merged;
  }
  const response = await request(`/drive/v3/files/${fileId}?alt=media`);
  const remote = logFromJson(await response.text());
  if (!remote) throw new DriveError('damagedFile'); // never overwrite what cannot be read
  const merged = mergeLogs(local, remote);
  if (!isSameLog(merged, remote)) await updateFile(fileId, logToJson(merged));
  return merged;
}

async function findFile() {
  const query = new URLSearchParams({
    q: `appProperties has { key='${FILE_TAG.key}' and value='${FILE_TAG.value}' } and trashed=false`,
    orderBy: 'createdTime',
    pageSize: '1',
    fields: 'files(id)',
  });
  const response = await request(`/drive/v3/files?${query}`);
  const { files } = await response.json();
  return files?.[0]?.id ?? null;
}

async function createFile(json) {
  const details = JSON.stringify({
    name: FILE_NAME,
    mimeType: 'application/json',
    appProperties: { [FILE_TAG.key]: FILE_TAG.value },
  });
  const boundary = `magpick-${crypto.randomUUID()}`;
  const type = 'Content-Type: application/json; charset=UTF-8';
  const part = (content) => `--${boundary}\r\n${type}\r\n\r\n${content}\r\n`;
  await request('/upload/drive/v3/files?uploadType=multipart&fields=id', {
    method: 'POST',
    headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    body: `${part(details)}${part(json)}--${boundary}--`,
  });
}

async function updateFile(id, json) {
  await request(`/upload/drive/v3/files/${id}?uploadType=media`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: json,
  });
}

async function request(path, options = {}) {
  const token = currentToken();
  if (!token) throw new DriveError('signedOut');
  const response = await fetch(API + path, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(TIMEOUT),
  }).catch(() => {
    throw new DriveError('offline');
  });
  if (response.status === 401) {
    signOut();
    throw new DriveError('signedOut');
  }
  if (response.status === 403) throw new DriveError('refused');
  if (!response.ok) throw new DriveError('unknown');
  return response;
}

function currentToken() {
  const saved = readSavedJson(sessionStorage, TOKEN_KEY);
  return saved?.until > Date.now() ? saved.token : null;
}
