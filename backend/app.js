const express = require('express');
const path = require('path');
const documentRoutes = require('./routes/documentRoutes');
const activityRoutes = require('./routes/activityRoutes');
const { rpc } = require('./config/database');
const { createAuth } = require('./auth');

const frontend = path.join(__dirname, '..', 'frontend');
const auth = createAuth();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1); // Vercel sits in front of the app; needed to know the connection is HTTPS
app.use(express.json({ limit: '2mb' }));
app.use(auth.originCheck);

// --- Sign in / out (open to everyone) ---
app.get('/login', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(frontend, 'login.html'));
});
app.get('/register', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(frontend, 'login.html'));
});
// Where Supabase sends people back after they pick a Google account.
app.get('/auth/callback', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(frontend, 'auth-callback.html'));
});
app.post('/api/login', auth.login);
app.post('/api/register', auth.register);
app.post('/api/logout', auth.logout);
app.get('/api/auth/config', auth.authConfig);
app.post('/api/auth/google', auth.google);

// --- The app itself: only for signed-in people ---
const sendApp = (req, res) => res.sendFile(path.join(frontend, 'index.html'));
app.get(['/', '/index.html'], auth.requirePage, sendApp);
app.use(express.static(frontend, { index: false })); // styles, scripts and images contain no data

app.use('/api', auth.requireSession);
app.get('/api/me', auth.me);
app.use('/api/documents', documentRoutes);
app.use('/api/activity', activityRoutes);

app.get('/api/health', async (req, res) => {
  try {
    await rpc('ffs_ping');
    res.json({ ok: true, database: 'connected' });
  } catch (error) {
    console.error('Health check failed:', error.message);
    res.status(500).json({ ok: false, message: 'Database connection failed', detail: error.message });
  }
});

app.use('/api', (req, res) => res.status(404).json({ message: 'Not found.' }));
app.get('*', auth.requirePage, sendApp);

module.exports = app;
