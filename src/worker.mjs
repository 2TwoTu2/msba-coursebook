import { assets } from './assets.generated.mjs';
import { courses } from './catalog.mjs';
import { accountSession, handleAuth } from './auth.mjs';

const catalog = new Map(courses.map((course) => [course.key, course]));
const assessments = new Set(['exam', 'project', 'mixed', 'coursework', 'other']);
const reportReasons = new Set(['off-topic', 'harassment', 'privacy', 'other']);
const reviewFields = `id, code, section, rating, workload, difficulty, assessment,
                     grade, body, created_at, updated_at`;
const reviewPath = /^\/api\/reviews\/([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})(\/report)?$/;
const maximumRequestBytes = 16000;
const publicAssets = new Set([
  '/index.html', '/app.mjs', '/i18n.mjs', '/style.css', '/favicon.png', '/cover.jpg',
  '/public-guide.mjs', '/public-guide.css', '/public-archive.mjs', '/public-archive.css', '/archive-data.mjs',
]);

class RequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function json(data, { status = 200, cookie, allow } = {}) {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  if (cookie) headers.set('set-cookie', cookie);
  if (allow) headers.set('allow', allow);
  return new Response(data === null ? null : JSON.stringify(data), { status, headers });
}

function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function session(request) {
  const secure = new URL(request.url).protocol === 'https:';
  const name = secure ? '__Host-msba_review_session' : 'msba_review_session';
  const cookies = (request.headers.get('cookie') || '').split(';');
  const stored = cookies.map((entry) => entry.trim()).find((entry) => entry.startsWith(`${name}=`));
  const token = stored?.slice(name.length + 1);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return { hash: null };
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return { hash: hex(new Uint8Array(digest)) };
}

async function requireAccount(request, db) {
  const account = await accountSession(request, db);
  if (!account) throw new RequestError(401, 'sign_in_required', 'Sign in with your HKUST email.');
  return account;
}

async function reviewOwner(request, db) {
  const account = await requireAccount(request, db);
  return `account:${account.id}`;
}

async function readJson(request) {
  if (request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'json_required', 'Send JSON with Content-Type: application/json.');
  }
  if (Number(request.headers.get('content-length')) > maximumRequestBytes) {
    throw new RequestError(413, 'too_large', 'The request is too large.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, 'invalid_json', 'Send a valid JSON object.');

  const decoder = new TextDecoder();
  let length = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maximumRequestBytes) {
      await reader.cancel();
      throw new RequestError(413, 'too_large', 'The request is too large.');
    }
    text += decoder.decode(value, { stream: true });
  }
  try {
    const result = JSON.parse(text + decoder.decode());
    if (result && typeof result === 'object' && !Array.isArray(result)) return result;
  } catch {
    // A malformed document and a non-object document have the same API response.
  }
  throw new RequestError(400, 'invalid_json', 'Send a valid JSON object.');
}

function inRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function validateReview(payload) {
  const code = typeof payload.code === 'string' && payload.code.trim().toUpperCase();
  const course = catalog.get(code);
  if (!course) throw new RequestError(422, 'invalid_course', 'Choose a course from the catalog.');

  const section = payload.section === '' ? null : payload.section ?? null;
  if (section !== null && !course.sections.some((item) => item.id === section)) {
    throw new RequestError(422, 'invalid_section', 'Choose a section offered for this course.');
  }
  if (!inRange(payload.rating, 1, 5)) {
    throw new RequestError(422, 'invalid_rating', 'Choose an overall rating from 1 to 5.');
  }

  const workload = payload.workload === '' ? null : payload.workload ?? null;
  if (workload !== null && !inRange(workload, 0, 40)) {
    throw new RequestError(422, 'invalid_workload', 'Enter a whole number from 0 to 40 hours.');
  }
  const difficulty = payload.difficulty === '' ? null : payload.difficulty ?? null;
  if (difficulty !== null && !inRange(difficulty, 1, 5)) {
    throw new RequestError(422, 'invalid_difficulty', 'Choose a difficulty from 1 to 5.');
  }
  const assessment = payload.assessment === '' ? null : payload.assessment ?? null;
  if (assessment !== null && !assessments.has(assessment)) {
    throw new RequestError(422, 'invalid_assessment', 'Choose an assessment type.');
  }

  const grade = typeof payload.grade === 'string' ? payload.grade.trim().normalize('NFC') : payload.grade;
  if (grade != null && (typeof grade !== 'string' || Array.from(grade).length > 32
    || /[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}]/u.test(grade))) {
    throw new RequestError(422, 'invalid_grade', 'Enter a grade of up to 32 characters on one line.');
  }

  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  const bodyLength = Array.from(body).length;
  if (body.includes('\u0000') || bodyLength < 10 || bodyLength > 1600) {
    throw new RequestError(422, 'invalid_body', 'Write between 10 and 1,600 characters about the course.');
  }
  return { code, section, rating: payload.rating, workload, difficulty, assessment, grade: grade === '' ? null : grade, body };
}

function formatReview(row, mine = Boolean(row.mine)) {
  const { id, code, section, rating, workload, difficulty, assessment, grade, body } = row;
  return {
    id, code, section, rating, workload, difficulty, assessment, grade, body,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mine,
  };
}

async function listReviews(request, db) {
  const owner = await reviewOwner(request, db);
  const { results } = await db.prepare(`
    SELECT ${reviewFields}, owner_hash = ? AS mine
    FROM reviews
    ORDER BY created_at DESC, id DESC
    LIMIT 1000
  `).bind(owner).all();
  return json({ reviews: results.map((row) => formatReview(row)) });
}

async function createReview(request, db) {
  const owner = await reviewOwner(request, db);
  const review = validateReview(await readJson(request));
  const row = await db.prepare(`
    INSERT INTO reviews (id, owner_hash, code, section, rating, workload, difficulty, assessment, grade, body, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (owner_hash, code) DO NOTHING
    RETURNING ${reviewFields}
  `).bind(crypto.randomUUID(), owner, review.code, review.section, review.rating, review.workload,
    review.difficulty, review.assessment, review.grade ?? null, review.body, new Date().toISOString()).first();
  if (!row) throw new RequestError(409, 'review_exists', 'You already reviewed this course. Edit your existing review.');
  return json({ review: formatReview(row, true) }, { status: 201 });
}

async function editReview(request, db, id) {
  const owner = await reviewOwner(request, db);
  const review = validateReview(await readJson(request));
  const row = await db.prepare(`
    UPDATE reviews
    SET section = ?, rating = ?, workload = ?, difficulty = ?, assessment = ?,
        grade = CASE WHEN ? THEN ? ELSE grade END, body = ?, updated_at = ?
    WHERE id = ? AND owner_hash = ? AND code = ?
    RETURNING ${reviewFields}
  `).bind(review.section, review.rating, review.workload, review.difficulty, review.assessment,
    Number(review.grade !== undefined), review.grade ?? null, review.body, new Date().toISOString(),
    id, owner, review.code).first();
  if (!row) throw new RequestError(404, 'review_not_found', 'Your review was not found for this course.');
  return json({ review: formatReview(row, true) });
}

async function deleteReview(request, db, id) {
  const owner = await reviewOwner(request, db);
  const row = await db.prepare('DELETE FROM reviews WHERE id = ? AND owner_hash = ? RETURNING id')
    .bind(id, owner).first();
  if (!row) throw new RequestError(404, 'review_not_found', 'Your review was not found.');
  return json(null, { status: 204 });
}

async function reportReview(request, db, id) {
  const owner = await reviewOwner(request, db);
  const { reason } = await readJson(request);
  if (!reportReasons.has(reason)) {
    throw new RequestError(422, 'invalid_reason', 'Choose a reason for the report.');
  }
  const row = await db.prepare(`
    INSERT INTO review_reports (review_id, reporter_hash, reason, created_at)
    SELECT id, ?, ?, ? FROM reviews WHERE id = ? AND owner_hash <> ?
    ON CONFLICT (review_id, reporter_hash) DO NOTHING
    RETURNING review_id
  `).bind(owner, reason, new Date().toISOString(), id, owner).first();
  if (!row) {
    const review = await db.prepare('SELECT owner_hash = ? AS mine FROM reviews WHERE id = ?')
      .bind(owner, id).first();
    if (!review) throw new RequestError(404, 'review_not_found', 'The review was not found.');
    if (review.mine) throw new RequestError(422, 'own_review', 'You can edit or delete your own review.');
    throw new RequestError(409, 'report_exists', 'You have already reported this review.');
  }
  return json(null, { status: 204 });
}

function methodNotAllowed(allow) {
  return json({ error: 'Method not allowed.', code: 'method_not_allowed' }, { status: 405, allow });
}

async function handleApi(request, env, url) {
  const { pathname, origin } = url;
  const { method } = request;
  if (method !== 'GET' && (request.headers.get('sec-fetch-site') === 'cross-site' ||
    (request.headers.has('origin') && request.headers.get('origin') !== origin))) {
    throw new RequestError(403, 'wrong_origin', 'Use this site to submit a request.');
  }
  if (pathname.startsWith('/api/auth/')) {
    return handleAuth(request, env, url, { json, readJson, session, RequestError, methodNotAllowed });
  }
  if (pathname === '/api/reviews') {
    if (method === 'GET') return listReviews(request, env.DB);
    if (method === 'POST') return createReview(request, env.DB);
    return methodNotAllowed('GET, POST');
  }
  const match = pathname.match(reviewPath);
  if (!match) throw new RequestError(404, 'not_found', 'This endpoint was not found.');
  const [, id, report] = match;
  if (report) {
    if (method === 'POST') return reportReview(request, env.DB, id);
    return methodNotAllowed('POST');
  }
  if (method === 'PATCH') return editReview(request, env.DB, id);
  if (method === 'DELETE') return deleteReview(request, env.DB, id);
  return methodNotAllowed('PATCH, DELETE');
}

async function serveAsset(request, env, pathname) {
  const { method } = request;
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  }
  const key = pathname === '/' ? '/index.html' : pathname;
  const asset = Object.hasOwn(assets, key) ? assets[key] : null;
  if (!asset) return new Response(method === 'HEAD' ? null : 'Page not found', { status: 404 });
  const requiresAccount = !publicAssets.has(key);
  if (requiresAccount) await requireAccount(request, env.DB);
  let body = null;
  if (method === 'GET') {
    body = asset.encoding === 'base64' ? Uint8Array.from(atob(asset.body), (c) => c.charCodeAt(0)) : asset.body;
  }
  return new Response(body, {
    headers: {
      'content-type': asset.type,
      'cache-control': requiresAccount ? 'private, no-store' : 'private, no-cache',
      ...(requiresAccount ? { vary: 'Cookie' } : {}),
      'referrer-policy': 'strict-origin-when-cross-origin',
      'x-content-type-options': 'nosniff',
    },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (!url.pathname.startsWith('/api/')) return await serveAsset(request, env, url.pathname);
      return await handleApi(request, env, url);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message, code: error.code }, { status: error.status });
      console.error('Coursebook API request failed', error?.name || 'Error');
      return json({ error: 'This service is temporarily unavailable. Try again later.', code: 'unavailable' }, { status: 503 });
    }
  },
};
