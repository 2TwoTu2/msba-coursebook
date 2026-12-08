import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import * as catalogData from '../src/catalog.mjs';
import { publicArchive } from '../src/archive-data.mjs';

const destination = process.argv[2];
if (!destination) throw new Error('Pass the offline HTML destination.');
const read = (name, encoding = 'utf8') => readFile(new URL('../' + name, import.meta.url), encoding);
const [html, css, plannerCss, planner, app, i18n, cover, favicon, editorCss, editor, searchCss, search,
  guideCss, guide, archiveCss, archive] = await Promise.all([
  read('public/index.html'), read('public/style.css'), read('src/planner.css'),
  read('src/planner.mjs'), read('public/app.mjs'), read('src/i18n.mjs'), read('public/cover.jpg', 'base64'), read('public/favicon.png', 'base64'),
  read('src/review-editor.css'), read('src/review-editor.mjs'), read('src/global-search.css'), read('src/global-search.mjs'),
  read('src/public-guide.css'), read('src/public-guide.mjs'), read('src/public-archive.css'), read('src/public-archive.mjs'),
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
  if (Object.hasOwn(data, 'grade')) {
    const grade = typeof data.grade === 'string' ? data.grade.trim().normalize('NFC') : data.grade;
    if (grade != null && (typeof grade !== 'string' || Array.from(grade).length > 32 ||
        /[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(grade))) fail(422);
    data.grade = grade || null;
  }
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

function inlineModule(code, names) {
  const declarations = code.replace(/^import [^\n]+\n/gm, '').replace(/^export \{[^\n]+\};?$/gm, '')
    .replace(/^export (?=(?:function|const) )/gm, '');
  return `const { ${names} } = (() => {\n${declarations}\nreturn { ${names} };\n})();`;
}
const source = [
  ...Object.entries(catalogData).map(([name, value]) => `const ${name} = ${JSON.stringify(value)};`),
  inlineModule(i18n, 'translate'),
  inlineModule(planner, 'renderPlanner, renderCompare'),
  inlineModule(editor, 'renderReviewEditor, renderReviewMarkdown, reviewEditorTopics'),
  inlineModule(search, 'renderGlobalSearchDialog, renderGlobalSearchPage, renderGlobalSearchTrigger, globalSearchHref, globalSearchTypes'),
  inlineModule(guide, 'renderPublicHeader, renderPublicGuide'),
  inlineModule(archive, 'renderPublicArchive'),
  `const publicArchive = ${JSON.stringify(publicArchive)};`,
  offlineReviews.toString(),
  app.replace(/^import [^\n]+\n/gm, ''),
].join('\n').replace(/<\/script/gi, '<\\/script');
const stylesheet = css.replace('url("/cover.jpg")', 'url("data:image/jpeg;base64,' + cover + '")');
const document = html
  .replace('<link rel="icon" href="/favicon.png">', '<link rel="icon" href="data:image/png;base64,' + favicon + '">')
  .replace('<link rel="stylesheet" href="/style.css">', () => `<style>\n${[stylesheet, guideCss, archiveCss, plannerCss, editorCss, searchCss].join('\n')}\n</style>`)
  .replace(/\s*<link rel="stylesheet" href="\/(?:planner|public-guide|public-archive)\.css">/g, '')
  .replace('<script type="module" src="/app.mjs"></script>', () => '<script type="module">\n' + source + '\n</script>');
await writeFile(resolve(destination), document);
