// Puts the whole site in dist: the app from src, plus the screenshot reader from npm.
// Everything is served from our own address, so the page can refuse scripts from anywhere else.
import { createHash } from 'node:crypto';
import { cpSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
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
cpSync(join(root, 'src'), dist, { recursive: true });
for (const [from, to] of Object.entries(VENDOR_FILES)) {
  cpSync(join(root, 'node_modules', from), join(dist, 'vendor', to));
}
versionApp();
console.log('Built dist');

/**
 * Browsers keep files for a few minutes, so a new version could mix with parts of the old one.
 * Naming the app's folder after its contents keeps the versions apart.
 */
function versionApp() {
  const app = join(dist, 'app');
  const hash = createHash('sha256');
  for (const file of readdirSync(app, { recursive: true, withFileTypes: true }).sort(byPath)) {
    if (file.isFile()) hash.update(readFileSync(pathOf(file)));
  }
  const name = `app-${hash.digest('hex').slice(0, 10)}`;
  renameSync(app, join(dist, name));
  const page = join(dist, 'index.html');
  writeFileSync(page, readFileSync(page, 'utf8').replaceAll('"app/', `"${name}/`));
}

function pathOf(file) {
  return join(file.parentPath, file.name);
}

function byPath(a, b) {
  return pathOf(a) < pathOf(b) ? -1 : 1;
}
