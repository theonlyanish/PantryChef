/**
 * Deterministic nutrition: resolve ingredients to per-100 g reference data
 * and compute recipe / per-serving macros. No AI involved.
 *
 * Resolution order for an ingredient:
 *   1. food_item_nutrition override for its food_item_id (user / label scan / ai_estimate)
 *   2. nutrition_alias exact match on the food item's canonical name
 *   3. nutrition_alias match after light singularisation ("eggs" -> "egg")
 *   4. same two steps against the ingredient's raw_text with quantity/unit words stripped
 */
import { normalizeUcum, toBase } from './ucum.js';
import { normalizeNutritionKey } from '../db/seed_nutrition.js';

export const MACRO_KEYS = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'];

const QTY_WORDS = /\b(\d+([./]\d+)?|½|¼|¾|a|an|one|two|three|four|five|six|half|quarter|cups?|tbsps?|tablespoons?|tsps?|teaspoons?|grams?|g|kg|kilograms?|ml|millilitres?|milliliters?|l|litres?|liters?|oz|ounces?|lbs?|pounds?|pinch(es)?|dash(es)?|handfuls?|bunch(es)?|cans?|tins?|jars?|packets?|packs?|slices?|cloves?|sprigs?|pieces?|of|large|small|medium|fresh|chopped|diced|sliced|minced|grated|crushed|finely|roughly|to taste|optional)\b/gi;

export function singularize(word) {
  const w = String(word || '');
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('oes') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('ches') || w.endsWith('shes') || w.endsWith('sses') || w.endsWith('xes')) return w.slice(0, -2);
  if (w.endsWith('s') && !w.endsWith('ss') && w.length > 3) return w.slice(0, -1);
  return w;
}

/** Candidate lookup keys for a name, most specific first. */
export function nameCandidates(name) {
  const key = normalizeNutritionKey(name);
  if (!key) return [];
  const out = [key];
  const words = key.split(' ');
  const lastSingular = [...words.slice(0, -1), singularize(words[words.length - 1])].join(' ');
  if (lastSingular !== key) out.push(lastSingular);
  const allSingular = words.map(singularize).join(' ');
  if (!out.includes(allSingular)) out.push(allSingular);
  return out;
}

/** Strip quantities, units and prep words from raw ingredient text. */
export function cleanRawIngredientText(rawText) {
  return normalizeNutritionKey(
    String(rawText || '')
      .replace(/\(.*?\)/g, ' ')
      .replace(/[,;:].*$/, ' ')
      // "200g" / "1.5kg" -> "200 g" so the unit token can be stripped below
      .replace(/(\d+(?:[./]\d+)?)([a-z]+)/gi, '$1 $2')
      .replace(QTY_WORDS, ' ')
      .replace(/[^a-z\s-]/gi, ' ')
  );
}

/**
 * Build a resolver bound to a database. Returned function maps an ingredient
 * row ({ food_item_id, food_item_name, raw_text }) to a nutrition record or null.
 */
export function createNutritionResolver(db) {
  const overrideStmt = db.prepare(`
    SELECT fin.*, nr.kcal AS ref_kcal, nr.protein_g AS ref_protein_g, nr.carbs_g AS ref_carbs_g,
           nr.fat_g AS ref_fat_g, nr.fibre_g AS ref_fibre_g, nr.grams_per_count AS ref_grams_per_count,
           nr.grams_per_ml AS ref_grams_per_ml, nr.name AS ref_name
    FROM food_item_nutrition fin
    LEFT JOIN nutrition_ref nr ON nr.id = fin.nutrition_ref_id
    WHERE fin.food_item_id = ?
  `);
  const canonicalStmt = db.prepare('SELECT canonical_name, name FROM food_item WHERE id = ?');
  const aliasStmt = db.prepare(`
    SELECT nr.* FROM nutrition_alias na
    JOIN nutrition_ref nr ON nr.id = na.nutrition_ref_id
    WHERE na.alias = ?
  `);

  function byAlias(name) {
    for (const candidate of nameCandidates(name)) {
      const row = aliasStmt.get(candidate);
      if (row) return { ...pickMacros(row), grams_per_count: row.grams_per_count, grams_per_ml: row.grams_per_ml, source: 'seed', confidence: 0.8, matched: row.name };
    }
    return null;
  }

  return function resolve(ingredient) {
    if (ingredient.food_item_id) {
      const ov = overrideStmt.get(ingredient.food_item_id);
      if (ov) {
        // Override columns win; fall back to the linked reference row per field.
        const merged = {};
        for (const k of MACRO_KEYS) merged[k] = ov[k] ?? ov[`ref_${k}`] ?? 0;
        merged.grams_per_count = ov.grams_per_count ?? ov.ref_grams_per_count ?? null;
        merged.grams_per_ml = ov.grams_per_ml ?? ov.ref_grams_per_ml ?? null;
        merged.source = ov.source;
        merged.confidence = ov.confidence ?? 1;
        merged.matched = ov.ref_name || 'override';
        return merged;
      }
      const fi = canonicalStmt.get(ingredient.food_item_id);
      const hit = byAlias(fi?.canonical_name || fi?.name);
      if (hit) return hit;
    }
    if (ingredient.food_item_name) {
      const hit = byAlias(ingredient.food_item_name);
      if (hit) return hit;
    }
    if (ingredient.raw_text) {
      const hit = byAlias(cleanRawIngredientText(ingredient.raw_text));
      if (hit) return { ...hit, confidence: Math.min(hit.confidence, 0.6) };
    }
    return null;
  };
}

function pickMacros(row) {
  const out = {};
  for (const k of MACRO_KEYS) out[k] = Number(row[k]) || 0;
  return out;
}

/**
 * Convert an ingredient quantity to grams using its unit and the reference
 * conversion factors. Returns { grams } or { grams: null, reason }.
 */
export function ingredientToGrams(ingredient, ref) {
  const qty = ingredient.quantity;
  if (qty == null || !Number.isFinite(Number(qty))) return { grams: null, reason: 'no_quantity' };
  const base = toBase(qty, ingredient.unit_ucum || ingredient.unit || '{count}');
  if (!base) return { grams: null, reason: 'no_quantity' };

  if (base.unit === 'g') return { grams: base.quantity };
  if (base.unit === 'ml') {
    const density = ref.grams_per_ml ?? 1.0;
    return { grams: base.quantity * density };
  }
  // {count}
  if (ref.grams_per_count == null) return { grams: null, reason: 'no_piece_weight' };
  return { grams: base.quantity * ref.grams_per_count };
}

/**
 * Pure computation. `ingredients` are recipe_ingredient rows; `resolve` maps
 * an ingredient to a reference record or null.
 */
export function computeRecipeNutrition(ingredients, servings, resolve) {
  const totals = Object.fromEntries(MACRO_KEYS.map((k) => [k, 0]));
  const counted = [];
  const uncounted = [];
  let confidenceSum = 0;

  for (const ing of ingredients || []) {
    const label = ing.raw_text || ing.food_item_name || ing.name || 'ingredient';
    const ref = resolve(ing);
    if (!ref) {
      uncounted.push({ ingredient: label, reason: 'no_match' });
      continue;
    }
    const { grams, reason } = ingredientToGrams(ing, ref);
    if (grams == null) {
      uncounted.push({ ingredient: label, reason, matched: ref.matched });
      continue;
    }
    const factor = grams / 100;
    const contribution = {};
    for (const k of MACRO_KEYS) {
      const v = (Number(ref[k]) || 0) * factor;
      totals[k] += v;
      contribution[k] = round1(v);
    }
    confidenceSum += ref.confidence ?? 0.8;
    counted.push({ ingredient: label, matched: ref.matched, grams: round1(grams), source: ref.source, ...contribution });
  }

  const total = (ingredients || []).length;
  const servingsNum = Number(servings) > 0 ? Number(servings) : 1;
  const perServing = Object.fromEntries(MACRO_KEYS.map((k) => [k, round1(totals[k] / servingsNum)]));
  const perRecipe = Object.fromEntries(MACRO_KEYS.map((k) => [k, round1(totals[k])]));

  const coverage = total ? counted.length / total : 0;
  const avgConfidence = counted.length ? confidenceSum / counted.length : 0;
  let confidence = 'none';
  if (counted.length) {
    const score = coverage * avgConfidence;
    confidence = score >= 0.7 ? 'high' : score >= 0.4 ? 'medium' : 'low';
  }

  return {
    per_serving: perServing,
    per_recipe: perRecipe,
    servings: servingsNum,
    counted_count: counted.length,
    total_count: total,
    coverage: Math.round(coverage * 100) / 100,
    confidence,
    counted,
    uncounted
  };
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

/** Convenience for routes: load ingredients for a recipe and compute. */
export function computeNutritionForRecipe(db, recipeId) {
  const recipe = db.prepare('SELECT servings FROM recipe WHERE id = ?').get(recipeId);
  if (!recipe) return null;
  const ingredients = db.prepare(`
    SELECT ri.*, fi.name AS food_item_name
    FROM recipe_ingredient ri
    LEFT JOIN food_item fi ON fi.id = ri.food_item_id
    WHERE ri.recipe_id = ?
    ORDER BY ri.position
  `).all(recipeId);
  return computeRecipeNutrition(ingredients, recipe.servings, createNutritionResolver(db));
}

export { normalizeUcum };

// --- Default unit inference (used by quick-add) --------------------------------

const LIQUID_WORDS = /\b(milk|cream|oil|stock|broth|sauce|vinegar|juice|water|syrup|wine|beer|yoghurt|yogurt|kefir|buttermilk|passata|coconut milk|honey|dashi|mirin|sake)\b/i;

/**
 * Suggest how an item is naturally measured, so quick-add does not store
 * "3 count" of rice. Returns { unit_ucum, default_quantity, source }.
 *   - reference row with a piece weight  -> {count}, 1
 *   - liquid-looking name                -> ml, 1000
 *   - anything else known to the table   -> g, 500
 *   - unknown                            -> {count}, 1 (fast capture, no guess)
 */
export function inferDefaultUnit(db, name) {
  const resolve = createNutritionResolver(db);
  const ref = resolve({ food_item_name: name });
  if (!ref) return { unit_ucum: '{count}', default_quantity: 1, source: 'unknown' };
  if (ref.grams_per_count != null) return { unit_ucum: '{count}', default_quantity: 1, source: 'reference' };
  if (LIQUID_WORDS.test(String(name)) || LIQUID_WORDS.test(String(ref.matched))) {
    return { unit_ucum: 'ml', default_quantity: 1000, source: 'reference' };
  }
  return { unit_ucum: 'g', default_quantity: 500, source: 'reference' };
}
