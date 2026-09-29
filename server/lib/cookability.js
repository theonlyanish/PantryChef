import { normalizeCanonical } from '../db/migrate_v2.js';
import { daysUntil } from './pantry.js';
import { normalizeUcum, toBase } from './ucum.js';
import { computeNutritionForRecipe } from './nutrition.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function extractNameFromRaw(rawText) {
  const text = String(rawText || '')
    .toLowerCase()
    .replace(/^[\d/.\s]+/, '')
    .replace(/\b(cup|cups|tsp|tbsp|ml|l|g|kg|oz|lb|pound|pounds)\b/g, '')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return normalizeCanonical(text.split(' ').slice(-3).join(' '));
}

export function loadInventoryMap(db) {
  const rows = db.prepare(`
    SELECT
      ib.id,
      ib.food_item_id,
      ib.quantity,
      ib.unit_ucum,
      ib.expiry_date,
      fi.name,
      fi.canonical_name
    FROM inventory_batch ib
    JOIN food_item fi ON fi.id = ib.food_item_id
    WHERE ib.archived = 0
  `).all();

  const map = new Map();
  for (const row of rows) {
    const key = row.canonical_name;
    if (!map.has(key)) {
      map.set(key, {
        food_item_id: row.food_item_id,
        name: row.name,
        quantities: { g: 0, ml: 0, '{count}': 0 },
        soon_expiry: false
      });
    }

    const item = map.get(key);
    const base = toBase(row.quantity, row.unit_ucum);
    if (base) {
      item.quantities[base.unit] = (item.quantities[base.unit] || 0) + base.quantity;
    }

    const days = daysUntil(row.expiry_date);
    if (days != null && days <= 7) item.soon_expiry = true;
  }

  return map;
}

export function computeCookabilityForRecipe(db, recipeId) {
  const recipe = db.prepare(`
    SELECT id, title, total_time_seconds, prep_time_seconds, cook_time_seconds, difficulty, servings, is_favorite, ai_generated
    FROM recipe WHERE id = ?
  `).get(recipeId);
  if (!recipe) {
    return null;
  }
  const totalSeconds = recipe.total_time_seconds
    || ((recipe.prep_time_seconds || 0) + (recipe.cook_time_seconds || 0))
    || null;
  const recipeMeta = {
    estimated_minutes: totalSeconds ? Math.round(totalSeconds / 60) : null,
    total_time_seconds: totalSeconds,
    difficulty: recipe.difficulty || null,
    servings: recipe.servings ?? null,
    is_favorite: !!recipe.is_favorite,
    ai_generated: !!recipe.ai_generated
  };

  const ingredients = db.prepare(`
    SELECT
      ri.id,
      ri.raw_text,
      ri.food_item_id,
      ri.quantity,
      ri.unit_ucum,
      ri.optional,
      fi.name AS ingredient_name,
      fi.canonical_name AS ingredient_canonical
    FROM recipe_ingredient ri
    LEFT JOIN food_item fi ON fi.id = ri.food_item_id
    WHERE ri.recipe_id = ?
    ORDER BY ri.position
  `).all(recipeId);

  const inventory = loadInventoryMap(db);
  const required = ingredients.filter((row) => !row.optional);
  const requiredCount = required.length;
  if (requiredCount === 0) {
    return {
      recipe_id: recipeId,
      recipe_title: recipe.title,
      ...recipeMeta,
      coverage_percent: 100,
      missing_ingredients: [],
      substitution_suggestions: [],
      expiry_boost: 0,
      expiring_soon_boost: 0,
      rating_boost: 0,
      final_score: 100
    };
  }

  let covered = 0;
  let expiringUsed = 0;
  const missing = [];

  for (const ing of required) {
    const canonical = ing.ingredient_canonical || extractNameFromRaw(ing.raw_text);
    const inv = canonical ? inventory.get(canonical) : null;
    const displayName = ing.ingredient_name || canonical || ing.raw_text;

    if (!inv) {
      missing.push({
        ingredient: displayName,
        required_quantity: ing.quantity,
        unit_ucum: normalizeUcum(ing.unit_ucum)
      });
      continue;
    }

    if (ing.quantity == null || ing.quantity === '') {
      covered += 1;
      if (inv.soon_expiry) expiringUsed += 1;
      continue;
    }

    const requiredBase = toBase(ing.quantity, ing.unit_ucum || '{count}');
    if (!requiredBase) {
      missing.push({
        ingredient: displayName,
        required_quantity: ing.quantity,
        unit_ucum: normalizeUcum(ing.unit_ucum)
      });
      continue;
    }

    const available = inv.quantities[requiredBase.unit] || 0;
    if (available < requiredBase.quantity) {
      // Unit-base fallback: quick-added items are stored as '{count}' while recipes
      // often require g/ml. If nothing is recorded in the required base but the item
      // exists in another base, treat presence as coverage instead of falsely
      // reporting a missing ingredient.
      const heldInOtherBase = available === 0 && Object.entries(inv.quantities)
        .some(([unit, qty]) => unit !== requiredBase.unit && qty > 0);
      if (!heldInOtherBase) {
        missing.push({
          ingredient: displayName,
          required_quantity: ing.quantity,
          unit_ucum: normalizeUcum(ing.unit_ucum),
          available_quantity: available
        });
        continue;
      }
    }

    covered += 1;
    if (inv.soon_expiry) expiringUsed += 1;
  }

  const coverage = Math.round((covered / requiredCount) * 100);
  const expiryBoost = Math.min(15, expiringUsed * 5);
  const ratingRow = db.prepare(`
    SELECT AVG(rating) AS avg_rating
    FROM cook_log
    WHERE recipe_id = ? AND rating IS NOT NULL
  `).get(recipeId);
  const avgRating = Number(ratingRow?.avg_rating || 0);
  const ratingBoost = avgRating ? clamp((avgRating - 3) * 3, -3, 6) : 0;

  const substitutionSuggestions = missing.flatMap((m) => {
    const key = normalizeCanonical(m.ingredient);
    if (!key) return [];

    const match = db.prepare('SELECT id FROM food_item WHERE canonical_name = ?').get(key);
    if (!match?.id) return [];

    const rows = db.prepare(`
      SELECT
        sf.name AS from_name,
        st.name AS to_name,
        s.ratio_num,
        s.ratio_den
      FROM substitution s
      JOIN food_item sf ON sf.id = s.from_food_item_id
      JOIN food_item st ON st.id = s.to_food_item_id
      WHERE s.from_food_item_id = ?
      LIMIT 3
    `).all(match.id);

    return rows.map((row) => ({
      missing: row.from_name,
      substitute: row.to_name,
      ratio_num: row.ratio_num,
      ratio_den: row.ratio_den
    }));
  });

  const finalScore = Math.round(clamp(coverage + expiryBoost + ratingBoost, 0, 100));

  return {
    recipe_id: recipeId,
    recipe_title: recipe.title,
    ...recipeMeta,
    coverage_percent: coverage,
    missing_ingredients: missing,
    substitution_suggestions: substitutionSuggestions,
    expiry_boost: expiryBoost,
    expiring_soon_boost: expiryBoost,
    rating_boost: Number(ratingBoost.toFixed(2)),
    final_score: finalScore
  };
}

export const COOKABLE_SORTS = ['score', 'protein'];

/**
 * Rank recipes for "Cookable Now".
 * sort = 'score'   : cookability score (default), protein as tiebreak
 * sort = 'protein' : protein per serving desc, cookability score as tiebreak
 * Every result carries a compact `nutrition` summary so the UI can show
 * protein without a second request.
 */
export function listCookableRecipes(db, limit = 10, { sort = 'score' } = {}) {
  const rows = db.prepare('SELECT id FROM recipe ORDER BY updated_at DESC').all();
  const scored = rows
    .map((row) => {
      const result = computeCookabilityForRecipe(db, row.id);
      if (!result) return null;
      let nutrition = null;
      try {
        nutrition = computeNutritionForRecipe(db, row.id);
      } catch {
        nutrition = null;
      }
      result.nutrition = nutrition && nutrition.confidence !== 'none'
        ? {
          protein_g: nutrition.per_serving.protein_g,
          kcal: nutrition.per_serving.kcal,
          confidence: nutrition.confidence,
          counted_count: nutrition.counted_count,
          total_count: nutrition.total_count
        }
        : null;
      return result;
    })
    .filter(Boolean);

  const protein = (r) => r.nutrition?.protein_g ?? -1;
  if (sort === 'protein') {
    scored.sort((a, b) => (protein(b) - protein(a)) || (b.final_score - a.final_score));
  } else {
    scored.sort((a, b) => (b.final_score - a.final_score) || (protein(b) - protein(a)));
  }

  return scored.slice(0, limit);
}
