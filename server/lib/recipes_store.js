import { randomUUID } from 'crypto';
import { normalizeCanonical } from '../db/migrate_v2.js';
import { runInTransaction } from '../db/index.js';
import { normalizeUcum, parseQuantity, toBase } from './ucum.js';

function nowSql() {
  // Match SQLite's datetime('now') format ('YYYY-MM-DD HH:MM:SS', UTC) so string
  // ORDER BY updated_at stays consistent with rows written via datetime('now').
  // toISOString() is UTC like datetime('now'); drop the millis and swap the 'T'.
  return new Date().toISOString().slice(0, 19).replace('T', ' ');
}

function mapDifficulty(value) {
  const v = String(value || '').toLowerCase();
  if (v === 'easy' || v === 'weeknight_easy') return 'easy';
  if (v === 'hard' || v === 'weekend_project') return 'hard';
  return 'medium';
}

function ensureFoodItemByName(db, name, defaultUnit = '{count}') {
  const clean = String(name || '').trim();
  if (!clean) return null;

  const canonical = normalizeCanonical(clean);
  const existing = db.prepare('SELECT id FROM food_item WHERE canonical_name = ?').get(canonical);
  if (existing?.id) return existing.id;

  const id = randomUUID();
  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, clean, canonical, null, defaultUnit, 'occasional', null, nowSql(), nowSql());
  return id;
}

function normalizeIngredientInput(input, index) {
  const name = String(input.food_item_name || input.name || '').trim();
  const rawText =
    String(input.raw_text || `${input.quantity ?? ''} ${input.unit || input.unit_ucum || ''} ${name}`).trim();

  // Persist in base units (g / ml / {count}) with the quantity scaled to match,
  // so "2 cups" becomes 480 ml rather than 2 ml. raw_text keeps the original.
  const rawQty = parseQuantity(input.quantity);
  const rawUnit = input.unit_ucum || input.unit || '{count}';
  const base = rawQty != null ? toBase(rawQty, rawUnit) : null;

  return {
    id: input.id || randomUUID(),
    position: Number(input.position) || (index + 1),
    raw_text: rawText,
    food_item_name: name || null,
    quantity: base ? base.quantity : rawQty,
    unit_ucum: base ? base.unit : normalizeUcum(rawUnit),
    optional: input.optional ? 1 : 0
  };
}

function normalizeStepInput(input, index) {
  if (typeof input === 'string') {
    return {
      id: randomUUID(),
      position: index + 1,
      text: input.trim(),
      timer_seconds: null
    };
  }

  return {
    id: input.id || randomUUID(),
    position: Number(input.position) || (index + 1),
    text: String(input.text || '').trim(),
    timer_seconds: input.timer_seconds != null ? Number(input.timer_seconds) : null
  };
}

export function serializeRecipeSummary(row) {
  const estimatedMinutes = row.total_time_seconds
    ? Math.max(1, Math.round(Number(row.total_time_seconds) / 60))
    : null;

  return {
    id: row.id,
    title: row.title,
    description: row.notes,
    source_url: row.source_url,
    servings: row.servings,
    yield_text: row.yield_text,
    estimated_minutes: estimatedMinutes,
    difficulty: row.difficulty,
    ai_generated: !!row.ai_generated,
    is_favorite: !!row.is_favorite,
    updated_at: row.updated_at,
    created_at: row.created_at
  };
}

export function loadRecipeDetails(db, recipeId) {
  const recipe = db.prepare('SELECT * FROM recipe WHERE id = ?').get(recipeId);
  if (!recipe) return null;

  const ingredients = db.prepare(`
    SELECT ri.*, fi.name AS food_item_name
    FROM recipe_ingredient ri
    LEFT JOIN food_item fi ON fi.id = ri.food_item_id
    WHERE ri.recipe_id = ?
    ORDER BY ri.position
  `).all(recipeId);

  const steps = db.prepare(`
    SELECT id, recipe_id, position, text, timer_seconds
    FROM recipe_step
    WHERE recipe_id = ?
    ORDER BY position
  `).all(recipeId);

  const summary = serializeRecipeSummary(recipe);
  return {
    ...summary,
    ingredients,
    steps,
    ingredients_json: ingredients,
    instructions_json: steps.map((s) => s.text)
  };
}

export function insertRecipeWithChildren(db, payload) {
  const recipeId = payload.id || randomUUID();
  const ingredientsRaw = payload.ingredients || payload.ingredients_json || [];
  const stepsRaw = payload.steps || payload.instructions_json || [];

  const ingredients = ingredientsRaw.map((item, idx) => normalizeIngredientInput(item, idx));
  const steps = stepsRaw
    .map((item, idx) => normalizeStepInput(item, idx))
    .filter((step) => step.text.length > 0);

  runInTransaction(db, () => {
    db.prepare(`
      INSERT INTO recipe (
        id, title, source_url, servings, yield_text, prep_time_seconds, cook_time_seconds,
        total_time_seconds, difficulty, notes, ai_generated, is_favorite, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      recipeId,
      payload.title,
      payload.source_url || payload.source || null,
      payload.servings || 2,
      payload.yield_text || null,
      payload.prep_time_seconds || null,
      payload.cook_time_seconds || null,
      payload.total_time_seconds || (payload.estimated_minutes ? Number(payload.estimated_minutes) * 60 : null),
      mapDifficulty(payload.difficulty),
      payload.notes || payload.description || null,
      payload.ai_generated ? 1 : 0,
      payload.is_favorite ? 1 : 0,
      nowSql(),
      nowSql()
    );

    const insertIngredient = db.prepare(`
      INSERT INTO recipe_ingredient
        (id, recipe_id, position, raw_text, food_item_id, quantity, unit_ucum, optional)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    ingredients.forEach((ingredient, idx) => {
      const foodItemId = ingredient.food_item_name
        ? ensureFoodItemByName(db, ingredient.food_item_name, ingredient.unit_ucum)
        : null;
      insertIngredient.run(
        ingredient.id || randomUUID(),
        recipeId,
        ingredient.position || idx + 1,
        ingredient.raw_text,
        foodItemId,
        ingredient.quantity,
        ingredient.unit_ucum,
        ingredient.optional ? 1 : 0
      );
    });

    const insertStep = db.prepare(`
      INSERT INTO recipe_step (id, recipe_id, position, text, timer_seconds)
      VALUES (?, ?, ?, ?, ?)
    `);
    steps.forEach((step, idx) => {
      insertStep.run(
        step.id || randomUUID(),
        recipeId,
        step.position || idx + 1,
        step.text,
        step.timer_seconds
      );
    });
  });
  return recipeId;
}
