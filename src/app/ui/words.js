// How dates and amounts are written on screen.

/** "1 draft", "2 drafts" */
export function plural(count, noun) {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** "4–1" */
export function record({ wins, losses }) {
  return `${wins}–${losses}`;
}

function toLocalDate(isoDate) {
  const [year, month, day] = isoDate.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** "1 Jan 2027", in the phone's own style */
export function longDate(isoDate) {
  return toLocalDate(isoDate).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** "1 Jan" */
export function shortDate(isoDate) {
  return toLocalDate(isoDate).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function dateAndTime(time) {
  return new Date(time).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}
