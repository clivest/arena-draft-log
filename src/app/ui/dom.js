export function byId(id) {
  return document.getElementById(id);
}

/** element('p', { className: 'notes' }, 'Text', child). Empty children are skipped. */
export function element(tag, properties = {}, ...children) {
  const node = Object.assign(document.createElement(tag), properties);
  node.append(...children.filter((child) => child !== null && child !== undefined));
  return node;
}

export function button(label, onclick, properties = {}) {
  return element('button', { type: 'button', textContent: label, onclick, ...properties });
}

export function svgElement(tag, attributes, text = '') {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.textContent = text;
  return node;
}

/** Shows a line of text, or hides its place if there is none. */
export function setText(id, text = '') {
  byId(id).textContent = text;
  byId(id).hidden = !text;
}
