/**
 * Cook-decrement route
 * POST /api/recipes/:id/cooked — log a cook and decrement pantry stock FIFO.
 * Logic lives in lib/cook.js so the weekly plan can share it.
 */
import { Router } from 'express';
import { db } from '../db/index.js';
import { logCookAndDecrement } from '../lib/cook.js';

const router = Router();

// POST /api/recipes/:id/cooked
router.post('/:id/cooked', (req, res) => {
  try {
    const { servings_multiplier = 1, rating = null, notes = null } = req.body || {};
    const result = logCookAndDecrement(db, req.params.id, { multiplier: servings_multiplier, rating, notes });
    res.json(result);
  } catch (err) {
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    console.error('[Cook] cooked error', err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
