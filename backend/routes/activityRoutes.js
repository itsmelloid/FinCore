const express = require('express');
const { listActivity } = require('../activityLog');

const router = express.Router();

// GET /api/activity?action=&from=&to=&limit=&offset=
// Returns { entries, total, hasMore } for the signed-in user's own activity only.
router.get('/', async (req, res) => {
  if (!req.actor) return res.status(401).json({ message: 'Not signed in.' });
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const offset = Math.max(Number(req.query.offset) || 0, 0);
    const result = await listActivity({
      limit,
      offset,
      actor: req.actor,
      action: String(req.query.action || '').slice(0, 40).toUpperCase(),
      fromDate: String(req.query.from || ''),
      toDate: String(req.query.to || '')
    });
    res.json(result);
  } catch (error) {
    console.error('Activity log failed:', error.message);
    const message = process.env.VERCEL ? 'Something went wrong. Please try again.' : error.message;
    res.status(500).json({ message });
  }
});

module.exports = router;
