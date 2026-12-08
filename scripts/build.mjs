import { readFile, mkdir, writeFile, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import * as catalogData from '../src/catalog.mjs';
import { publicArchive } from '../src/archive-data.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const files = {
  '/index.html': ['public/index.html', 'text/html; charset=utf-8'],
  '/style.css': ['public/style.css', 'text/css; charset=utf-8'],
  '/public-guide.css': ['src/public-guide.css', 'text/css; charset=utf-8'],
  '/public-archive.css': ['src/public-archive.css', 'text/css; charset=utf-8'],
  '/planner.css': ['src/planner.css', 'text/css; charset=utf-8'],
  '/review-editor.css': ['src/review-editor.css', 'text/css; charset=utf-8'],
  '/global-search.css': ['src/global-search.css', 'text/css; charset=utf-8'],
  '/app.mjs': ['public/app.mjs', 'text/javascript; charset=utf-8'],
  '/i18n.mjs': ['src/i18n.mjs', 'text/javascript; charset=utf-8'],
  '/public-guide.mjs': ['src/public-guide.mjs', 'text/javascript; charset=utf-8'],
  '/public-archive.mjs': ['src/public-archive.mjs', 'text/javascript; charset=utf-8'],
  '/planner.mjs': ['src/planner.mjs', 'text/javascript; charset=utf-8'],
  '/review-editor.mjs': ['src/review-editor.mjs', 'text/javascript; charset=utf-8'],
  '/global-search.mjs': ['src/global-search.mjs', 'text/javascript; charset=utf-8'],
  '/cover.jpg': ['public/cover.jpg', 'image/jpeg', 'base64'],
  '/favicon.png': ['public/favicon.png', 'image/png', 'base64'],
};
const read = (path, encoding = 'utf8') => readFile(join(root, path), encoding);
const assets = Object.fromEntries(await Promise.all(
  Object.entries(files).map(async ([route, [path, type, encoding]]) => [
    route, { type, body: await read(path, encoding), ...(encoding ? { encoding } : {}) },
  ])
));
const catalog = Object.entries(catalogData).map(([name, value]) => `const ${name} = ${JSON.stringify(value)};`).join('\n');
assets['/catalog.mjs'] = {
  type: 'text/javascript; charset=utf-8',
  body: catalog + `\nexport { ${Object.keys(catalogData).join(', ')} };\n`,
};
assets['/archive-data.mjs'] = {
  type: 'text/javascript; charset=utf-8',
  body: `export const publicArchive = ${JSON.stringify(publicArchive)};\n`,
};
const prelude = "import { assets } from './assets.generated.mjs';\nimport { courses } from './catalog.mjs';\nimport { accountSession, handleAuth } from './auth.mjs';\n";
const entry = await read('src/worker.mjs');
if (!entry.startsWith(prelude)) throw new Error('Worker imports changed. Update the build entry.');
const auth = (await read('src/auth.mjs')).replace(/^export (?=(?:(?:async )?function|const) )/gm, '');
const target = join(root, 'dist');
await mkdir(join(target, 'server'), { recursive: true });
await mkdir(join(target, '.openai'), { recursive: true });
await writeFile(join(target, 'server/index.js'), [
  'const assets = ' + JSON.stringify(assets) + ';',
  catalog,
  'const { accountSession, handleAuth } = (() => {',
  auth,
  'return { accountSession, handleAuth };',
  '})();',
  entry.slice(prelude.length),
].join('\n'));
await copyFile(join(root, '.openai/hosting.json'), join(target, '.openai/hosting.json'));
