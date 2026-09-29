/**
 * Link recipe ingredients that have no food item.
 *
 * Unlinked rows (food_item_id NULL) are invisible to cookability, nutrition,
 * the shopping shortfall and cook deductions. This module links them either
 * explicitly (user picks a name) or automatically when the raw text resolves
 * to an existing food item or a nutrition reference row. Deterministic.
 */
import { randomUUID } from 'crypto';
import { normalizeCanonical } from '../db/migrate_v2.js';
import { cleanRawIngredientText, nameCandidates } from './nutrition.js';
import { normalizeNutritionKey } from '../db/seed_nutrition.js';

function nowSql() {
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

/** Find or create a food item by display name; returns its id. */
export function ensureFoodItem(db, name, defaultUnit = '{count}') {
  const clean = String(name || '').trim();
  if (!clean) return null;
  const canonical = normalizeCanonical(clean);
  const existing = db.prepare('SELECT id FROM food_item WHERE canonical_name = ?').get(canonical);
  if (existing?.id) return existing.id;
  const id = randomUUID();
  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, notes, created_at, updated_at)
    VALUES (?, ?, ?, NULL, ?, 'occasional', NULL, ?, ?)
  `).run(id, clean, canonical, defaultUnit, nowSql(), nowSql());
  return id;
}

/**
 * Deterministic guess for an unlinked ingredient's food item name.
 * Order: existing food item whose canonical name matches the cleaned raw
 * text (or its singular), then a nutrition reference alias. Returns
 * { name, source: 'food_item' | 'reference' } or null.
 */
export function suggestLink(db, rawText) {
  const cleaned = cleanRawIngredientText(rawText);
  if (!cleaned) return null;
  const candidates = nameCandidates(cleaned);

  const foodStmt = db.prepare('SELECT name FROM food_item WHERE canonical_name = ?');
  for (const c of candidates) {
    const hit = foodStmt.get(normalizeCanonical(c));
    if (hit) return { name: hit.name, source: 'food_item', matched: c };
  }

  const aliasStmt = db.prepare(`
    SELECT nr.name FROM nutrition_alias na JOIN nutrition_ref nr ON nr.id = na.nutrition_ref_id WHERE na.alias = ?
  `);
  for (const c of candidates) {
    const hit = aliasStmt.get(normalizeNutritionKey(c));
    if (hit) return { name: hit.name, source: 'reference', matched: c };
  }
  return null;
}

/** Link one ingredient row to a food item by name. Returns the food item id. */
export function linkIngredient(db, ingredientId, foodItemName) {
  const row = db.prepare('SELECT id, unit_ucum FROM recipe_ingredient WHERE id = ?').get(ingredientId);
  if (!row) return null;
  const foodItemId = ensureFoodItem(db, foodItemName, row.unit_ucum || '{count}');
  if (!foodItemId) return null;
  db.prepare('UPDATE recipe_ingredient SET food_item_id = ? WHERE id = ?').run(foodItemId, row.id);
  return foodItemId;
}

/** Unlinked ingredient rows for a recipe (or all recipes when recipeId is null). */
export function listUnlinked(db, recipeId = null) {
  const sql = `
    SELECT ri.id, ri.recipe_id, ri.position, ri.raw_text, ri.quantity, ri.unit_ucum, ri.optional, r.title AS recipe_title
    FROM recipe_ingredient ri JOIN recipe r ON r.id = ri.recipe_id
    WHERE ri.food_item_id IS NULL ${recipeId ? 'AND ri.recipe_id = ?' : ''}
    ORDER BY r.title, ri.position
  `;
  return recipeId ? db.prepare(sql).all(recipeId) : db.prepare(sql).all();
}

/**
 * Auto-link every unlinked ingredient we can resolve. Returns
 * { linked: [{ id, raw_text, name, source }], unresolved: [{ id, raw_text }] }.
 */
export function autolink(db, recipeId = null) {
  const linked = [];
  const unresolved = [];
  for (const row of listUnlinked(db, recipeId)) {
    const guess = suggestLink(db, row.raw_text);
    if (!guess) { unresolved.push({ id: row.id, raw_text: row.raw_text, recipe_id: row.recipe_id }); continue; }
    linkIngredient(db, row.id, guess.name);
    linked.push({ id: row.id, raw_text: row.raw_text, name: guess.name, source: guess.source, recipe_id: row.recipe_id });
  }
  return { linked, unresolved };
}

/** Name suggestions for a typed query: existing food items first, then reference rows. */
export function searchLinkNames(db, q, limit = 10) {
  const key = normalizeNutritionKey(q);
  if (!key) return [];
  const seen = new Set();
  const out = [];
  const foods = db.prepare(`
    SELECT name FROM food_item WHERE canonical_name LIKE ? ORDER BY (canonical_name = ?) DESC, length(name) LIMIT ?
  `).all(`%${key}%`, key, limit);
  for (const f of foods) { if (!seen.has(f.name.toLowerCase())) { seen.add(f.name.toLowerCase()); out.push({ name: f.name, source: 'food_item' }); } }
  if (out.length < limit) {
    const refs = db.prepare(`
      SELECT DISTINCT nr.name FROM nutrition_alias na JOIN nutrition_ref nr ON nr.id = na.nutrition_ref_id
      WHERE na.alias LIKE ? ORDER BY (na.alias = ?) DESC, length(na.alias) LIMIT ?
    `).all(`%${key}%`, key, limit);
    for (const r of refs) { if (!seen.has(r.name.toLowerCase())) { seen.add(r.name.toLowerCase()); out.push({ name: r.name, source: 'reference' }); } }
  }
  return out.slice(0, limit);
}
