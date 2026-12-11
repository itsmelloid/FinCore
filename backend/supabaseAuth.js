const { createClient } = require('@supabase/supabase-js');

// Google sign-in is handled by Supabase Auth (GoTrue). The browser gets an access token from
// Supabase after the Google redirect; the server checks that token with Supabase before creating
// an app session. Only the PUBLISHABLE (anon) key is needed here - it is safe to send to the
// browser. The secret / service_role key is never used for this.

function publishableKey(env = process.env) {
  return String(env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY || '').trim();
}

function projectUrl(env = process.env) {
  return String(env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
}

function isConfigured(env = process.env) {
  return Boolean(projectUrl(env) && publishableKey(env));
}

let client = null;
let clientId = '';

function getClient(env = process.env) {
  const url = projectUrl(env);
  const key = publishableKey(env);
  if (!url || !key) {
    throw new Error('Google sign-in is not set up yet: SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are missing (see README).');
  }
  const id = `${url}|${key}`;
  if (!client || clientId !== id) {
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    clientId = id;
  }
  return client;
}

// Returns the Supabase user for a valid access token, or null when the token is missing,
// expired, revoked or forged.
async function getUser(accessToken, env = process.env) {
  if (typeof accessToken !== 'string') return null;
  const token = accessToken.trim();
  if (token.length < 20 || token.length > 8192) return null;
  const { data, error } = await getClient(env).auth.getUser(token);
  if (error) return null;
  return data && data.user ? data.user : null;
}

module.exports = { getUser, isConfigured, publishableKey, projectUrl };
