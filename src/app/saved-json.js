/** What was saved under a key, or null if there is nothing there that can be read. */
export function readSavedJson(storage, key) {
  try {
    return JSON.parse(storage.getItem(key));
  } catch {
    return null;
  }
}
