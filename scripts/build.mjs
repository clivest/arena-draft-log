// Puts the whole site in dist: the app from docs, plus the screenshot reader from npm.
// Everything is served from our own address, so the page can refuse scripts from anywhere else.
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = path => fileURLToPath(new URL(`../${path}`, import.meta.url));
const files = {
  'tesseract.js/dist/tesseract.min.js': 'tesseract.min.js',
  'tesseract.js/dist/worker.min.js': 'worker.min.js',
  'tesseract.js-core/tesseract-core-lstm.wasm.js': 'tesseract-core-lstm.wasm.js',
  // The reader picks the fastest of these three that the phone can run.
  'tesseract.js-core/tesseract-core-simd-lstm.wasm.js': 'tesseract-core-simd-lstm.wasm.js',
  'tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js': 'tesseract-core-relaxedsimd-lstm.wasm.js',
  '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz': 'eng.traineddata.gz',
  // Licences have to travel with the code. A missing file stops the build.
  'tesseract.js/LICENSE.md': 'LICENSE-tesseract.md',
  'tesseract.js-core/LICENSE': 'LICENSE-tesseract-core.txt',
  'tesseract.js/dist/tesseract.min.js.LICENSE.txt': 'tesseract.min.js.LICENSE.txt',
  'tesseract.js/dist/worker.min.js.LICENSE.txt': 'worker.min.js.LICENSE.txt',
};

rmSync(at('dist'), { recursive: true, force: true });
cpSync(at('docs'), at('dist'), { recursive: true });
for (const [from, to] of Object.entries(files)) cpSync(at(`node_modules/${from}`), at(`dist/vendor/${to}`));
console.log('Built dist');
