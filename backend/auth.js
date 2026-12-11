const { verifyPassword, hashPassword, getDummyHash, passwordProblem, MAX_LENGTH } = require('./passwords');
const { logEvent } = require('./activityLog');
const {
  getSecret, sessionSeconds, signToken, verifyToken, readCookie, sessionCookie, clearedCookie, COOKIE_NAME
} = require('./session');

// Real sign-in: people are stored in the app_users table (see database/supabase_schema.sql),
// passwords are checked against salted hashes, and a signed HttpOnly cookie keeps them signed in.

const MAX_FAILED_ATTEMPTS = 5; // wrong passwords in a row before the account is locked...
const LOCK_MINUTES = 15;       // ...for this long
const BAD_LOGIN = 'Incorrect username or password.';
const USERNAME_PATTERN = /^[A-Za-z0-9._-]{3,50}$/;
// The database clock can be a few seconds ahead of the app server. Allow that much slack when
// comparing a token's issued-at time with password_changed_at, so a brand-new account is not
// immediately signed out right after registering.
const CLOCK_SKEW_SECONDS = 30;

function createAuth({ db, env = process.env, now = () => Date.now(), supabaseAuth } = {}) {
  // Loaded lazily so tests (and tools that never touch the database) do not need Supabase.
  const rpc = db ? db.rpc : (...args) => require('./config/database').rpc(...args);
  const supa = supabaseAuth || require('./supabaseAuth');
  const nowSeconds = () => Math.floor(now() / 1000);
  const isSecure = (req) => Boolean(req.secure || env.VERCEL);
  // Only write audit entries when talking to the real database (unit tests inject a fake one).
  const persistentLog = !db;
  const failure = (res, error) => {
    console.error(error);
    // Do not show database error text to people on the public site.
    const message = env.VERCEL ? 'Something went wrong. Please try again.' : error.message;
    return res.status(500).json({ message });
  };

  // Works out who is signed in from the cookie AND the users table. Returns the user, or null.
  async function currentUser(req) {
    const secret = getSecret(env);
    const token = readCookie(req.headers.cookie, COOKIE_NAME);
    const session = secret && token ? verifyToken(token, secret, nowSeconds()) : null;
    if (!session) return null;
    const user = await rpc('ffs_get_user_by_id', { p_id: session.uid });
    if (!user || !user.is_active) return null;
    if (session.iat + CLOCK_SKEW_SECONDS < Number(user.password_changed || 0)) return null; // password changed since sign-in
    return user;
  }

  // For /api routes: 401 JSON when not signed in. Sets req.actor for the document history.
  async function requireSession(req, res, next) {
    try {
      const user = await currentUser(req);
      if (!user) return res.status(401).json({ message: 'Please sign in.' });
      req.user = user;
      req.actor = user.username;
      return next();
    } catch (error) {
      return failure(res, error);
    }
  }

  // For web pages: send people who are not signed in to the login page.
  async function requirePage(req, res, next) {
    try {
      const user = await currentUser(req);
      if (!user) return res.redirect(302, '/login');
      req.user = user;
      req.actor = user.username;
      res.set('Cache-Control', 'no-store'); // so "Back" after signing out does not show a saved copy
      return next();
    } catch (error) {
      return failure(res, error);
    }
  }

  async function login(req, res) {
    res.set('Cache-Control', 'no-store');
    const secret = getSecret(env);
    if (!secret) {
      return res.status(503).json({ message: 'Sign-in is not set up yet: the SESSION_SECRET setting is missing (see README).' });
    }
    const body = req.body || {};
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password || username.length > 100 || password.length > MAX_LENGTH) {
      if (persistentLog && username) logEvent({ action: 'SIGN IN FAILED', details: 'Missing username or password.', actor: username });
      return res.status(401).json({ message: BAD_LOGIN });
    }

    try {
      const user = await rpc('ffs_get_user', { p_username: username });

      if (user && user.locked_until && Date.parse(user.locked_until) > now()) {
        const minutes = Math.max(1, Math.ceil((Date.parse(user.locked_until) - now()) / 60000));
        if (persistentLog) logEvent({ action: 'SIGN IN FAILED', details: 'Account is locked.', actor: user.username });
        return res.status(429).json({ message: `Too many wrong passwords. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.` });
      }

      // Always check a hash (a fake one if there is no such user) so timing reveals nothing.
      const passwordOk = await verifyPassword(password, user ? user.password_hash : await getDummyHash());
      const allowed = Boolean(user && user.is_active && passwordOk);

      if (user && user.is_active) {
        await rpc('ffs_record_login', {
          p_id: user.id, p_success: allowed, p_max_attempts: MAX_FAILED_ATTEMPTS, p_lock_minutes: LOCK_MINUTES
        });
      }
      if (!allowed) {
        if (persistentLog) {
          logEvent({
            action: 'SIGN IN FAILED',
            details: user ? (user.is_active ? 'Wrong password.' : 'Account is disabled.') : 'Unknown username.',
            actor: user ? user.username : username
          });
        }
        return res.status(401).json({ message: BAD_LOGIN });
      }

      const issuedAt = nowSeconds();
      const lifetime = sessionSeconds(env);
      const token = signToken({ uid: user.id, u: user.username, iat: issuedAt, exp: issuedAt + lifetime }, secret);
      res.set('Set-Cookie', sessionCookie(token, lifetime, isSecure(req)));
      if (persistentLog) logEvent({ action: 'SIGN IN', details: 'Signed in.', actor: user.username });
      return res.json({ username: user.username, fullName: user.full_name || null });
    } catch (error) {
      return failure(res, error);
    }
  }

  // Public self-registration: creates an account, then signs the new person straight in.
  // (Set ALLOW_REGISTRATION=false in the environment to close sign-ups and use the CLI instead.)
  async function register(req, res) {
    res.set('Cache-Control', 'no-store');
    if (String(env.ALLOW_REGISTRATION || 'true').toLowerCase() === 'false') {
      return res.status(403).json({ message: 'Self-registration is turned off. Ask an administrator for an account.' });
    }
    const secret = getSecret(env);
    if (!secret) {
      return res.status(503).json({ message: 'Sign-in is not set up yet: the SESSION_SECRET setting is missing (see README).' });
    }
    const body = req.body || {};
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    if (!USERNAME_PATTERN.test(username)) {
      return res.status(400).json({ message: 'Username must be 3-50 characters: letters, numbers, dot, dash or underscore.' });
    }
    const problem = passwordProblem(password);
    if (problem) return res.status(400).json({ message: problem });
    if (fullName.length > 100) return res.status(400).json({ message: 'Full name must be 100 characters or fewer.' });

    try {
      const hash = await hashPassword(password);
      const created = await rpc('ffs_create_user', { p_username: username, p_full_name: fullName, p_hash: hash });
      if (created && created.result === 'exists') {
        return res.status(409).json({ message: 'That username is already taken.' });
      }
      const user = await rpc('ffs_get_user', { p_username: username });
      if (user && user.is_active) {
        const issuedAt = nowSeconds();
        const lifetime = sessionSeconds(env);
        const token = signToken({ uid: user.id, u: user.username, iat: issuedAt, exp: issuedAt + lifetime }, secret);
        res.set('Set-Cookie', sessionCookie(token, lifetime, isSecure(req)));
      }
      if (persistentLog) logEvent({ action: 'REGISTER', details: 'Created an account.', actor: username });
      return res.status(201).json({
        username: (user && user.username) || username,
        fullName: (user && user.full_name) || fullName || null
      });
    } catch (error) {
      return failure(res, error);
    }
  }

  // Public settings the sign-in page needs to talk to Supabase Auth. The publishable (anon) key
  // is designed to be public; the secret key never leaves the server.
  function authConfig(req, res) {
    res.set('Cache-Control', 'no-store');
    const configured = supa.isConfigured(env);
    return res.json({
      configured,
      url: configured ? supa.projectUrl(env) : null,
      publishableKey: configured ? supa.publishableKey(env) : null
    });
  }

  // Called after the browser returns from Google with a Supabase access token. We verify the
  // token with Supabase, find (or create) the matching account, then issue the app's own cookie.
  async function google(req, res) {
    res.set('Cache-Control', 'no-store');
    const secret = getSecret(env);
    if (!secret) {
      return res.status(503).json({ message: 'Sign-in is not set up yet: the SESSION_SECRET setting is missing (see README).' });
    }
    if (!supa.isConfigured(env)) {
      return res.status(503).json({ message: 'Google sign-in is not set up yet: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are missing (see README).' });
    }
    const body = req.body || {};
    const accessToken = typeof body.accessToken === 'string' ? body.accessToken : '';
    if (!accessToken) return res.status(400).json({ message: 'Missing Google sign-in token. Please try again.' });

    try {
      const authUser = await supa.getUser(accessToken, env);
      if (!authUser) return res.status(401).json({ message: 'Google sign-in could not be verified. Please try again.' });

      const identities = Array.isArray(authUser.identities) ? authUser.identities : [];
      const provider = (authUser.app_metadata && authUser.app_metadata.provider)
        || (identities[0] && identities[0].provider) || '';
      if (provider && provider !== 'google') {
        return res.status(403).json({ message: 'Only Google sign-in is accepted here.' });
      }
      const email = String(authUser.email || '').trim().toLowerCase();
      if (!email || !email.includes('@')) {
        return res.status(400).json({ message: 'Google did not share an email address for this account.' });
      }
      if (!authUser.email_confirmed_at && !authUser.confirmed_at) {
        return res.status(403).json({ message: 'That Google account has no verified email address.' });
      }
      const meta = authUser.user_metadata || {};
      const fullName = String(meta.full_name || meta.name || '').trim();
      const rawSubject = String(authUser.id || (identities[0] && identities[0].id) || '').trim();
      const subject = rawSubject || null;

      const user = await rpc('ffs_oauth_user', {
        p_email: email, p_full_name: fullName, p_provider: 'google', p_subject: subject
      });
      if (!user) return res.status(400).json({ message: 'Could not sign in with that Google account.' });
      if (!user.is_active) return res.status(403).json({ message: 'This account has been disabled. Ask an administrator.' });

      const issuedAt = nowSeconds();
      const lifetime = sessionSeconds(env);
      const token = signToken({ uid: user.id, u: user.username, iat: issuedAt, exp: issuedAt + lifetime }, secret);
      res.set('Set-Cookie', sessionCookie(token, lifetime, isSecure(req)));
      if (persistentLog) logEvent({ action: 'SIGN IN', details: 'Signed in with Google.', actor: user.username });
      return res.json({ username: user.username, fullName: user.full_name || null });
    } catch (error) {
      return failure(res, error);
    }
  }

  async function logout(req, res) {
    res.set('Cache-Control', 'no-store');
    res.set('Set-Cookie', clearedCookie(isSecure(req)));
    if (persistentLog) {
      try {
        const user = await currentUser(req);
        if (user) logEvent({ action: 'SIGN OUT', details: 'Signed out.', actor: user.username });
      } catch { /* logging is best-effort */ }
    }
    return res.json({ message: 'Signed out.' });
  }

  function me(req, res) {
    res.set('Cache-Control', 'no-store');
    return res.json({ username: req.user.username, fullName: req.user.full_name || null });
  }

  // Blocks other websites from making a signed-in browser send changes to this one.
  function originCheck(req, res, next) {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
    const origin = req.headers.origin;
    if (origin) {
      let host = null;
      try { host = new URL(origin).host; } catch { /* treated as a mismatch below */ }
      if (host !== req.headers.host) return res.status(403).json({ message: 'Request blocked.' });
    }
    return next();
  }

  return { login, register, google, authConfig, logout, me, requireSession, requirePage, originCheck };
}

module.exports = { createAuth, MAX_FAILED_ATTEMPTS, LOCK_MINUTES };
