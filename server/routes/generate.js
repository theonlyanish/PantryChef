/**
 * AI + deterministic generation routes
 */
import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { db } from '../db/index.js';
import { listCookableRecipes } from '../lib/cookability.js';

const router = Router();
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY || ''
});

function getPantrySnapshot() {
  const rows = db.prepare(`
    SELECT
      fi.name,
      fi.tier,
      ib.location,
      ib.quantity,
      ib.unit_ucum,
      ib.expiry_date
    FROM inventory_batch ib
    JOIN food_item fi ON fi.id = ib.food_item_id
    WHERE ib.archived = 0
      AND ib.quantity > 0
    ORDER BY fi.name
  `).all();

  return rows.map((row) => ({
    name: row.name,
    tier: row.tier,
    location: row.location,
    quantity: row.quantity,
    unit_ucum: row.unit_ucum,
    expiry_date: row.expiry_date
  }));
}

function cleanModelJson(text) {
  return String(text || '')
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
}

async function generateDraftRecipes(payload) {
  if (!anthropic.apiKey) {
    const err = new Error('Claude API key not configured. Set ANTHROPIC_API_KEY in .env');
    err.statusCode = 503;
    throw err;
  }

  const pantryItems = getPantrySnapshot();
  const {
    mode = 'use_what_i_have',
    hero_ingredient = null,
    filters = {},
    servings = 2,
    excludes = []
  } = payload;

  const systemPrompt = `You are PantryChef's recipe drafting assistant.
Return JSON only: an array of 1-3 recipe drafts.
Each recipe must include:
- title (string)
- notes (short description)
- total_time_seconds (integer)
- difficulty ("easy" | "medium" | "hard")
- servings (number)
- ingredients (array of { raw_text, food_item_name, quantity, unit_ucum, optional })
- steps (array of { text, timer_seconds })
Prefer pantry ingredients and mark realistic quantities.
Do not include markdown.`;

  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-20250514',
    max_tokens: 4096,
    system: systemPrompt,
    messages: [
      {
        role: 'user',
        content: JSON.stringify({
          pantry: pantryItems,
          mode,
          hero_ingredient,
          filters,
          servings,
          excludes
        })
      }
    ]
  });

  const raw = message.content?.[0]?.text || '[]';
  const cleaned = cleanModelJson(raw);
  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (parseErr) {
    const err = new Error('Claude returned invalid JSON. Please try again.');
    err.statusCode = 422;
    throw err;
  }
  return Array.isArray(parsed) ? parsed : [];
}

// GET /api/generate/cookable-now?limit=10
router.get('/cookable-now', (req, res) => {
  try {
    const limit = Math.max(1, Math.min(30, Number(req.query.limit) || 10));
    const scored = listCookableRecipes(db, limit);
    res.json({ recipes: scored });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/generate/draft
router.post('/draft', async (req, res) => {
  try {
    const recipes = await generateDraftRecipes(req.body || {});
    res.json({ recipes });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      error: err.message || 'Recipe draft generation failed'
    });
  }
});

// POST /api/generate/recipes (backward-compatible alias)
router.post('/recipes', async (req, res) => {
  try {
    const recipes = await generateDraftRecipes(req.body || {});
    res.json({ recipes });
  } catch (err) {
    res.status(err.statusCode || 500).json({
      error: err.message || 'Recipe generation failed'
    });
  }
});

export default router;
