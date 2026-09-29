/**
 * Weekly meal plan: load a week, compute the shopping shortfall for it, and
 * suggest days for items that are about to expire. Deterministic throughout.
 *
 * Conventions
 *  - Weeks start on Monday; dates are YYYY-MM-DD in local time.
 *  - entry.servings is how many portions get cooked. Daily nutrition totals
 *    assume the person eats one serving of each planned meal.
 */
import { computeNutritionForRecipe, MACRO_KEYS } from './nutrition.js';
import { computeCookabilityForRecipe, loadInventoryMap, extractNameFromRaw } from './cookability.js';
import { toBase, normalizeUcum } from './ucum.js';
import { normalizeCanonical } from '../db/migrate_v2.js';

export const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function localToday() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
}

export function isValidDate(s) {
  if (!DATE_RE.test(String(s || ''))) return false;
  const [y, m, d] = String(s).split('-').map(Number);
  const dt = new Date(y, m - 1, d); // local time; round-trip rejects Feb 30 etc.
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return [dt.getFullYear(), String(dt.getMonth() + 1).padStart(2, '0'), String(dt.getDate()).padStart(2, '0')].join('-');
}

/** Monday on or before the given date. */
export function weekStart(dateStr = localToday()) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const back = (dt.getDay() + 6) % 7;
  return addDays(dateStr, -back);
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function zeroMacros() {
  return Object.fromEntries(MACRO_KEYS.map((k) => [k, 0]));
}

function loadEntries(db, start, end) {
  return db.prepare(`
    SELECT e.*, r.title AS recipe_title, r.servings AS recipe_servings, r.difficulty,
           r.total_time_seconds, r.is_favorite, r.ai_generated
    FROM meal_plan_entry e
    JOIN recipe r ON r.id = e.recipe_id
    WHERE e.plan_date >= ? AND e.plan_date <= ?
    ORDER BY e.plan_date, CASE e.slot WHEN 'breakfast' THEN 0 WHEN 'lunch' THEN 1 WHEN 'dinner' THEN 2 ELSE 3 END, e.created_at
  `).all(start, end);
}

/** Load a 7-day week with nutrition, cookability and totals. */
export function loadWeek(db, startParam) {
  const start = weekStart(isValidDate(startParam) ? startParam : localToday());
  const end = addDays(start, 6);
  const rows = loadEntries(db, start, end);

  const nutritionCache = new Map();
  const cookCache = new Map();
  const nutritionFor = (id) => {
    if (!nutritionCache.has(id)) {
      let n = null; try { n = computeNutritionForRecipe(db, id); } catch { n = null; }
      nutritionCache.set(id, n && n.confidence !== 'none' ? n : null);
    }
    return nutritionCache.get(id);
  };
  const cookFor = (id) => {
    if (!cookCache.has(id)) {
      let c = null; try { c = computeCookabilityForRecipe(db, id); } catch { c = null; }
      cookCache.set(id, c);
    }
    return cookCache.get(id);
  };

  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(start, i);
    days.push({ date, entries: [], totals: zeroMacros(), counted_meals: 0 });
  }
  const dayIndex = new Map(days.map((d, i) => [d.date, i]));

  for (const row of rows) {
    const n = nutritionFor(row.recipe_id);
    const c = cookFor(row.recipe_id);
    const entry = {
      id: row.id,
      plan_date: row.plan_date,
      slot: row.slot,
      recipe_id: row.recipe_id,
      recipe_title: row.recipe_title,
      servings: row.servings ?? row.recipe_servings ?? null,
      recipe_servings: row.recipe_servings,
      notes: row.notes,
      cooked_log_id: row.cooked_log_id,
      difficulty: row.difficulty,
      estimated_minutes: row.total_time_seconds ? Math.round(row.total_time_seconds / 60) : null,
      nutrition: n ? { ...n.per_serving, confidence: n.confidence, counted_count: n.counted_count, total_count: n.total_count } : null,
      cookability: c ? { final_score: c.final_score, missing_count: c.missing_ingredients.length, missing: c.missing_ingredients.slice(0, 4).map((m) => m.ingredient) } : null
    };
    const day = days[dayIndex.get(row.plan_date)];
    day.entries.push(entry);
    if (n) {
      day.counted_meals += 1;
      for (const k of MACRO_KEYS) day.totals[k] += n.per_serving[k];
    }
  }

  for (const day of days) {
    for (const k of MACRO_KEYS) day.totals[k] = round1(day.totals[k]);
  }

  const plannedDays = days.filter((d) => d.entries.length);
  const countedDays = days.filter((d) => d.counted_meals);
  const avg = (k) => (countedDays.length ? round1(countedDays.reduce((a, d) => a + d.totals[k], 0) / countedDays.length) : null);

  return {
    start,
    end,
    today: localToday(),
    days,
    summary: {
      meals_planned: rows.length,
      days_planned: plannedDays.length,
      avg_per_day: Object.fromEntries(MACRO_KEYS.map((k) => [k, avg(k)])),
      meals_missing_ingredients: rows.filter((r) => (cookFor(r.recipe_id)?.missing_ingredients.length || 0) > 0).length
    }
  };
}

/**
 * Aggregate what the week's meals need (scaled by planned servings) and
 * subtract what the pantry holds. Returns one line per ingredient short.
 */
export function computeShortfall(db, startParam) {
  const start = weekStart(isValidDate(startParam) ? startParam : localToday());
  const end = addDays(start, 6);
  const entries = loadEntries(db, start, end);
  const inventory = loadInventoryMap(db);

  const ingredientStmt = db.prepare(`
    SELECT ri.raw_text, ri.food_item_id, ri.quantity, ri.unit_ucum, ri.optional,
           fi.name AS food_item_name, fi.canonical_name
    FROM recipe_ingredient ri
    LEFT JOIN food_item fi ON fi.id = ri.food_item_id
    WHERE ri.recipe_id = ?
    ORDER BY ri.position
  `);

  // key: canonical name -> { name, food_item_id, need: {g, ml, {count}}, unknown_qty: bool, recipes: Set }
  const need = new Map();
  for (const entry of entries) {
    const recipeServings = Number(entry.recipe_servings) > 0 ? Number(entry.recipe_servings) : 1;
    const planned = Number(entry.servings) > 0 ? Number(entry.servings) : recipeServings;
    const scale = planned / recipeServings;

    for (const ing of ingredientStmt.all(entry.recipe_id)) {
      if (ing.optional) continue;
      const canonical = ing.canonical_name || normalizeCanonical(extractNameFromRaw(ing.raw_text) || ing.raw_text);
      if (!canonical) continue;
      if (!need.has(canonical)) {
        need.set(canonical, {
          canonical,
          name: ing.food_item_name || extractNameFromRaw(ing.raw_text) || ing.raw_text,
          food_item_id: ing.food_item_id || null,
          need: { g: 0, ml: 0, '{count}': 0 },
          unknown_qty: false,
          recipes: new Set()
        });
      }
      const item = need.get(canonical);
      item.recipes.add(entry.recipe_title);
      const base = ing.quantity != null && ing.quantity !== '' ? toBase(ing.quantity, ing.unit_ucum || '{count}') : null;
      if (base) item.need[base.unit] += base.quantity * scale;
      else item.unknown_qty = true;
    }
  }

  const short = [];
  for (const item of need.values()) {
    const inv = inventory.get(item.canonical);
    const have = inv ? inv.quantities : { g: 0, ml: 0, '{count}': 0 };
    const lines = [];
    for (const unit of ['g', 'ml', '{count}']) {
      const n = item.need[unit];
      if (n <= 0) continue;
      const h = have[unit] || 0;
      // Presence in another base counts as "have some" (mirrors cookability's fallback).
      const heldElsewhere = h === 0 && Object.entries(have).some(([u, q]) => u !== unit && q > 0);
      if (h >= n || heldElsewhere) continue;
      lines.push({ unit, need: round1(n), have: round1(h), short: round1(n - h) });
    }
    if (item.unknown_qty && !inv) {
      lines.push({ unit: '{count}', need: null, have: 0, short: null });
    }
    if (!lines.length) continue;
    const primary = lines[0];
    short.push({
      name: item.name,
      food_item_id: item.food_item_id,
      unit_ucum: primary.unit,
      need: primary.need,
      have: primary.have,
      short: primary.short,
      lines,
      recipes: [...item.recipes]
    });
  }

  short.sort((a, b) => a.name.localeCompare(b.name));
  return { start, end, meals: entries.length, items: short };
}

/**
 * Items expiring during (or just after) the week, with recipes that use them
 * and a suggested day to cook. Skips items already covered by a planned meal.
 */
export function expiringHints(db, startParam, limit = 6) {
  const start = weekStart(isValidDate(startParam) ? startParam : localToday());
  const end = addDays(start, 6);
  const today = localToday();

  const batches = db.prepare(`
    SELECT ib.expiry_date, fi.id AS food_item_id, fi.name, fi.canonical_name
    FROM inventory_batch ib
    JOIN food_item fi ON fi.id = ib.food_item_id
    WHERE ib.archived = 0 AND ib.quantity > 0 AND ib.expiry_date IS NOT NULL
      AND ib.expiry_date >= ? AND ib.expiry_date <= ?
    ORDER BY ib.expiry_date ASC
  `).all(today, addDays(end, 2));

  const plannedRecipeIds = new Set(loadEntries(db, start, end).map((e) => e.recipe_id));
  const usesStmt = db.prepare(`
    SELECT DISTINCT r.id, r.title
    FROM recipe_ingredient ri
    JOIN recipe r ON r.id = ri.recipe_id
    WHERE ri.food_item_id = ?
    LIMIT 4
  `);

  const seen = new Set();
  const hints = [];
  for (const b of batches) {
    if (seen.has(b.canonical_name)) continue;
    seen.add(b.canonical_name);
    const recipes = usesStmt.all(b.food_item_id);
    if (!recipes.length) continue;
    if (recipes.some((r) => plannedRecipeIds.has(r.id))) continue;
    let suggested = addDays(b.expiry_date, -1);
    if (suggested < today) suggested = today;
    if (suggested > end) suggested = end;
    if (suggested < start) suggested = start;
    hints.push({
      food_item_id: b.food_item_id,
      name: b.name,
      expiry_date: b.expiry_date,
      suggested_date: suggested,
      recipes
    });
    if (hints.length >= limit) break;
  }
  return hints;
}

export { normalizeUcum };
