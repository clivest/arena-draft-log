// Every screenshot is scaled to this height, so positions elsewhere in the reader are in these pixels.
export const HEIGHT = 1170;

export async function loadScreenshot(file) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.height = HEIGHT;
    canvas.width = Math.round((image.naturalWidth * HEIGHT) / image.naturalHeight);
    const context = contextOf(canvas);
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, HEIGHT);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function contextOf(canvas) {
  return canvas.getContext('2d', { willReadFrequently: true });
}

/** The colours of an area, as { at(x, y) → [red, green, blue] } measured from its top left corner. */
export function pixelsOf(canvas, { x, y, width, height }) {
  const { data } = contextOf(canvas).getImageData(x, y, width, height);
  return {
    at(column, row) {
      const i = (row * width + column) * 4;
      return [data[i], data[i + 1], data[i + 2]];
    },
  };
}

export function brightness(red, green, blue) {
  return red * 0.299 + green * 0.587 + blue * 0.114;
}

// Ways to make text easier to read. Each takes a grey value, and the darkest and lightest in the piece.
export const stretchContrast = (grey, darkest, lightest) =>
  (255 * (grey - darkest)) / Math.max(1, lightest - darkest);
export const invert = (grey) => 255 - grey;
export const blackAbove = (cut) => (grey) => (grey > cut ? 0 : 255);

/** Cuts out an area, enlarges it, turns it grey and applies `tone` to it. */
export function cutOut(source, { x, y, width, height }, { zoom, tone, margin = 0 }) {
  const wide = width * zoom;
  const high = height * zoom;
  const canvas = document.createElement('canvas');
  canvas.width = wide + margin * 2;
  canvas.height = high + margin * 2;
  const context = contextOf(canvas);
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, x, y, width, height, margin, margin, wide, high);

  const image = context.getImageData(margin, margin, wide, high);
  const { data } = image;
  let darkest = 255;
  let lightest = 0;
  for (let i = 0; i < data.length; i += 4) {
    // Measured before it is stored, because storing rounds it, and faint text is read worse then.
    const grey = brightness(data[i], data[i + 1], data[i + 2]);
    darkest = Math.min(darkest, grey);
    lightest = Math.max(lightest, grey);
    data[i] = grey;
  }
  for (let i = 0; i < data.length; i += 4) {
    data[i] = tone(data[i], darkest, lightest);
    data[i + 1] = data[i];
    data[i + 2] = data[i];
  }
  context.putImageData(image, margin, margin);
  return canvas;
}
