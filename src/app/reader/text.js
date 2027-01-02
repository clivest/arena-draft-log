// Reads the text in a picture with Tesseract, which runs on the phone.

// How the text is laid out, in Tesseract's own numbering.
export const ONE_LINE = '7';
export const ONE_WORD = '8';

let worker;

function getWorker() {
  worker ??= startWorker().catch((error) => {
    worker = undefined; // so that the next reading tries again
    throw error;
  });
  return worker;
}

async function startWorker() {
  const folder = new URL('vendor/', document.baseURI).href;
  await loadScript(`${folder}tesseract.min.js`);
  return globalThis.Tesseract.createWorker('eng', 1, {
    workerPath: `${folder}worker.min.js`,
    corePath: folder,
    langPath: folder,
    gzip: true,
  });
}

function loadScript(url) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = url;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${url}`));
    document.head.append(script);
  });
}

/**
 * Makes a function that reads a picture, as { text, confidence, words }.
 * Each set of screenshots gets its own, so cancelling stops it at the next piece of text.
 */
export function createTextReader(signal) {
  return async function readText(picture, { layout = ONE_LINE, letters = '' } = {}) {
    const tesseract = await getWorker();
    signal.throwIfAborted();
    await tesseract.setParameters({
      tessedit_pageseg_mode: layout,
      tessedit_char_whitelist: letters,
    });
    const { data } = await tesseract.recognize(picture, {}, { blocks: true });
    return { text: data.text, confidence: data.confidence, words: wordsIn(data.blocks ?? []) };
  };
}

function wordsIn(blocks) {
  return blocks
    .flatMap((block) => block.paragraphs)
    .flatMap((paragraph) => paragraph.lines)
    .flatMap((line) => line.words);
}
