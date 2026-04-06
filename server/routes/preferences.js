/**
 * User Preference routes
 * "More like this" / "never suggest X" controls
 */
import { randomUUID } from 'crypto';
import { Router } from 'express';
import { db } from '../db/index.js';

const router = Router();

// GET /api/preferences
router.get('/', (req, res) => {
  try {
    const { type } = req.query;
    let rows;
    if (type) {
      rows = db.prepare('SELECT * FROM user_preference WHERE preference_type = ? ORDER BY created_at DESC').all(type);
    } else {
      rows = db.prepare('SELECT * FROM user_preference ORDER BY created_at DESC').all();
    }
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/preferences - add a preference
router.post('/', (req, res) => {
  try {
    const { preference_type, target_id, target_name, notes } = req.body;
    const valid = ['like_recipe', 'dislike_recipe', 'like_tag', 'dislike_tag', 'exclude_ingredient', 'prefer_ingredient'];
    if (!valid.includes(preference_type)) {
      return res.status(400).json({ error: `preference_type must be one of: ${valid.join(', ')}` });
    }

    const existing = db.prepare(
      'SELECT id FROM user_preference WHERE preference_type = ? AND (target_id = ? OR target_name = ?)'
    ).get(preference_type, target_id || null, target_name || null);

    if (existing) {
      return res.json({ id: existing.id, already_exists: true });
    }

    const id = randomUUID();
    db.prepare(`
      INSERT INTO user_preference (id, preference_type, target_id, target_name, notes, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `).run(id, preference_type, target_id || null, target_name || null, notes || null);

    res.status(201).json({ id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/preferences/:id
router.delete('/:id', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM user_preference WHERE id = ?').run(req.params.id);
    if (result.changes === 0) return res.status(404).json({ error: 'Preference not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/preferences/excluded-ingredients - quick list for AI generation
router.get('/excluded-ingredients', (req, res) => {
  try {
    const rows = db.prepare(
      "SELECT target_name FROM user_preference WHERE preference_type = 'exclude_ingredient'"
    ).all();
    res.json(rows.map(r => r.target_name).filter(Boolean));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
