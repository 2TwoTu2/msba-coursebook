import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { courses, locations } from '../src/catalog.mjs';
import { findConflicts, renderCompare, renderPlanner } from '../src/planner.mjs';
import { translate } from '../src/i18n.mjs';
import worker from '../dist/server/index.js';
import { createD1 } from './sqlite-d1.mjs';

const fall = courses.filter(course => course.term === 'fall');
const spring = courses.filter(course => course.term === 'spring');
assert.equal(fall.length, 10);
assert.equal(spring.length, 18);
assert.equal(fall.flatMap(course => course.sections).length, 25);
assert.equal(spring.flatMap(course => course.sections).length, 25);
assert.equal(new Set(courses.map(course => course.key)).size, courses.length);
assert.equal(Object.keys(locations).length, 3);
assert.deepEqual(fall.filter(course => course.kind === 'required').map(course => course.half), [1, 1, 1, 1, 2, 2]);
assert.equal(fall.filter(course => course.kind === 'elective' && course.half === 2).length, 4);
assert.deepEqual(spring.filter(course => course.kind === 'required').map(course => course.half), [1, 1]);
assert.equal(spring.filter(course => course.kind === 'elective').length, 16);
assert.equal(spring.flatMap(course => course.sections)
  .reduce((total, section) => total + section.dates.length + section.events.length, 0), 200);
for (const course of courses) {
  assert.ok(course.description && course.descriptionEn, `${course.key}: missing course description`);
  if (course.descriptionSource !== null) {
    assert.match(course.descriptionSource, /^https:\/\/[^/]+\.hkust\.edu\.hk\//, course.key);
  }
  assert.equal(new Set(course.sections.map(section => section.id)).size, course.sections.length);
  for (const section of course.sections) {
    assert.ok(locations[section.campus]);
    if (course.term === 'fall') assert.ok(section.teacher);
    if (section.day) {
      assert.ok(section.start < section.end);
      for (const day of [section.firstDate, section.lastDate, ...(section.dates || []), ...(section.excludedDates || [])]) {
        assert.equal(new Date(day + 'T00:00:00Z').getUTCDay() || 7, section.day);
      }
    } else {
      assert.equal(course.format, 'intensive');
      assert.ok(section.events.every(event => event.kind === 'class'));
    }
    for (const event of section.events) {
      assert.ok(event.date.startsWith(course.term === 'fall' ? '2026-' : '2027-'));
      assert.ok(event.start < event.end);
    }
  }
}
const conflicts = findConflicts({ ISOM5510: 'L2', ISOM5620: 'L2' });
assert.ok(conflicts.some(conflict => conflict.type === 'weekly'));
assert.equal(findConflicts({ ISOM5510: 'L2', ISOM5620: 'L3' }).length, 0);
assert.match(renderPlanner({ plan: { ISOM5460: 'L1' }, lang: 'en' }), /Learning Hub Classroom 3/);
assert.match(renderCompare({ compare: ['ISOM5630', 'ISOM5650'], lang: 'zh', reviews: [] }), /Learning Statistics with Python/);
const springWeekly = findConflicts({ 'SPRING-ISOM5535': 'L2', 'SPRING-ISOM5715': 'L3' }, 'spring');
assert.equal(springWeekly.find(conflict => conflict.type === 'weekly').dates.length, 7);
assert.deepEqual(
  findConflicts({ 'SPRING-ISOM6670I': 'L1', 'SPRING-ISOM6670J': 'L1' }, 'spring')
    .filter(conflict => conflict.type === 'dated-weekly').map(conflict => conflict.date),
  ['2027-04-09', '2027-05-21'],
);
assert.equal(findConflicts({ ISOM5650: 'L2', 'SPRING-ISOM5580': 'L1' }).length, 0);
assert.match(renderPlanner({ plan: { 'SPRING-MGMT5984': 'L1' }, lang: 'en', term: 'spring' }), /Add the paired course[\s\S]+#\/course\/SPRING-MGMT5985/);
assert.match(renderCompare({ compare: ['ISOM5580', 'SPRING-ISOM5580'], lang: 'en', reviews: [] }),
  /#\/course\/ISOM5580[\s\S]+#\/course\/SPRING-ISOM5580/);
assert.equal(translate('zh', '课程目录', 'Course catalog'), '课程目录');
assert.equal(translate('zh-Hant', '课程目录', 'Course catalog'), '課程目錄');
assert.equal(translate('zh-Hant', '邮箱前缀', 'Email prefix'), '郵箱前綴');
assert.equal(translate('en', '课程目录', 'Course catalog'), 'Course catalog');
assert.match(renderPlanner({ plan: { 'SPRING-ISOM5535': 'L1' }, lang: 'zh-Hant', term: 'spring' }), /課表學期[\s\S]+單次安排/);

const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys = ON');
for (const migration of ['0000_community_reviews.sql', '0001_ust_accounts.sql']) {
  db.exec(await readFile(new URL(`../drizzle/${migration}`, import.meta.url), 'utf8'));
}
db.exec(`
  INSERT INTO reviews (id, owner_hash, code, rating, body, created_at)
  VALUES ('existing-review', 'existing-owner', 'ISOM5460', 4, 'Existing review for the migration check.', '2026-09-20');
`);
db.exec(await readFile(new URL('../drizzle/0002_review_grade.sql', import.meta.url), 'utf8'));
const migratedReview = db.prepare('SELECT body, grade FROM reviews WHERE id = ?').get('existing-review');
assert.equal(migratedReview.body, 'Existing review for the migration check.');
assert.equal(migratedReview.grade, null);
db.prepare('DELETE FROM reviews WHERE id = ?').run('existing-review');
const deliveredCodes = [];
const env = {
  DB: createD1(db),
  AUTH_CODE_SECRET: 'local-integration-test-secret-with-no-production-use',
  async AUTH_SEND({ email, code }) { deliveredCodes.push({ email, code }); },
};
const origin = 'https://coursebook.test';
function request(path, options = {}) {
  const { method = 'GET', data, cookie, site = origin, bindings = env } = options;
  return worker.fetch(new Request(origin + path, {
    method,
    headers: {
      ...(['GET', 'HEAD'].includes(method) ? {} : { origin: site }),
      ...(data ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  }), bindings);
}

async function expectResponse(path, options, status) {
  const response = await request(path, options);
  assert.equal(response.status, status, `${options?.method ?? 'GET'} ${path}`);
  return response;
}

const accountCookieName = '__Host-msba_account_session';
function accountCookie(response) {
  const cookie = response.headers.getSetCookie().find((header) => header.startsWith(`${accountCookieName}=`));
  assert.ok(cookie, 'Account session cookie is missing');
  for (const attribute of ['Path=/', 'HttpOnly', 'SameSite=Strict', 'Secure']) assert.ok(cookie.includes(attribute));
  return cookie.split(';', 1)[0];
}

function authPost(action, data, status, options = {}) {
  return expectResponse(`/api/auth/${action}`, { method: 'POST', data, ...options }, status);
}

async function authSession(cookie) {
  return (await expectResponse('/api/auth/session', { cookie }, 200)).json();
}

async function issueCode(email) {
  const deliveryCount = deliveredCodes.length;
  const response = await authPost('code', { email }, 202);
  assert.deepEqual(await response.json(), { sent: true });
  assert.equal(deliveredCodes.length, deliveryCount + 1);
  const delivered = deliveredCodes.at(-1);
  assert.equal(delivered.email, email);
  assert.match(delivered.code, /^\d{6}$/);
  return delivered.code;
}

async function newRegistration(email, code) {
  const response = await authPost('verify', { email, code }, 200);
  const { registrationToken } = await response.json();
  assert.equal(typeof registrationToken, 'string');
  assert.ok(registrationToken.length > 20);
  assert.equal(response.headers.getSetCookie().some((cookie) => cookie.startsWith(`${accountCookieName}=`)), false);
  return registrationToken;
}

async function registerAccount(registrationToken, profile) {
  const { handle, displayName } = profile;
  const response = await authPost('register', { registrationToken, handle, displayName }, 201);
  const { account } = await response.json();
  assert.deepEqual(account, profile);
  return accountCookie(response);
}

const site = await request('/');
assert.equal(site.status, 200);
assert.match(await site.text(), /MSBA Coursebook/);
for (const asset of ['/app.mjs', '/i18n.mjs', '/style.css', '/favicon.png', '/cover.jpg',
  '/public-guide.mjs', '/public-guide.css', '/public-archive.mjs', '/public-archive.css']) {
  assert.equal((await request(asset)).status, 200, asset);
}
const archiveResponse = await expectResponse('/archive-data.mjs', {}, 200);
const archiveDocument = await archiveResponse.text();
const releasePrefix = 'export const publicArchive = ';
assert.ok(archiveDocument.startsWith(releasePrefix));
const archive = JSON.parse(archiveDocument.slice(releasePrefix.length).trimEnd().replace(/;$/, ''));
const reference = archive.find(year => year.key === '2026-27');
assert.equal(reference.terms.spring.status, 'planned');
assert.ok(reference.offerings.some(course => course.term === 'fall' && course.half === 1));
assert.ok(reference.offerings.some(course => course.term === 'spring' && course.half === 2));
assert.doesNotMatch(archiveDocument, /"(?:owner_hash|account|reviews|catalogNotes|facultyProfiles)"\s*:/);
const protectedAssets = ['/planner.mjs', '/planner.css', '/catalog.mjs',
  '/review-editor.mjs', '/review-editor.css', '/global-search.mjs', '/global-search.css'];
const forgedCookie = `${accountCookieName}=${'f'.repeat(64)}`;
for (const path of [...protectedAssets, '/api/reviews']) {
  for (const cookie of [undefined, forgedCookie]) {
    const response = await expectResponse(path, { cookie }, 401);
    assert.equal((await response.json()).code, 'sign_in_required');
    assert.equal(response.headers.get('cache-control'), 'no-store');
  }
}
await expectResponse('/catalog.mjs', { method: 'HEAD' }, 401);

const ownerProfile = { email: 'reviewer-one@connect.ust.hk', handle: 'coursebookone', displayName: 'Fixture One' };
const otherProfile = {
  email: 'reviewer-two@connect.ust.hk',
  // This ID has 40 code points and more than 40 UTF-16 code units.
  handle: `9MiXeD选课${'𠮷'.repeat(32)}`,
  displayName: 'Fixture Two',
};
const anonymousSession = { account: null, legacyReviews: 0, enabled: true, verificationProvider: 'local' };
const actualNow = Date.now;
let clockOffset = 0;

async function checkAuthentication() {
  assert.deepEqual(await authSession(), anonymousSession);
  const wrongDomain = await authPost('code', { email: 'student@example.test' }, 422);
  assert.equal((await wrongDomain.json()).code, 'invalid_email');
  assert.equal(deliveredCodes.length, 0, 'The test mail adapter must not receive an ineligible address');

  const expiredEmail = 'expired-reviewer@connect.ust.hk';
  const expiredCode = await issueCode(expiredEmail);
  const expiredRegistrationEmail = 'expired-registration@connect.ust.hk';
  const expiredToken = await newRegistration(expiredRegistrationEmail, await issueCode(expiredRegistrationEmail));
  clockOffset += 11 * 60_000;
  const expired = await authPost('verify', { email: expiredEmail, code: expiredCode }, 422);
  assert.equal((await expired.json()).code, 'invalid_code');
  const expiredRegistration = await authPost('register', {
    registrationToken: expiredToken, handle: 'expiredfixture', displayName: 'Expired Fixture',
  }, 422);
  assert.equal((await expiredRegistration.json()).code, 'invalid_registration');

  const ownerCode = await issueCode(ownerProfile.email);
  const wrongCode = ownerCode === '000000' ? '000001' : '000000';
  const incorrect = await authPost('verify', { email: ownerProfile.email, code: wrongCode }, 422);
  assert.equal((await incorrect.json()).code, 'invalid_code');
  const ownerToken = await newRegistration(ownerProfile.email, ownerCode);
  const replayedCode = await authPost('verify', { email: ownerProfile.email, code: ownerCode }, 422);
  assert.equal((await replayedCode.json()).code, 'invalid_code');
  const owner = await registerAccount(ownerToken, ownerProfile);
  assert.deepEqual(await authSession(owner), { ...anonymousSession, account: ownerProfile });
  const replayedRegistration = await authPost('register', {
    registrationToken: ownerToken, handle: 'replayed', displayName: 'Replay Fixture',
  }, 422);
  assert.equal((await replayedRegistration.json()).code, 'invalid_registration');

  const otherToken = await newRegistration(otherProfile.email, await issueCode(otherProfile.email));
  const duplicateHandle = await authPost('register', {
    registrationToken: otherToken, handle: ownerProfile.handle.toUpperCase(), displayName: otherProfile.displayName,
  }, 409);
  assert.equal((await duplicateHandle.json()).code, 'handle_taken');
  for (const [label, handle] of [
    ['blank', '   '],
    ['over 40 Unicode code points', `${otherProfile.handle}界`],
    ['invisible only', '\u200B\u2060'],
  ]) {
    const result = await authPost('register', {
      registrationToken: otherToken, handle, displayName: otherProfile.displayName,
    }, 422);
    assert.equal((await result.json()).code, 'invalid_handle', label);
  }
  const other = await registerAccount(otherToken, otherProfile);
  const digitProfile = { email: 'numeric-id@connect.ust.hk', handle: '7', displayName: 'Digit Fixture' };
  const digitToken = await newRegistration(digitProfile.email, await issueCode(digitProfile.email));
  const digitSession = await registerAccount(digitToken, digitProfile);
  assert.deepEqual(await authSession(digitSession), { ...anonymousSession, account: digitProfile });

  // Simulate a later sign-in without waiting for the production code-send cooldown.
  clockOffset += 15 * 60_000;
  const nextCode = await issueCode(ownerProfile.email);
  const existing = await authPost('verify', { email: ownerProfile.email, code: nextCode }, 200);
  assert.deepEqual(await existing.json(), { account: ownerProfile });
  const secondBrowser = accountCookie(existing);
  assert.notEqual(secondBrowser, owner);
  assert.deepEqual(await authSession(secondBrowser), { ...anonymousSession, account: ownerProfile });
  assert.deepEqual(await authSession(other), { ...anonymousSession, account: otherProfile });
  return { owner, other, secondBrowser };
}

async function listReviews(cookie) {
  return (await (await expectResponse('/api/reviews', { cookie }, 200)).json()).reviews;
}

async function checkHandleChange({ owner, other, secondBrowser }) {
  const rename = { handle: ' 9Cafe\u0301港科 ' };
  const anonymous = await authPost('handle', rename, 401);
  assert.equal((await anonymous.json()).code, 'sign_in_required');
  const invalid = await authPost('handle', { handle: '\u200B' }, 422, { cookie: owner });
  assert.equal((await invalid.json()).code, 'invalid_handle');

  const updated = await authPost('handle', rename, 200, { cookie: owner });
  assert.deepEqual(await updated.json(), { account: { ...ownerProfile, handle: '9Café港科' } });
  const renamed = { ...ownerProfile, handle: '9CAFé港科' };
  const caseOnly = await authPost('handle', { handle: renamed.handle }, 200, { cookie: owner });
  assert.deepEqual(await caseOnly.json(), { account: renamed });
  const duplicate = await authPost('handle', { handle: otherProfile.handle.toLowerCase() }, 409, { cookie: owner });
  assert.equal((await duplicate.json()).code, 'handle_taken');
  for (const cookie of [owner, secondBrowser]) {
    assert.deepEqual(await authSession(cookie), { ...anonymousSession, account: renamed });
  }
  const released = await authPost('handle', { handle: ownerProfile.handle }, 200, { cookie: other });
  assert.deepEqual(await released.json(), { account: { ...otherProfile, handle: ownerProfile.handle } });
  return renamed;
}

async function checkHostedReviews({ owner, other, secondBrowser }) {
  const data = {
    code: 'ISOM5650', section: 'L1', rating: 4, workload: 3, difficulty: 3,
    assessment: 'mixed', body: 'Local integration fixture. This is not a student review.',
  };
  for (const asset of protectedAssets) {
    const response = await expectResponse(asset, { cookie: owner }, 200);
    assert.equal(response.headers.get('vary'), 'Cookie');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  }
  const photo = await expectResponse('/cover.jpg', { cookie: owner }, 200);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual([...new Uint8Array(await photo.arrayBuffer()).slice(0, 2)], [255, 216]);
  assert.deepEqual(await listReviews(owner), []);
  await expectResponse('/api/reviews', { method: 'POST', data, cookie: owner, site: 'https://outside.test' }, 403);
  const noSignIn = await expectResponse('/api/reviews', { method: 'POST', data }, 401);
  assert.equal((await noSignIn.json()).code, 'sign_in_required');
  for (const grade of [92, {}, '界'.repeat(33), 'A\nB', 'A\u202e', '\uD800']) {
    const invalid = await expectResponse('/api/reviews', { method: 'POST', data: { ...data, grade }, cookie: owner }, 422);
    assert.equal((await invalid.json()).code, 'invalid_grade');
  }
  const created = await expectResponse('/api/reviews', { method: 'POST', data, cookie: owner }, 201);
  const { review } = await created.json();
  assert.equal(review.mine, true);
  assert.equal(review.grade, null);
  await expectResponse('/api/reviews', { method: 'POST', data, cookie: owner }, 409);
  const [publicReview] = await listReviews(other);
  assert.equal(publicReview.mine, false);
  assert.deepEqual(Object.keys(publicReview).sort(), [
    'assessment', 'body', 'code', 'createdAt', 'difficulty', 'grade', 'id', 'mine', 'rating', 'section', 'updatedAt', 'workload',
  ]);
  const renamedOwner = await checkHandleChange({ owner, other, secondBrowser });

  const record = `/api/reviews/${review.id}`;
  for (const [path, options] of [
    [record, { method: 'PATCH', data }],
    [record, { method: 'DELETE' }],
    [`${record}/report`, { method: 'POST', data: { reason: 'other' } }],
  ]) {
    const response = await expectResponse(path, options, 401);
    assert.equal((await response.json()).code, 'sign_in_required');
  }
  await expectResponse(record, { method: 'DELETE', cookie: other }, 404);
  await expectResponse(record, { method: 'PATCH', data, cookie: other }, 404);
  const addedGrade = await expectResponse(record, {
    method: 'PATCH', data: { ...data, grade: '  Re\u0301ussi · 92  ' }, cookie: secondBrowser,
  }, 200);
  assert.equal((await addedGrade.json()).review.grade, 'Réussi · 92');
  const edited = await expectResponse(record, { method: 'PATCH', data: { ...data, rating: 5 }, cookie: secondBrowser }, 200);
  const { review: editedReview } = await edited.json();
  assert.equal(editedReview.id, review.id);
  assert.equal(editedReview.mine, true);
  assert.equal(editedReview.rating, 5);
  assert.equal(editedReview.grade, 'Réussi · 92');
  const invalidEdit = await expectResponse(record, {
    method: 'PATCH', data: { ...data, rating: 1, grade: 'A\u2028B' }, cookie: owner,
  }, 422);
  assert.equal((await invalidEdit.json()).code, 'invalid_grade');
  assert.equal((await listReviews(other))[0].grade, 'Réussi · 92');
  const clearedGrade = await expectResponse(record, {
    method: 'PATCH', data: { ...data, rating: 5, grade: null }, cookie: owner,
  }, 200);
  assert.equal((await clearedGrade.json()).review.grade, null);
  const report = { method: 'POST', data: { reason: 'other' }, cookie: other };
  await expectResponse(`${record}/report`, report, 204);
  await expectResponse(`${record}/report`, report, 409);

  const legacyToken = 'e'.repeat(64);
  const legacyCookie = `__Host-msba_review_session=${legacyToken}`;
  const legacyOwnerHash = createHash('sha256').update(legacyToken).digest('hex');
  const legacyReviewId = randomUUID();
  const duplicateLegacyReviewId = randomUUID();
  const seedLegacy = db.prepare(`
    INSERT INTO reviews (id, owner_hash, code, section, rating, body, created_at)
    VALUES (?, ?, ?, 'L1', 3, 'Anonymous review fixture for account binding.', '2026-09-20T00:00:00.000Z')
  `);
  seedLegacy.run(legacyReviewId, legacyOwnerHash, 'ISOM5460');
  seedLegacy.run(duplicateLegacyReviewId, legacyOwnerHash, 'ISOM5650');
  const ownerWithLegacy = `${owner}; ${legacyCookie}`;
  assert.deepEqual(await authSession(ownerWithLegacy), { ...anonymousSession, account: renamedOwner, legacyReviews: 2 });
  await authPost('bind-reviews', {}, 401, { cookie: legacyCookie });
  const bound = await authPost('bind-reviews', {}, 200, { cookie: ownerWithLegacy });
  assert.deepEqual(await bound.json(), { bound: 1, skipped: 1 });
  const boundAgain = await authPost('bind-reviews', {}, 200, { cookie: ownerWithLegacy });
  assert.deepEqual(await boundAgain.json(), { bound: 0, skipped: 1 });
  const boundByOther = await authPost('bind-reviews', {}, 409, { cookie: `${other}; ${legacyCookie}` });
  assert.equal((await boundByOther.json()).code, 'legacy_already_bound');
  const afterBinding = new Map((await listReviews(secondBrowser)).map((item) => [item.id, item]));
  assert.equal(afterBinding.get(legacyReviewId).mine, true);
  assert.equal(afterBinding.get(legacyReviewId).grade, null);
  assert.equal(afterBinding.get(duplicateLegacyReviewId).mine, false);
  assert.equal(afterBinding.get(review.id).mine, true);
  assert.equal(afterBinding.get(review.id).rating, 5);
  const hashForReview = db.prepare('SELECT owner_hash FROM reviews WHERE id = ?');
  assert.equal(hashForReview.get(duplicateLegacyReviewId).owner_hash, legacyOwnerHash);
  assert.equal(hashForReview.get(legacyReviewId).owner_hash, hashForReview.get(review.id).owner_hash);
  assert.ok((await listReviews(other)).every((item) => item.mine === false));
  await expectResponse(`/api/reviews/${legacyReviewId}`, { method: 'DELETE', cookie: secondBrowser }, 204);
  await expectResponse(record, { method: 'DELETE', cookie: owner }, 204);
  assert.deepEqual((await listReviews(other)).map((item) => item.id), [duplicateLegacyReviewId]);

  for (const code of ['ISOM5580', 'SPRING-ISOM5580']) {
    const payload = { ...data, code, section: 'L2', grade: '   ' };
    if (code.startsWith('SPRING-')) {
      await expectResponse('/api/reviews', { method: 'POST', data: payload, cookie: owner }, 422);
      payload.section = 'L1';
      payload.grade = `  ${'🟢'.repeat(32)}  `;
    }
    const createdTermReview = await expectResponse('/api/reviews', { method: 'POST', data: payload, cookie: owner }, 201);
    assert.equal((await createdTermReview.json()).review.grade, payload.grade.trim() || null);
  }
  const termReviews = (await listReviews(owner)).filter((item) => item.mine);
  assert.deepEqual(termReviews.map((item) => item.code).sort(), ['ISOM5580', 'SPRING-ISOM5580']);
  for (const item of termReviews) {
    await expectResponse(`/api/reviews/${item.id}`, { method: 'DELETE', cookie: owner }, 204);
  }
  const logout = await authPost('logout', {}, 204, { cookie: secondBrowser });
  assert.match(logout.headers.getSetCookie().join('\n'), /Max-Age=0/);
  assert.deepEqual(await authSession(secondBrowser), anonymousSession);
  assert.deepEqual(await authSession(owner), { ...anonymousSession, account: renamedOwner });
  await expectResponse('/api/reviews', { cookie: secondBrowser }, 401);
  await expectResponse('/catalog.mjs', { cookie: secondBrowser }, 401);
  await expectResponse('/api/reviews', { method: 'POST', data, cookie: secondBrowser }, 401);
  assert.deepEqual((await listReviews(owner)).map((item) => item.id), [duplicateLegacyReviewId]);

  clockOffset += 31 * 24 * 60 * 60_000;
  const expired = await authPost('handle', { handle: 'expired-session' }, 401, { cookie: owner });
  assert.equal((await expired.json()).code, 'sign_in_required');
  await expectResponse('/catalog.mjs', { cookie: owner }, 401);
}

async function checkBrevoTransport() {
  const email = 'brevo-transport-fixture@connect.ust.hk';
  const sender = 'sender-fixture@example.test';
  const key = 'fake-brevo-api-key';
  const baseBindings = { DB: env.DB, AUTH_CODE_SECRET: env.AUTH_CODE_SECRET };
  const deliveries = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const outbound = new Request(input, options);
    deliveries.push({ outbound, payload: await outbound.json() });
    return Response.json({ messageId: '<brevo-transport-fixture>' }, { status: 201 });
  };
  try {
    for (const configuredValues of [{ BREVO_API_KEY: key }, { BREVO_FROM: sender }]) {
      const bindings = { ...baseBindings, ...configuredValues };
      const session = await expectResponse('/api/auth/session', { bindings }, 200);
      assert.deepEqual(await session.json(), { ...anonymousSession, enabled: false, verificationProvider: null });
      const response = await authPost('code', { email }, 503, { bindings });
      assert.equal((await response.json()).code, 'auth_unavailable');
    }
    assert.equal(deliveries.length, 0, 'Partial Brevo settings must never send mail');

    const bindings = { ...baseBindings, BREVO_API_KEY: key, BREVO_FROM: sender };
    const session = await expectResponse('/api/auth/session', { bindings }, 200);
    assert.deepEqual(await session.json(), { ...anonymousSession, verificationProvider: 'brevo' });
    const response = await authPost('code', { email }, 202, { bindings });
    assert.deepEqual(await response.json(), { sent: true });
    assert.equal(deliveries.length, 1);
    const [{ outbound, payload }] = deliveries;
    assert.equal(outbound.url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(outbound.method, 'POST');
    assert.equal(outbound.redirect, 'manual');
    assert.equal(outbound.headers.get('api-key'), key);
    assert.equal(outbound.headers.get('content-type'), 'application/json');
    assert.deepEqual(payload.sender, { name: 'MSBA Coursebook', email: sender });
    assert.deepEqual(payload.replyTo, { email: sender });
    assert.deepEqual(payload.to, [{ email }]);
    assert.equal(payload.subject, 'Your MSBA Coursebook verification code');
    const code = payload.textContent.match(/\b\d{6}\b/)?.[0];
    assert.ok(code, 'Brevo email must contain the issued six-digit code');
    const verification = await authPost('verify', { email, code }, 200, { bindings });
    assert.ok((await verification.json()).registrationToken);
    assert.equal(deliveries.length, 1, 'Verifying a code must not send additional mail');
  } finally {
    globalThis.fetch = previousFetch;
  }
}

async function checkResendTransport() {
  const email = 'resend-transport-fixture@connect.ust.hk';
  const sender = 'MSBA Coursebook <msba@ustmsba.com>';
  const key = 'fake-resend-api-key';
  const bindings = {
    DB: env.DB,
    AUTH_CODE_SECRET: env.AUTH_CODE_SECRET,
    BREVO_API_KEY: 'fake-legacy-api-key',
    BREVO_FROM: 'old-sender@example.test',
    AUTH_FROM: sender,
  };
  const deliveries = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const outbound = new Request(input, options);
    deliveries.push({ outbound, payload: await outbound.json() });
    return Response.json({ id: 'resend-transport-fixture' });
  };
  try {
    const incomplete = { ...bindings, AUTH_MAIL_PROVIDER: 'resend' };
    const disabled = await expectResponse('/api/auth/session', { bindings: incomplete }, 200);
    assert.deepEqual(await disabled.json(), { ...anonymousSession, enabled: false, verificationProvider: null });
    const rejected = await authPost('code', { email }, 503, { bindings: incomplete });
    assert.equal((await rejected.json()).code, 'auth_unavailable');
    assert.equal(deliveries.length, 0, 'A missing Resend key must not send through Brevo');

    const bothProviders = { ...bindings, RESEND_API_KEY: key };
    const defaults = await expectResponse('/api/auth/session', { bindings: bothProviders }, 200);
    assert.deepEqual(await defaults.json(), { ...anonymousSession, verificationProvider: 'resend' });
    const configured = { ...bothProviders, AUTH_MAIL_PROVIDER: 'resend' };
    const response = await authPost('code', { email }, 202, { bindings: configured });
    assert.deepEqual(await response.json(), { sent: true });
    assert.equal(deliveries.length, 1);
    const [{ outbound, payload }] = deliveries;
    assert.equal(outbound.url, 'https://api.resend.com/emails');
    assert.equal(outbound.headers.get('authorization'), `Bearer ${key}`);
    assert.equal(payload.from, sender);
    assert.deepEqual(payload.to, [email]);
    assert.match(payload.text, /\b\d{6}\b/);
  } finally {
    globalThis.fetch = previousFetch;
  }
}

Date.now = () => actualNow() + clockOffset;
try {
  await checkHostedReviews(await checkAuthentication());
  await checkBrevoTransport();
  await checkResendTransport();
} finally {
  Date.now = actualNow;
  db.close();
}
console.log('Verified the Worker bundle, course data, planner, comparison, hosted account flows, review binding and mail transports.');
