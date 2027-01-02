import { byId } from './dom.js';

const SHOWN_FOR = 7000;
let timer;

/** A short message at the bottom of the screen, with a button if `action` is { label, run }. */
export function showToast(message, action = null) {
  const [text, button] = byId('toast').children;
  text.textContent = message;
  button.hidden = !action;
  button.textContent = action?.label ?? '';
  button.onclick = () => {
    hideToast();
    action.run();
  };
  byId('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(hideToast, SHOWN_FOR);
}

export function hideToast() {
  byId('toast').hidden = true;
}
