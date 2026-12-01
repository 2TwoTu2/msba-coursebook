import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as catalogData from '../src/catalog.mjs';

const destination = process.argv[2];
if (!destination) throw new Error('Pass the offline HTML destination.');
const read = (name, encoding = 'utf8') => readFile(new URL('../' + name, import.meta.url), encoding);
const [html, css, plannerCss, planner, app, i18n, cover, favicon] = await Promise.all([
  read('public/index.html'), read('public/style.css'), read('src/planner.css'),
  read('src/planner.mjs'), read('public/app.mjs'), read('src/i18n.mjs'), read('public/cover.jpg', 'base64'), read('public/favicon.png', 'base64'),
]);

// The standalone edition keeps data on the device. The server edition uses its D1 API.
function offlineReviews(path, { method, data }) {
  const storageKey = 'coursebook-offline-reviews-v1';
  function fail(status) {
    const error = new Error('Offline review action unavailable');
    error.status = status;
    throw error;
  }

  let records;
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || '[]');
    records = Array.isArray(stored) ? stored : [];
  } catch {
    return method === 'GET' ? { reviews: [] } : fail(503);
  }
  if (path === '/api/reviews' && method === 'GET') return { reviews: records };

  function save() {
    try { localStorage.setItem(storageKey, JSON.stringify(records)); }
    catch { fail(503); }
  }

  const id = path.match(/^\/api\/reviews\/([a-z0-9-]+)$/)?.[1];
  const index = records.findIndex(record => record.id === id);
  if (method === 'DELETE' && index >= 0) {
    records.splice(index, 1);
    save();
    return {};
  }
  if (method === 'PATCH' && index < 0) fail(404);
  if (!(method === 'POST' && path === '/api/reviews') && method !== 'PATCH') fail(404);

  const course = courses.find(item => item.key === data.code);
  const length = Array.from(data.body).length;
  const between = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  if (!course || length < 10 || length > 1600 || !between(data.rating, 1, 5) ||
      (data.section && !course.sections.some(item => item.id === data.section)) ||
      (data.workload != null && !between(data.workload, 0, 40)) ||
      (data.difficulty != null && !between(data.difficulty, 1, 5)) ||
      (data.assessment && !['exam', 'project', 'mixed', 'coursework', 'other'].includes(data.assessment))) fail(422);

  const now = new Date().toISOString();
  let review;
  if (method === 'POST') {
    if (records.some(item => item.code === data.code)) fail(409);
    const newId = globalThis.crypto?.randomUUID?.() || 'review-' + Date.now().toString(36);
    review = { ...data, id: newId, mine: true, createdAt: now, updatedAt: null };
    records.unshift(review);
  } else {
    if (records[index].code !== data.code) fail(422);
    review = { ...records[index], ...data, updatedAt: now };
    records[index] = review;
  }
  save();
  return { review };
}

const plannerSource = planner.replace(/^import [^\n]+\n/gm, '').replace(/^export \{[^\n]+\};?$/gm, '');
const source = [
  ...Object.entries(catalogData).map(([name, value]) => `const ${name} = ${JSON.stringify(value)};`),
  'const {translate} = (() => {',
  i18n.replace(/^export (?=(?:function|const) )/gm, '').replace(/^export \{[^\n]+\};?$/gm, ''),
  'return {translate};',
  '})();',
  'const {renderPlanner, renderCompare} = (() => {',
  plannerSource,
  'return {renderPlanner, renderCompare};',
  '})();',
  offlineReviews.toString(),
  app.replace(/^import [^\n]+\n/gm, ''),
].join('\n').replace(/<\/script/gi, '<\\/script');
const stylesheet = css.replace('url("/cover.jpg")', 'url("data:image/jpeg;base64,' + cover + '")');
const document = html
  .replace('<link rel="icon" href="/favicon.png">', '<link rel="icon" href="data:image/png;base64,' + favicon + '">')
  .replace('<link rel="stylesheet" href="/style.css">', () => '<style>\n' + stylesheet + '\n' + plannerCss + '\n</style>')
  .replace(/\s*<link rel="stylesheet" href="\/planner.css">/, '')
  .replace('<script type="module" src="/app.mjs"></script>', () => '<script type="module">\n' + source + '\n</script>');
await writeFile(resolve(destination), document);
