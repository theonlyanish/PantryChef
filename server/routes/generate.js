/**
 * AI + deterministic generation routes
 */
import { Router } from 'express';
import { db } from '../db/index.js';
import { listCookableRecipes, COOKABLE_SORTS } from '../lib/cookability.js';
import { completeJson, describeProviders, PARSE_FAILED } from '../lib/ai_provider.js';

const router = Router();

/** JSON schema handed to Ollama so decoding is constrained to this shape. */
const RECIPE_DRAFTS_SCHEMA = {
  type: 'object',
  properties: {
    recipes: {
      type: 'array',
      minItems: 3,
      maxItems: 3,
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          notes: { type: 'string' },
          total_time_seconds: { type: 'integer' },
          difficulty: { type: 'string', enum: ['easy', 'medium', 'hard'] },
          servings: { type: 'number' },
          ingredients: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                raw_text: { type: 'string' },
                food_item_name: { type: 'string' },
                quantity: { type: 'number' },
                unit_ucum: { type: 'string' },
                optional: { type: 'boolean' }
              },
              required: ['raw_text', 'food_item_name', 'quantity', 'unit_ucum', 'optional']
            }
          },
          steps: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                text: { type: 'string' },
                timer_seconds: { type: 'integer' }
              },
              required: ['text', 'timer_seconds']
            }
          }
        },
        required: ['title', 'notes', 'total_time_seconds', 'difficulty', 'servings', 'ingredients', 'steps']
      }
    }
  },
  required: ['recipes']
};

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

function getUserPreferences() {
  try {
    const rows = db.prepare('SELECT * FROM user_preference ORDER BY created_at DESC').all();
    const liked = rows.filter(r => r.preference_type === 'like_recipe').map(r => r.target_name).filter(Boolean);
    const disliked = rows.filter(r => r.preference_type === 'dislike_recipe').map(r => r.target_name).filter(Boolean);
    const excluded = rows.filter(r => r.preference_type === 'exclude_ingredient').map(r => r.target_name).filter(Boolean);
    const preferred = rows.filter(r => r.preference_type === 'prefer_ingredient').map(r => r.target_name).filter(Boolean);
    return { liked, disliked, excluded, preferred };
  } catch {
    return { liked: [], disliked: [], excluded: [], preferred: [] };
  }
}

async function generateDraftRecipes(payload) {
  const pantryItems = getPantrySnapshot();
  const prefs = getUserPreferences();
  const {
    mode = 'use_what_i_have',
    hero_ingredient = null,
    filters = {},
    servings = 2,
    excludes = []
  } = payload;

  const allExcludes = [...new Set([...excludes, ...prefs.excluded])];

  let prefsContext = '';
  if (prefs.liked.length > 0) prefsContext += `\nUser enjoys recipes like: ${prefs.liked.slice(0, 5).join(', ')}. Suggest similar styles.`;
  if (prefs.disliked.length > 0) prefsContext += `\nUser dislikes: ${prefs.disliked.slice(0, 5).join(', ')}. Avoid similar recipes.`;
  if (prefs.preferred.length > 0) prefsContext += `\nUser prefers ingredients: ${prefs.preferred.join(', ')}.`;

  const systemPrompt = `You are PantryChef's recipe drafting assistant.
Return JSON only, shaped as {"recipes": [...]} with exactly 3 distinct recipe drafts (different styles or cuisines).
Each recipe must include:
- title (string)
- notes (short description)
- total_time_seconds (integer)
- difficulty ("easy" | "medium" | "hard")
- servings (number)
- ingredients (array of { raw_text, food_item_name, quantity, unit_ucum, optional })
- steps (array of { text, timer_seconds })
Prefer pantry ingredients and mark realistic quantities.
For unit_ucum use only: g, kg, ml, l, tsp, tbsp, cup, or {count} for whole items.
Keep step text concise. Never return an empty recipes array.
Do not include markdown.${prefsContext}`;

  const userPayload = {
    pantry: pantryItems,
    mode,
    hero_ingredient,
    filters,
    servings,
    excludes: allExcludes
  };

  const { json } = await completeJson({
    system: systemPrompt,
    user: JSON.stringify(userPayload),
    schema: RECIPE_DRAFTS_SCHEMA,
    maxTokens: 4096
  });

  if (json === PARSE_FAILED) {
    const { text } = describeProviders();
    const err = new Error(`${text.provider} (${text.model}) returned invalid JSON. Please try again.`);
    err.statusCode = 422;
    throw err;
  }
  // Accept both {recipes:[...]} and a bare array for tolerance.
  const recipes = Array.isArray(json) ? json : (Array.isArray(json?.recipes) ? json.recipes : []);
  return recipes.filter((r) => r && typeof r.title === 'string');
}

// GET /api/generate/cookable-now?limit=10&sort=score|protein
router.get('/cookable-now', (req, res) => {
  try {
    const limit = Math.max(1, Math.min(30, Number(req.query.limit) || 10));
    const sort = COOKABLE_SORTS.includes(String(req.query.sort)) ? String(req.query.sort) : 'score';
    const scored = listCookableRecipes(db, limit, { sort });
    res.json({ recipes: scored, sort });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/generate/status - which AI backends are configured
router.get('/status', (req, res) => {
  res.json(describeProviders());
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
