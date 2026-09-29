/**
 * Nutrition routes: read and override per-100 g nutrition for a food item.
 *
 * GET    /api/nutrition/food-items/:id   -> resolved record + override + reference match
 * PUT    /api/nutrition/food-items/:id   -> upsert user override (source 'user' | 'label_scan')
 * DELETE /api/nutrition/food-items/:id   -> remove override, fall back to reference data
 * GET    /api/nutrition/search?q=        -> look up reference rows by name/alias (for picking a match)
 */
import { Router } from 'express';
import { db } from '../db/index.js';
import { createNutritionResolver, MACRO_KEYS } from '../lib/nutrition.js';
import { computeMacroHistory } from '../lib/nutrition_history.js';
import { normalizeNutritionKey } from '../db/seed_nutrition.js';

const router = Router();

const NUMERIC_FIELDS = [...MACRO_KEYS, 'grams_per_count', 'grams_per_ml'];
const OVERRIDE_SOURCES = ['user', 'label_scan'];

function loadFoodItem(id) {
  return db.prepare('SELECT id, name, canonical_name, default_unit_ucum FROM food_item WHERE id = ?').get(id);
}

function loadOverride(id) {
  return db.prepare(`
    SELECT fin.*, nr.name AS ref_name
    FROM food_item_nutrition fin
    LEFT JOIN nutrition_ref nr ON nr.id = fin.nutrition_ref_id
    WHERE fin.food_item_id = ?
  `).get(id) || null;
}

function buildResponse(foodItem) {
  const resolve = createNutritionResolver(db);
  const resolved = resolve({ food_item_id: foodItem.id, food_item_name: foodItem.name });
  const override = loadOverride(foodItem.id);
  return {
    food_item: foodItem,
    resolved: resolved
      ? {
        kcal: resolved.kcal,
        protein_g: resolved.protein_g,
        carbs_g: resolved.carbs_g,
        fat_g: resolved.fat_g,
        fibre_g: resolved.fibre_g,
        grams_per_count: resolved.grams_per_count,
        grams_per_ml: resolved.grams_per_ml,
        source: resolved.source,
        confidence: resolved.confidence,
        matched: resolved.matched
      }
      : null,
    override: override
      ? {
        kcal: override.kcal,
        protein_g: override.protein_g,
        carbs_g: override.carbs_g,
        fat_g: override.fat_g,
        fibre_g: override.fibre_g,
        grams_per_count: override.grams_per_count,
        grams_per_ml: override.grams_per_ml,
        source: override.source,
        confidence: override.confidence,
        nutrition_ref_id: override.nutrition_ref_id,
        ref_name: override.ref_name,
        updated_at: override.updated_at
      }
      : null
  };
}

/** Validate and coerce numeric fields; returns { values, errors }. */
function parseBody(body) {
  const values = {};
  const errors = [];
  for (const key of NUMERIC_FIELDS) {
    const raw = body[key];
    if (raw === undefined || raw === null || raw === '') {
      values[key] = null;
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) {
      errors.push(`${key} must be a number >= 0`);
      continue;
    }
    values[key] = n;
  }
  if (MACRO_KEYS.every((k) => values[k] === null)) {
    errors.push('At least one of kcal, protein_g, carbs_g, fat_g or fibre_g is required');
  }
  const source = OVERRIDE_SOURCES.includes(body.source) ? body.source : 'user';
  return { values, errors, source };
}

// GET /api/nutrition/food-items/:id
router.get('/food-items/:id', (req, res) => {
  try {
    const foodItem = loadFoodItem(req.params.id);
    if (!foodItem) return res.status(404).json({ error: 'Food item not found' });
    res.json(buildResponse(foodItem));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/nutrition/food-items/:id
router.put('/food-items/:id', (req, res) => {
  try {
    const foodItem = loadFoodItem(req.params.id);
    if (!foodItem) return res.status(404).json({ error: 'Food item not found' });

    const { values, errors, source } = parseBody(req.body || {});
    if (errors.length) return res.status(400).json({ error: errors.join('; ') });

    // Keep a link to the reference row that would otherwise apply, so the
    // resolver can fall back per-field for anything left blank.
    let refId = null;
    const canonical = normalizeNutritionKey(foodItem.canonical_name || foodItem.name);
    const ref = db.prepare('SELECT nutrition_ref_id FROM nutrition_alias WHERE alias = ?').get(canonical);
    if (ref) refId = ref.nutrition_ref_id;
    if (req.body?.nutrition_ref_id) {
      const explicit = db.prepare('SELECT id FROM nutrition_ref WHERE id = ?').get(req.body.nutrition_ref_id);
      if (explicit) refId = explicit.id;
    }

    db.prepare(`
      INSERT INTO food_item_nutrition
        (food_item_id, nutrition_ref_id, kcal, protein_g, carbs_g, fat_g, fibre_g, grams_per_count, grams_per_ml, source, confidence, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1.0, datetime('now'), datetime('now'))
      ON CONFLICT(food_item_id) DO UPDATE SET
        nutrition_ref_id = excluded.nutrition_ref_id,
        kcal = excluded.kcal, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g,
        fat_g = excluded.fat_g, fibre_g = excluded.fibre_g,
        grams_per_count = excluded.grams_per_count, grams_per_ml = excluded.grams_per_ml,
        source = excluded.source, confidence = 1.0, updated_at = datetime('now')
    `).run(
      foodItem.id, refId,
      values.kcal, values.protein_g, values.carbs_g, values.fat_g, values.fibre_g,
      values.grams_per_count, values.grams_per_ml, source
    );

    res.json(buildResponse(foodItem));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/nutrition/food-items/:id
router.delete('/food-items/:id', (req, res) => {
  try {
    const foodItem = loadFoodItem(req.params.id);
    if (!foodItem) return res.status(404).json({ error: 'Food item not found' });
    const result = db.prepare('DELETE FROM food_item_nutrition WHERE food_item_id = ?').run(foodItem.id);
    res.json({ removed: result.changes > 0, ...buildResponse(foodItem) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/nutrition/history?weeks=8 - macros from the cook log, by week
router.get('/history', (req, res) => {
  try {
    res.json(computeMacroHistory(db, req.query.weeks));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/nutrition/search?q=chick
router.get('/search', (req, res) => {
  try {
    const q = normalizeNutritionKey(req.query.q);
    if (!q) return res.json({ results: [] });
    const rows = db.prepare(`
      SELECT DISTINCT nr.id, nr.name, nr.kcal, nr.protein_g, nr.carbs_g, nr.fat_g, nr.fibre_g, nr.grams_per_count, nr.grams_per_ml
      FROM nutrition_alias na
      JOIN nutrition_ref nr ON nr.id = na.nutrition_ref_id
      WHERE na.alias LIKE ?
      ORDER BY (na.alias = ?) DESC, length(na.alias) ASC
      LIMIT 12
    `).all(`%${q}%`, q);
    res.json({ results: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
