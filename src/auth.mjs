const codeLifetime = 10 * 60;
const codeCooldown = 60;
const maximumCodeAttempts = 6;
const registrationLifetime = 10 * 60;
const accountSessionLifetime = 30 * 24 * 60 * 60;
const encoder = new TextEncoder();

function seconds() {
  return Math.floor(Date.now() / 1000);
}

function hex(bytes) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function randomToken() {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

function randomCode() {
  const word = new Uint32Array(1);
  // Rejection sampling avoids a bias when mapping 32 random bits to six digits.
  do crypto.getRandomValues(word);
  while (word[0] >= 4_294_000_000);
  return String(word[0] % 1_000_000).padStart(6, '0');
}

async function tokenHash(token) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(token))));
}

function mailTransport(env) {
  const configured = (value) => typeof value === 'string' && value.trim().length > 0;
  const provider = configured(env.AUTH_MAIL_PROVIDER) ? env.AUTH_MAIL_PROVIDER.trim() : null;
  if (provider !== null && provider !== 'resend' && provider !== 'brevo') return null;
  if (provider === null && typeof env.AUTH_SEND === 'function') return 'local';
  if (provider !== 'brevo' && configured(env.RESEND_API_KEY) && configured(env.AUTH_FROM)) return 'resend';
  if (provider !== 'resend' && configured(env.BREVO_API_KEY) && configured(env.BREVO_FROM)
      && /^[^\s@<>,;]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(env.BREVO_FROM.trim())) return 'brevo';
  return null;
}

function authEnabled(env) {
  return typeof env.AUTH_CODE_SECRET === 'string' && env.AUTH_CODE_SECRET.trim().length >= 32
    && mailTransport(env) !== null;
}

async function hmacKey(secret) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
}

async function hmac(key, ...parts) {
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(parts.join('\u0000')));
  return hex(new Uint8Array(digest));
}

function accountCookie(request, token, maxAge = accountSessionLifetime) {
  const secure = new URL(request.url).protocol === 'https:';
  const name = secure ? '__Host-msba_account_session' : 'msba_account_session';
  if (token !== undefined) {
    return `${name}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
  }
  const entry = (request.headers.get('cookie') || '').split(';')
    .map((item) => item.trim()).find((item) => item.startsWith(`${name}=`));
  return entry?.slice(name.length + 1);
}

function allowedTransport(request) {
  const { protocol, hostname } = new URL(request.url);
  return protocol === 'https:' || (protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname));
}

async function accountCookieHash(request) {
  if (!allowedTransport(request)) return null;
  const token = accountCookie(request);
  return token && /^[a-f0-9]{64}$/.test(token) ? tokenHash(token) : null;
}

function formatAccount(row) {
  return { id: row.id, email: row.email, handle: row.handle, displayName: row.display_name || row.handle };
}

function privateAccount(account) {
  if (!account) return null;
  const { email, handle, displayName } = account;
  return { email, handle, displayName };
}

export async function accountSession(request, db) {
  const hash = await accountCookieHash(request);
  if (!hash) return null;
  const row = await db.prepare(`
    SELECT account.id, account.email, account.handle, account.display_name
    FROM auth_sessions AS session
    JOIN auth_accounts AS account ON account.id = session.account_id
    WHERE session.token_hash = ? AND session.expires_at > ?
  `).bind(hash, seconds()).first();
  return row ? formatAccount(row) : null;
}

function normalizeEmail(value, RequestError) {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!/^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?@connect\.ust\.hk$/.test(email) || email.includes('..')) {
    throw new RequestError(422, 'invalid_email', 'Use your @connect.ust.hk student email address.');
  }
  return email;
}

function checkHandle(value, RequestError) {
  const handle = typeof value === 'string' ? value.trim().normalize('NFC') : '';
  if (Array.from(handle).length > 40 || /[\p{Cc}\p{Bidi_Control}]/u.test(handle) || !/[\p{L}\p{N}\p{P}\p{S}]/u.test(handle)) {
    throw new RequestError(422, 'invalid_handle', 'Choose a unique ID with 1–40 visible characters.');
  }
  return handle;
}

function checkDisplayName(value, RequestError) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string') {
    throw new RequestError(422, 'invalid_display_name', 'Use a display name with up to 40 characters.');
  }
  const name = value.trim().normalize('NFC');
  if (Array.from(name).length > 40 || /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(name)) {
    throw new RequestError(422, 'invalid_display_name', 'Use a display name with up to 40 characters.');
  }
  return name || null;
}

async function reserveRate(request, db, key, email, purpose, now, RequestError) {
  // Only this Cloudflare-provided address header is used, and only in keyed digests.
  const address = request.headers.get('cf-connecting-ip') || 'unknown';
  const limits = purpose === 'send' ? [6, 15, 180] : [24, 80, 900];
  const windowStart = now - now % 3600;
  const [emailBucket, addressBucket] = await Promise.all([
    hmac(key, 'rate', purpose, 'email', email),
    hmac(key, 'rate', purpose, 'address', address),
  ]);
  const { results } = await db.prepare(`
    WITH desired (bucket, cap) AS (VALUES (?, ?), (?, ?), (?, ?))
    INSERT INTO auth_rate_limits (bucket, window_start, count)
    SELECT bucket, ?, 1 FROM desired
    WHERE NOT EXISTS (
      SELECT 1 FROM desired AS item
      JOIN auth_rate_limits AS state ON state.bucket = item.bucket AND state.window_start = ?
      WHERE state.count >= item.cap
    )
    ON CONFLICT (bucket, window_start) DO UPDATE SET count = count + 1
    RETURNING bucket
  `).bind(emailBucket, limits[0], addressBucket, limits[1], `${purpose}:all`, limits[2], windowStart, windowStart).all();
  if (results.length !== limits.length) {
    throw new RequestError(429, 'code_rate_limited', 'Too many attempts. Please wait before trying again.');
  }
}

async function sendEmail(env, email, code) {
  const transport = mailTransport(env);
  if (transport === 'local') {
    await env.AUTH_SEND({ email, code, expiresInMinutes: codeLifetime / 60 });
    return;
  }
  if (!transport) throw new Error('Mail transport is not configured');

  const subject = 'Your MSBA Coursebook verification code';
  const text = `Your MSBA Coursebook verification code is ${code}.\n\nIt expires in ${codeLifetime / 60} minutes and can be used once. If you didn't request this code, you can ignore this email.`;
  const brevo = transport === 'brevo';
  const url = brevo ? 'https://api.brevo.com/v3/smtp/email' : 'https://api.resend.com/emails';
  const authorization = brevo
    ? { 'api-key': env.BREVO_API_KEY.trim() }
    : { authorization: `Bearer ${env.RESEND_API_KEY.trim()}` };
  const from = brevo ? env.BREVO_FROM.trim() : env.AUTH_FROM.trim();
  const content = brevo
    ? {
      sender: { email: from, name: 'MSBA Coursebook' },
      replyTo: { email: from },
      to: [{ email }],
      subject,
      textContent: text,
    }
    : { from, to: [email], subject, text };
  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      // Refuse 3xx responses without forwarding credentials on older Workers runtimes.
      redirect: 'manual',
      headers: { ...authorization, 'content-type': 'application/json' },
      body: JSON.stringify(content),
      signal: AbortSignal.timeout(12000),
    });
  } catch (error) {
    console.warn('Verification email request failed', {
      provider: transport,
      reason: error?.name === 'TimeoutError' ? 'timeout' : 'connection',
    });
    throw new Error('Mail delivery failed');
  }
  if (!response.ok) {
    const failure = await response.json().catch(() => null);
    const providerMessage = typeof failure?.message === 'string' ? failure.message : '';
    const activationRequired = /not (?:yet )?activated|sending platform is (?:currently )?disabled/i.test(providerMessage);
    console.warn('Verification email provider refused the request', {
      provider: transport,
      status: response.status,
      reason: activationRequired ? 'account_activation' : 'provider_rejection',
    });
    throw new Error('Mail delivery failed');
  }
  if (response.body) await response.body.cancel().catch(() => {});
}

async function pruneExpired(db, now) {
  await db.batch([
    db.prepare('DELETE FROM auth_rate_limits WHERE window_start < ?').bind(now - 86400),
    db.prepare('DELETE FROM auth_codes WHERE issued_at < ?').bind(now - 86400),
    db.prepare('DELETE FROM auth_registrations WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM auth_sessions WHERE expires_at <= ?').bind(now),
  ]);
}

async function requestCode(request, env, api) {
  const { RequestError, json, readJson } = api;
  const email = normalizeEmail((await readJson(request)).email, RequestError);
  const now = seconds();
  const db = env.DB;
  const previous = await db.prepare('SELECT issued_at FROM auth_codes WHERE email = ?').bind(email).first();
  if (previous && previous.issued_at > now - codeCooldown) {
    throw new RequestError(429, 'code_rate_limited', 'Please wait one minute before requesting another code.');
  }
  const key = await hmacKey(env.AUTH_CODE_SECRET);
  await reserveRate(request, db, key, email, 'send', now, RequestError);
  const code = randomCode();
  const challenge = crypto.randomUUID();
  const digest = await hmac(key, 'code', email, challenge, code);
  const row = await db.prepare(`
    INSERT INTO auth_codes (email, challenge_id, code_hash, issued_at, expires_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (email) DO UPDATE SET challenge_id = excluded.challenge_id, code_hash = excluded.code_hash,
      issued_at = excluded.issued_at, expires_at = excluded.expires_at, attempts = 0, verified_with = NULL
    WHERE auth_codes.issued_at <= ?
    RETURNING challenge_id
  `).bind(email, challenge, digest, now, now + codeLifetime, now - codeCooldown).first();
  if (!row) throw new RequestError(429, 'code_rate_limited', 'Please wait one minute before requesting another code.');
  try {
    await sendEmail(env, email, code);
  } catch {
    await db.prepare('UPDATE auth_codes SET expires_at = 0 WHERE email = ? AND challenge_id = ?')
      .bind(email, challenge).run();
    throw new RequestError(503, 'code_delivery_failed', 'The email could not be sent. Please try again in a minute.');
  }
  if (crypto.getRandomValues(new Uint8Array(1))[0] < 16) {
    await pruneExpired(db, now).catch(() => {});
  }
  return json({ sent: true }, { status: 202 });
}

function invalidCode(RequestError) {
  return new RequestError(422, 'invalid_code', 'This code is invalid or expired. Request a new code if needed.');
}

async function verifyCode(request, env, api) {
  const { RequestError, json, readJson } = api;
  const payload = await readJson(request);
  const email = normalizeEmail(payload.email, RequestError);
  const code = typeof payload.code === 'string' ? payload.code.trim() : '';
  if (!/^[0-9]{6}$/.test(code)) throw invalidCode(RequestError);
  const now = seconds();
  const db = env.DB;
  const key = await hmacKey(env.AUTH_CODE_SECRET);
  await reserveRate(request, db, key, email, 'verify', now, RequestError);
  const active = await db.prepare('SELECT challenge_id FROM auth_codes WHERE email = ?').bind(email).first();
  if (!active) throw invalidCode(RequestError);
  const challenge = active.challenge_id;
  const verification = crypto.randomUUID();
  const sessionToken = randomToken();
  const registrationToken = randomToken();
  const [digest, sessionHash, registrationHash] = await Promise.all([
    hmac(key, 'code', email, challenge, code), tokenHash(sessionToken), tokenHash(registrationToken),
  ]);
  const accepted = `EXISTS (SELECT 1 FROM auth_codes WHERE email = ? AND challenge_id = ? AND verified_with = ?)`;
  // All statements run together so every accepted code creates one usable result.
  const [, , registration, account] = await db.batch([
    db.prepare(`
      UPDATE auth_codes SET attempts = attempts + 1, verified_with = CASE WHEN code_hash = ? THEN ? ELSE NULL END
      WHERE email = ? AND challenge_id = ? AND expires_at > ? AND attempts < ? AND verified_with IS NULL
    `).bind(digest, verification, email, challenge, now, maximumCodeAttempts),
    db.prepare(`
      INSERT INTO auth_sessions (token_hash, account_id, expires_at)
      SELECT ?, id, ? FROM auth_accounts WHERE email = ? AND ${accepted}
    `).bind(sessionHash, now + accountSessionLifetime, email, email, challenge, verification),
    db.prepare(`
      INSERT INTO auth_registrations (token_hash, email, expires_at)
      SELECT ?, ?, ? WHERE ${accepted} AND NOT EXISTS (SELECT 1 FROM auth_accounts WHERE email = ?)
      RETURNING token_hash
    `).bind(registrationHash, email, now + registrationLifetime, email, challenge, verification, email),
    db.prepare(`
      SELECT id, email, handle, display_name FROM auth_accounts
      WHERE id = (SELECT account_id FROM auth_sessions WHERE token_hash = ?)
    `).bind(sessionHash),
  ]);
  if (account.results[0]) {
    return json({ account: privateAccount(formatAccount(account.results[0])) }, {
      cookie: accountCookie(request, sessionToken),
    });
  }
  if (registration.results.length) return json({ registrationToken });
  throw invalidCode(RequestError);
}

function invalidRegistration(RequestError) {
  return new RequestError(422, 'invalid_registration', 'Your registration link has expired. Verify your email again.');
}

async function registerAccount(request, env, api) {
  const { RequestError, json, readJson } = api;
  const payload = await readJson(request);
  const { registrationToken } = payload;
  if (typeof registrationToken !== 'string' || !/^[a-f0-9]{64}$/.test(registrationToken)) {
    throw invalidRegistration(RequestError);
  }
  const handle = checkHandle(payload.handle, RequestError);
  const displayName = checkDisplayName(payload.displayName, RequestError);
  const now = seconds();
  const db = env.DB;
  const id = crypto.randomUUID();
  const sessionToken = randomToken();
  const [registrationHash, sessionHash] = await Promise.all([tokenHash(registrationToken), tokenHash(sessionToken)]);
  const [account] = await db.batch([
    db.prepare(`
      INSERT INTO auth_accounts (id, email, handle, display_name, created_at)
      SELECT ?, email, ?, ?, ? FROM auth_registrations WHERE token_hash = ? AND expires_at > ?
      ON CONFLICT DO NOTHING
      RETURNING id, email, handle, display_name
    `).bind(id, handle, displayName, now, registrationHash, now),
    db.prepare(`
      INSERT INTO auth_sessions (token_hash, account_id, expires_at)
      SELECT ?, id, ? FROM auth_accounts WHERE id = ?
    `).bind(sessionHash, now + accountSessionLifetime, id),
    db.prepare('DELETE FROM auth_registrations WHERE email = (SELECT email FROM auth_accounts WHERE id = ?)').bind(id),
  ]);
  if (account.results[0]) {
    return json({ account: privateAccount(formatAccount(account.results[0])) }, {
      status: 201, cookie: accountCookie(request, sessionToken),
    });
  }
  const conflicts = await db.prepare(`
    SELECT EXISTS (SELECT 1 FROM auth_accounts WHERE email = registration.email) AS account_exists,
           EXISTS (SELECT 1 FROM auth_accounts WHERE handle = ?) AS handle_taken
    FROM auth_registrations AS registration WHERE token_hash = ? AND expires_at > ?
  `).bind(handle, registrationHash, now).first();
  if (conflicts?.account_exists) throw new RequestError(409, 'account_exists', 'This address already has an account. Sign in again.');
  if (conflicts?.handle_taken) throw new RequestError(409, 'handle_taken', 'That handle is already taken.');
  throw invalidRegistration(RequestError);
}

async function updateHandle(request, db, api) {
  const { RequestError, json, readJson } = api;
  const hash = await accountCookieHash(request);
  if (!hash) throw new RequestError(401, 'sign_in_required', 'Sign in with your student email to continue.');

  const handle = checkHandle((await readJson(request)).handle, RequestError);
  const row = await db.prepare(`
    UPDATE auth_accounts SET handle = ?
    WHERE id = (SELECT account_id FROM auth_sessions WHERE token_hash = ? AND expires_at > ?)
      AND NOT EXISTS (
        SELECT 1 FROM auth_accounts AS existing
        WHERE existing.handle = ? AND existing.id <> auth_accounts.id
      )
    RETURNING id, email, handle, display_name
  `).bind(handle, hash, seconds(), handle).first();
  if (row) return json({ account: privateAccount(formatAccount(row)) });
  if (!await accountSession(request, db)) {
    throw new RequestError(401, 'sign_in_required', 'Sign in with your student email to continue.');
  }
  throw new RequestError(409, 'handle_taken', 'That handle is already taken.');
}

async function legacyReviewCount(db, legacyHash) {
  if (!legacyHash) return 0;
  const row = await db.prepare('SELECT COUNT(*) AS count FROM reviews WHERE owner_hash = ?').bind(legacyHash).first();
  return row.count;
}

async function bindLegacyReviews(request, db, api) {
  const { RequestError, json, session } = api;
  const [account, { hash: legacyHash }] = await Promise.all([accountSession(request, db), session(request, { issue: false })]);
  if (!account) throw new RequestError(401, 'sign_in_required', 'Sign in with your student email to continue.');
  if (!legacyHash) return json({ bound: 0, skipped: 0 });

  const accountOwner = `account:${account.id}`;
  const [, transfer, binding, remaining] = await db.batch([
    db.prepare(`
      INSERT INTO auth_review_bindings (legacy_hash, account_id, bound_at)
      SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM reviews WHERE owner_hash = ?)
      ON CONFLICT (legacy_hash) DO NOTHING
    `).bind(legacyHash, account.id, seconds(), legacyHash),
    db.prepare(`
      UPDATE reviews SET owner_hash = ?
      WHERE owner_hash = ?
        AND EXISTS (SELECT 1 FROM auth_review_bindings WHERE legacy_hash = ? AND account_id = ?)
        AND NOT EXISTS (SELECT 1 FROM reviews AS owned WHERE owned.owner_hash = ? AND owned.code = reviews.code)
      RETURNING id
    `).bind(accountOwner, legacyHash, legacyHash, account.id, accountOwner),
    db.prepare('SELECT account_id FROM auth_review_bindings WHERE legacy_hash = ?').bind(legacyHash),
    db.prepare('SELECT COUNT(*) AS count FROM reviews WHERE owner_hash = ?').bind(legacyHash),
  ]);
  if (binding.results[0] && binding.results[0].account_id !== account.id) {
    throw new RequestError(409, 'legacy_already_bound', 'These browser reviews are linked to another account.');
  }
  return json({ bound: transfer.results.length, skipped: remaining.results[0].count });
}

export async function handleAuth(request, env, url, api) {
  const { json, session, RequestError, methodNotAllowed } = api;
  const action = url.pathname.slice('/api/auth/'.length);
  if (action === 'session') {
    if (request.method !== 'GET') return methodNotAllowed('GET');
    const [account, { hash }] = await Promise.all([accountSession(request, env.DB), session(request, { issue: false })]);
    const legacyReviews = await legacyReviewCount(env.DB, hash);
    const enabled = allowedTransport(request) && authEnabled(env);
    return json({ account: privateAccount(account), legacyReviews, enabled, verificationProvider: enabled ? mailTransport(env) : null });
  }
  if (!['code', 'verify', 'register', 'logout', 'bind-reviews', 'handle'].includes(action)) {
    throw new RequestError(404, 'not_found', 'This endpoint was not found.');
  }
  if (request.method !== 'POST') return methodNotAllowed('POST');
  if (action === 'logout') {
    const hash = await accountCookieHash(request);
    if (hash) await env.DB.prepare('DELETE FROM auth_sessions WHERE token_hash = ?').bind(hash).run();
    return json(null, { status: 204, cookie: accountCookie(request, '', 0) });
  }
  if (action === 'bind-reviews') return bindLegacyReviews(request, env.DB, api);
  if (action === 'handle') return updateHandle(request, env.DB, api);
  if (!allowedTransport(request) || !authEnabled(env)) {
    throw new RequestError(503, 'auth_unavailable', 'Student email sign-in is temporarily unavailable.');
  }
  if (action === 'code') return requestCode(request, env, api);
  if (action === 'verify') return verifyCode(request, env, api);
  return registerAccount(request, env, api);
}
