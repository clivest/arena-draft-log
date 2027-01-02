// Puts the whole site in dist: the files in public as they are, the app from src,
// and the screenshot reader from npm.
// Everything is served from our own address, so the page can refuse scripts from anywhere else.
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = join(root, 'dist');

const VENDOR_FILES = {
  'tesseract.js/dist/tesseract.min.js': 'tesseract.min.js',
  'tesseract.js/dist/worker.min.js': 'worker.min.js',
  // The reader picks the fastest of these three that the phone can run.
  'tesseract.js-core/tesseract-core-lstm.wasm.js': 'tesseract-core-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js': 'tesseract-core-simd-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js':
    'tesseract-core-relaxedsimd-lstm.wasm.js',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz': 'eng.traineddata.gz',
  // Licences have to travel with the code. A missing file stops the build.
  'tesseract.js/LICENSE.md': 'LICENSE-tesseract.md',
  'tesseract.js-core/LICENSE': 'LICENSE-tesseract-core.txt',
  'tesseract.js/dist/tesseract.min.js.LICENSE.txt': 'tesseract.min.js.LICENSE.txt',
  'tesseract.js/dist/worker.min.js.LICENSE.txt': 'worker.min.js.LICENSE.txt',
};

rmSync(dist, { recursive: true, force: true });
cpSync(join(root, 'public'), dist, { recursive: true });
for (const [from, to] of Object.entries(VENDOR_FILES)) {
  cpSync(join(root, 'node_modules', from), join(dist, 'vendor', to));
}
buildApp();
console.log('Built dist');

/**
 * Browsers keep files for a few minutes, so a new version could mix with parts of the old one.
 * Putting the app in a folder named after its contents keeps the versions apart.
 */
function buildApp() {
  const source = join(root, 'src');
  const page = join(source, 'index.html');
  const folder = `app-${hashOf(source)}`;
  cpSync(source, join(dist, folder), { recursive: true, filter: (path) => path !== page });
  const html = readFileSync(page, 'utf8').replace(/"(main\.js|style\.css)"/g, `"${folder}/$1"`);
  writeFileSync(join(dist, 'index.html'), html);
}

function hashOf(folder) {
  const hash = createHash('sha256');
  const files = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  for (const file of files.sort()) hash.update(readFileSync(file));
  return hash.digest('hex').slice(0, 10);
}
