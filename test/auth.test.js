const test = require('node:test');
const assert = require('node:assert/strict');
const { createAuth, MAX_FAILED_ATTEMPTS, LOCK_MINUTES } = require('../backend/auth');
const { hashPassword, verifyPassword, passwordProblem } = require('../backend/passwords');
const { signToken, verifyToken, readCookie, getSecret } = require('../backend/session');

const SECRET = 'x'.repeat(40);
const NOW = Date.UTC(2026, 11, 10, 6, 0, 0); // fixed clock so expiry tests are exact
const nowSeconds = Math.floor(NOW / 1000);

// ---- a tiny fake database holding one user: alice / "correct horse" ----
async function makeDb(overrides = {}) {
  const user = {
    id: 7, username: 'alice', full_name: 'Alice Cruz', is_active: true, locked_until: null,
    password_hash: await hashPassword('correct horse'), password_changed: nowSeconds - 3600, ...overrides
  };
  const calls = [];
  return {
    user, calls,
    async rpc(name, args) {
      calls.push([name, args]);
      if (name === 'ffs_get_user') return args.p_username.toLowerCase() === user.username ? user : null;
      if (name === 'ffs_get_user_by_id') return args.p_id === user.id ? user : null;
      if (name === 'ffs_record_login') return null;
      throw new Error(`unexpected rpc ${name}`);
    }
  };
}

function fakeRes() {
  const out = { status: 200, headers: {}, body: null, redirectedTo: null };
  const res = {
    status(code) { out.status = code; return res; },
    set(name, value) { out.headers[name] = value; return res; },
    json(body) { out.body = body; return res; },
    redirect(code, to) { out.status = code; out.redirectedTo = to; return res; }
  };
  return { res, out };
}

async function call(handler, req) {
  const { res, out } = fakeRes();
  let nexted = false;
  await handler({ headers: {}, ...req }, res, () => { nexted = true; });
  return { ...out, nexted };
}

function cookieFor(token) { return { cookie: `ffs_session=${token}` }; }
function tokenFor(overrides = {}) {
  return signToken({ uid: 7, u: 'alice', iat: nowSeconds, exp: nowSeconds + 3600, ...overrides }, SECRET);
}

async function setup(dbOverrides, env = { SESSION_SECRET: SECRET }) {
  const db = await makeDb(dbOverrides);
  return { db, auth: createAuth({ db, env, now: () => NOW }) };
}

// ---------------- passwords ----------------

test('passwords: hash then verify; wrong password and junk hashes fail', async () => {
  const hash = await hashPassword('s3cret-pass');
  assert.match(hash, /^scrypt\$/);
  assert.notEqual(hash, await hashPassword('s3cret-pass')); // salted: same password, different hash
  assert.equal(await verifyPassword('s3cret-pass', hash), true);
  assert.equal(await verifyPassword('s3cret-pasx', hash), false);
  assert.equal(await verifyPassword('anything', 'not-a-hash'), false);
  assert.equal(await verifyPassword('anything', null), false);
});

test('passwords: new passwords need at least 8 characters', () => {
  assert.ok(passwordProblem('short'));
  assert.ok(passwordProblem('        '));
  assert.ok(passwordProblem('x'.repeat(500)));
  assert.equal(passwordProblem('long enough'), null);
});

// ---------------- session tokens ----------------

test('session token: valid, tampered, expired and wrong-secret tokens', () => {
  const token = tokenFor();
  assert.equal(verifyToken(token, SECRET, nowSeconds).uid, 7);
  assert.equal(verifyToken(token + 'x', SECRET, nowSeconds), null);
  assert.equal(verifyToken(token, 'y'.repeat(40), nowSeconds), null);
  assert.equal(verifyToken(token, SECRET, nowSeconds + 3601), null); // expired
  const [body] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ uid: 1, iat: nowSeconds, exp: nowSeconds + 9999 })).toString('base64url');
  assert.equal(verifyToken(`${forged}.${token.split('.')[1]}`, SECRET, nowSeconds), null); // body swapped
  assert.equal(verifyToken(body, SECRET, nowSeconds), null);
  assert.equal(verifyToken('', SECRET, nowSeconds), null);
});

test('session: cookie reading and secret rules', () => {
  assert.equal(readCookie('a=1; ffs_session=abc.def; b=2'), 'abc.def');
  assert.equal(readCookie('a=1'), null);
  assert.equal(getSecret({ SESSION_SECRET: SECRET }), SECRET);
  assert.equal(getSecret({ SESSION_SECRET: 'too short', VERCEL: '1' }), null); // never guessed on Vercel
});

// ---------------- login ----------------

test('login: correct password sets a secure HttpOnly cookie and records success', async () => {
  const { db, auth } = await setup();
  const r = await call(auth.login, { body: { username: 'Alice', password: 'correct horse' }, secure: true });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { username: 'alice', fullName: 'Alice Cruz' });
  const cookie = r.headers['Set-Cookie'];
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  const token = /ffs_session=([^;]+)/.exec(cookie)[1];
  assert.equal(verifyToken(token, SECRET, nowSeconds).uid, 7);
  const record = db.calls.find(([name]) => name === 'ffs_record_login');
  assert.equal(record[1].p_success, true);
});

test('login: wrong password is refused with the same message as an unknown user', async () => {
  const { db, auth } = await setup();
  const wrong = await call(auth.login, { body: { username: 'alice', password: 'nope nope' } });
  const unknown = await call(auth.login, { body: { username: 'nobody', password: 'nope nope' } });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.body.message, unknown.body.message);
  assert.equal(wrong.headers['Set-Cookie'], undefined);
  const records = db.calls.filter(([name]) => name === 'ffs_record_login');
  assert.equal(records.length, 1); // only the real account counts failures
  assert.deepEqual(records[0][1], {
    p_id: 7, p_success: false, p_max_attempts: MAX_FAILED_ATTEMPTS, p_lock_minutes: LOCK_MINUTES
  });
});

test('login: a locked account is refused even with the right password', async () => {
  const { auth } = await setup({ locked_until: new Date(NOW + 5 * 60000).toISOString() });
  const r = await call(auth.login, { body: { username: 'alice', password: 'correct horse' } });
  assert.equal(r.status, 429);
  assert.match(r.body.message, /5 minutes/);
  assert.equal(r.headers['Set-Cookie'], undefined);
});

test('login: an expired lock no longer blocks', async () => {
  const { auth } = await setup({ locked_until: new Date(NOW - 1000).toISOString() });
  const r = await call(auth.login, { body: { username: 'alice', password: 'correct horse' } });
  assert.equal(r.status, 200);
});

test('login: a disabled account cannot sign in', async () => {
  const { auth } = await setup({ is_active: false });
  const r = await call(auth.login, { body: { username: 'alice', password: 'correct horse' } });
  assert.equal(r.status, 401);
  assert.equal(r.headers['Set-Cookie'], undefined);
});

test('login: missing or odd input is refused without touching the database', async () => {
  const { db, auth } = await setup();
  for (const body of [undefined, {}, { username: 'alice' }, { username: 5, password: 'x' }, { username: 'a', password: 'x'.repeat(1000) }]) {
    assert.equal((await call(auth.login, { body })).status, 401);
  }
  assert.equal(db.calls.length, 0);
});

test('login: without SESSION_SECRET on Vercel it explains how to fix it', async () => {
  const { auth } = await setup({}, { VERCEL: '1' });
  const r = await call(auth.login, { body: { username: 'alice', password: 'correct horse' } });
  assert.equal(r.status, 503);
  assert.match(r.body.message, /SESSION_SECRET/);
});

test('login: database errors become a safe message on Vercel', async () => {
  const auth = createAuth({ db: { rpc: async () => { throw new Error('secret detail'); } }, env: { SESSION_SECRET: SECRET, VERCEL: '1' }, now: () => NOW });
  const origError = console.error; console.error = () => {};
  const r = await call(auth.login, { body: { username: 'alice', password: 'correct horse' } });
  console.error = origError;
  assert.equal(r.status, 500);
  assert.doesNotMatch(JSON.stringify(r.body), /secret detail/);
});

// ---------------- being signed in ----------------

test('requireSession: no cookie -> 401', async () => {
  const { auth } = await setup();
  const r = await call(auth.requireSession, {});
  assert.equal(r.status, 401);
  assert.equal(r.nexted, false);
});

test('requireSession: valid cookie continues and names the person in the history', async () => {
  const { auth } = await setup();
  const req = { headers: cookieFor(tokenFor()) };
  const r = await call(auth.requireSession, req);
  assert.equal(r.nexted, true);
});

test('requireSession: sets req.actor to the username', async () => {
  const { auth } = await setup();
  const req = { headers: cookieFor(tokenFor()) };
  const { res } = fakeRes();
  await auth.requireSession(req, res, () => {});
  assert.equal(req.actor, 'alice');
});

test('requireSession: forged, expired, disabled or pre-password-change sessions are refused', async () => {
  const good = tokenFor();
  const cases = [
    ['forged', {}, good.slice(0, -2) + 'zz'],
    ['expired', {}, tokenFor({ iat: nowSeconds - 7200, exp: nowSeconds - 10 })],
    ['disabled account', { is_active: false }, good],
    ['password changed after sign-in', { password_changed: nowSeconds + 60 }, good],
    ['deleted user', {}, tokenFor({ uid: 999 })]
  ];
  for (const [label, dbOverrides, token] of cases) {
    const { auth } = await setup(dbOverrides);
    const r = await call(auth.requireSession, { headers: cookieFor(token) });
    assert.equal(r.status, 401, label);
    assert.equal(r.nexted, false, label);
  }
});

test('requirePage: signed-out visitors are sent to /login, signed-in ones are not cached', async () => {
  const { auth } = await setup();
  const out = await call(auth.requirePage, {});
  assert.equal(out.status, 302);
  assert.equal(out.redirectedTo, '/login');
  const inn = await call(auth.requirePage, { headers: cookieFor(tokenFor()) });
  assert.equal(inn.nexted, true);
  assert.equal(inn.headers['Cache-Control'], 'no-store');
});

test('logout: clears the session cookie', async () => {
  const { auth } = await setup();
  const r = await call(auth.logout, { secure: true });
  assert.equal(r.status, 200);
  assert.match(r.headers['Set-Cookie'], /^ffs_session=;/);
  assert.match(r.headers['Set-Cookie'], /Max-Age=0/);
});

test('me: returns who is signed in', async () => {
  const { auth } = await setup();
  const r = await call(auth.me, { user: { username: 'alice', full_name: null } });
  assert.deepEqual(r.body, { username: 'alice', fullName: null });
});

// ---------------- cross-site protection ----------------

test('originCheck: blocks changes sent from another website, allows same-site and reads', async () => {
  const { auth } = await setup();
  const same = await call(auth.originCheck, { method: 'POST', headers: { origin: 'https://app.example.com', host: 'app.example.com' } });
  assert.equal(same.nexted, true);
  const other = await call(auth.originCheck, { method: 'POST', headers: { origin: 'https://evil.example', host: 'app.example.com' } });
  assert.equal(other.status, 403);
  const read = await call(auth.originCheck, { method: 'GET', headers: { origin: 'https://evil.example', host: 'app.example.com' } });
  assert.equal(read.nexted, true);
  const noOrigin = await call(auth.originCheck, { method: 'POST', headers: { host: 'app.example.com' } });
  assert.equal(noOrigin.nexted, true);
});

// ---------------- Google sign-in ----------------

function fakeSupa({ configured = true, user = null, error = null } = {}) {
  return {
    isConfigured: () => configured,
    projectUrl: () => 'https://demo.supabase.co',
    publishableKey: () => 'sb_publishable_test',
    async getUser() {
      if (error) throw error;
      return user;
    }
  };
}

const GOOGLE_USER = {
  id: 'google-uid-1',
  email: 'Maria@Example.com',
  email_confirmed_at: '2026-01-01T00:00:00Z',
  app_metadata: { provider: 'google' },
  user_metadata: { full_name: 'Maria Santos' },
  identities: [{ provider: 'google', id: 'google-uid-1' }]
};

test('authConfig: publishes the URL and publishable key only when configured', async () => {
  const configured = createAuth({ db: await makeDb(), env: { SESSION_SECRET: SECRET }, now: () => NOW, supabaseAuth: fakeSupa() });
  assert.deepEqual((await call(configured.authConfig, {})).body, {
    configured: true, url: 'https://demo.supabase.co', publishableKey: 'sb_publishable_test'
  });
  const missing = createAuth({ db: await makeDb(), env: { SESSION_SECRET: SECRET }, now: () => NOW, supabaseAuth: fakeSupa({ configured: false }) });
  assert.deepEqual((await call(missing.authConfig, {})).body, { configured: false, url: null, publishableKey: null });
});

test('google: a verified Supabase token signs in and creates the app session', async () => {
  const calls = [];
  const db = {
    async rpc(name, args) {
      calls.push([name, args]);
      if (name === 'ffs_oauth_user') {
        return { id: 12, username: 'maria', full_name: 'Maria Santos', is_active: true, password_changed: nowSeconds };
      }
      throw new Error(`unexpected rpc ${name}`);
    }
  };
  const auth = createAuth({ db, env: { SESSION_SECRET: SECRET }, now: () => NOW, supabaseAuth: fakeSupa({ user: GOOGLE_USER }) });
  const r = await call(auth.google, { body: { accessToken: 't'.repeat(40) }, secure: true });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, { username: 'maria', fullName: 'Maria Santos' });
  const token = /ffs_session=([^;]+)/.exec(r.headers['Set-Cookie'])[1];
  assert.equal(verifyToken(token, SECRET, nowSeconds).uid, 12);
  assert.deepEqual(calls[0], ['ffs_oauth_user', {
    p_email: 'maria@example.com', p_full_name: 'Maria Santos', p_provider: 'google', p_subject: 'google-uid-1'
  }]);
});

test('google: a token Supabase cannot verify is refused and no cookie is set', async () => {
  const auth = createAuth({ db: await makeDb(), env: { SESSION_SECRET: SECRET }, now: () => NOW, supabaseAuth: fakeSupa({ user: null }) });
  const r = await call(auth.google, { body: { accessToken: 't'.repeat(40) } });
  assert.equal(r.status, 401);
  assert.equal(r.headers['Set-Cookie'], undefined);
});

test('google: non-Google identities and disabled app accounts are refused', async () => {
  const github = createAuth({
    db: await makeDb(), env: { SESSION_SECRET: SECRET }, now: () => NOW,
    supabaseAuth: fakeSupa({ user: { ...GOOGLE_USER, app_metadata: { provider: 'github' }, identities: [{ provider: 'github' }] } })
  });
  assert.equal((await call(github.google, { body: { accessToken: 't'.repeat(40) } })).status, 403);

  const disabled = createAuth({
    db: { async rpc() { return { id: 12, username: 'maria', is_active: false, password_changed: nowSeconds }; } },
    env: { SESSION_SECRET: SECRET }, now: () => NOW, supabaseAuth: fakeSupa({ user: GOOGLE_USER })
  });
  const r = await call(disabled.google, { body: { accessToken: 't'.repeat(40) } });
  assert.equal(r.status, 403);
  assert.equal(r.headers['Set-Cookie'], undefined);
});
