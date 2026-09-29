/**
 * Nutrition tests:
 * 1. Seed loads into nutrition_ref/alias and is idempotent (re-run is a no-op)
 * 2. Resolver maps canonical names, plurals and raw text onto reference rows
 * 3. computeRecipeNutrition converts g / ml / count and reports uncounted items
 * 4. food_item_nutrition override beats the seed
 * 5. GET /api/recipes/:id includes a nutrition block
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import {
  computeRecipeNutrition,
  createNutritionResolver,
  ingredientToGrams,
  nameCandidates,
  cleanRawIngredientText
} from '../lib/nutrition.js';
import { runNutritionSeed } from '../db/seed_nutrition.js';

async function openDb() {
  process.env.DATABASE_PATH = ':memory:';
  const { initDb } = await import('../db/index.js');
  return initDb();
}

function insertFoodItem(db, name) {
  const id = randomUUID();
  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, tier, default_unit_ucum)
    VALUES (?, ?, ?, 'staple', '{count}')
  `).run(id, name, name.toLowerCase());
  return id;
}

test('seed populates reference tables and re-running is a no-op', async () => {
  const db = await openDb();
  const refCount = db.prepare('SELECT COUNT(*) c FROM nutrition_ref').get().c;
  const aliasCount = db.prepare('SELECT COUNT(*) c FROM nutrition_alias').get().c;
  assert.ok(refCount > 200, `expected >200 reference rows, got ${refCount}`);
  assert.ok(aliasCount > refCount, 'aliases should outnumber reference rows');

  const second = runNutritionSeed(db);
  assert.equal(second.applied, false);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM nutrition_ref').get().c, refCount);

  // Forced re-seed upserts without duplicating.
  const forced = runNutritionSeed(db, { force: true });
  assert.equal(forced.applied, true);
  assert.equal(db.prepare('SELECT COUNT(*) c FROM nutrition_ref').get().c, refCount);
});

test('name candidates and raw text cleaning', () => {
  assert.deepEqual(nameCandidates('Cherry Tomatoes'), ['cherry tomatoes', 'cherry tomato', 'cherry tomato']
    .filter((v, i, a) => a.indexOf(v) === i));
  assert.equal(nameCandidates('eggs')[1], 'egg');
  assert.equal(cleanRawIngredientText('2 large eggs, beaten'), 'eggs');
  assert.equal(cleanRawIngredientText('200g dried pasta'), 'dried pasta');
  assert.equal(cleanRawIngredientText('1 tbsp olive oil'), 'olive oil');
});

test('resolver matches canonical names, plurals and raw text', async () => {
  const db = await openDb();
  const resolve = createNutritionResolver(db);
  const eggsId = insertFoodItem(db, 'Eggs');

  const viaFoodItem = resolve({ food_item_id: eggsId });
  assert.equal(viaFoodItem.matched, 'egg');
  assert.equal(viaFoodItem.grams_per_count, 50);

  const viaName = resolve({ food_item_name: 'canned tomatoes' });
  assert.equal(viaName.matched, 'canned tomatoes');

  const viaRaw = resolve({ raw_text: '1 tbsp olive oil' });
  assert.equal(viaRaw.matched, 'olive oil');
  assert.ok(viaRaw.confidence <= 0.6, 'raw text matches carry lower confidence');

  assert.equal(resolve({ raw_text: 'unicorn dust' }), null);
});

test('ingredientToGrams handles g, kg, ml with density, and count', () => {
  const ref = { grams_per_count: 50, grams_per_ml: 0.92 };
  assert.deepEqual(ingredientToGrams({ quantity: 200, unit_ucum: 'g' }, ref), { grams: 200 });
  assert.deepEqual(ingredientToGrams({ quantity: 0.5, unit_ucum: 'kg' }, ref), { grams: 500 });
  assert.equal(ingredientToGrams({ quantity: 1, unit_ucum: 'tbsp' }, ref).grams, 15 * 0.92);
  assert.equal(ingredientToGrams({ quantity: 2, unit_ucum: '{count}' }, ref).grams, 100);
  assert.equal(ingredientToGrams({ quantity: 2, unit_ucum: '{count}' }, { grams_per_ml: 1 }).reason, 'no_piece_weight');
  assert.equal(ingredientToGrams({ quantity: null, unit_ucum: 'g' }, ref).reason, 'no_quantity');
});

test('computeRecipeNutrition sums macros and reports coverage', () => {
  const refs = {
    egg: { kcal: 143, protein_g: 12.6, carbs_g: 0.7, fat_g: 9.5, fibre_g: 0, grams_per_count: 50, grams_per_ml: null, source: 'seed', confidence: 0.8, matched: 'egg' },
    'olive oil': { kcal: 884, protein_g: 0, carbs_g: 0, fat_g: 100, fibre_g: 0, grams_per_count: null, grams_per_ml: 0.92, source: 'seed', confidence: 0.8, matched: 'olive oil' }
  };
  const resolve = (ing) => refs[ing.food_item_name] || null;
  const result = computeRecipeNutrition([
    { food_item_name: 'egg', quantity: 4, unit_ucum: '{count}', raw_text: '4 eggs' },
    { food_item_name: 'olive oil', quantity: 1, unit_ucum: 'tbsp', raw_text: '1 tbsp olive oil' },
    { food_item_name: 'mystery', quantity: 1, unit_ucum: '{count}', raw_text: '1 mystery item' }
  ], 2, resolve);

  // 200 g egg -> 286 kcal, 25.2 g protein; 13.8 g oil -> 122 kcal, 13.8 g fat
  assert.equal(result.per_recipe.kcal, 408);
  assert.equal(result.per_recipe.protein_g, 25.2);
  assert.equal(result.per_recipe.fat_g, 32.8);
  assert.equal(result.per_serving.kcal, 204);
  assert.equal(result.counted_count, 2);
  assert.equal(result.total_count, 3);
  assert.equal(result.uncounted[0].reason, 'no_match');
  assert.equal(result.confidence, 'medium');

  const empty = computeRecipeNutrition([], 4, resolve);
  assert.equal(empty.confidence, 'none');
  assert.equal(empty.per_serving.kcal, 0);
});

test('food_item_nutrition override beats seed', async () => {
  const db = await openDb();
  const id = insertFoodItem(db, 'protein powder');
  db.prepare(`
    INSERT INTO food_item_nutrition (food_item_id, kcal, protein_g, carbs_g, fat_g, fibre_g, grams_per_count, source, confidence)
    VALUES (?, 400, 80, 5, 4, 1, 35, 'label_scan', 1.0)
  `).run(id);
  const resolve = createNutritionResolver(db);
  const ref = resolve({ food_item_id: id });
  assert.equal(ref.protein_g, 80);
  assert.equal(ref.grams_per_count, 35);
  assert.equal(ref.source, 'label_scan');
});

test('GET /api/recipes/:id includes nutrition', async () => {
  const db = await openDb();
  const { default: express } = await import('express');
  const { default: recipesRouter } = await import('../routes/recipes.js');
  const { insertRecipeWithChildren } = await import('../lib/recipes_store.js');
  const app = express();
  app.use(express.json());
  app.use('/api/recipes', recipesRouter);
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const recipeId = insertRecipeWithChildren(db, {
      title: 'Omelette',
      servings: 1,
      ingredients: [
        { raw_text: '3 eggs', food_item_name: 'eggs', quantity: 3, unit_ucum: '{count}' },
        { raw_text: '30g cheddar', food_item_name: 'cheddar', quantity: 30, unit_ucum: 'g' },
        { raw_text: '1 tbsp olive oil', food_item_name: 'olive oil', quantity: 1, unit_ucum: 'tbsp' }
      ],
      steps: [{ text: 'Whisk and cook.' }]
    });
    const res = await fetch(`${base}/api/recipes/${recipeId}`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.nutrition, 'nutrition block present');
    assert.equal(body.nutrition.counted_count, 3);
    // 150 g egg = 18.9 g protein, 30 g cheddar = 7.5 g protein
    assert.equal(body.nutrition.per_serving.protein_g, 26.4);
    // 1 tbsp must be persisted as 15 ml, not 1 ml: 15 ml * 0.92 = 13.8 g oil -> 13.8 g fat
    const oil = body.nutrition.counted.find((c) => c.matched === 'olive oil');
    assert.equal(oil.grams, 13.8);
    const stored = body.ingredients.find((i) => i.food_item_name === 'olive oil');
    assert.equal(stored.unit_ucum, 'ml');
    assert.equal(stored.quantity, 15);

    const nut = await fetch(`${base}/api/recipes/${recipeId}/nutrition`).then((r) => r.json());
    assert.equal(nut.per_serving.protein_g, 26.4);
  } finally {
    server.close();
  }
});

test('cookable-now attaches nutrition and supports sort=protein', async () => {
  const db = await openDb();
  const { insertRecipeWithChildren } = await import('../lib/recipes_store.js');
  const { listCookableRecipes } = await import('../lib/cookability.js');

  // Both recipes are fully uncookable (empty pantry) so score ties; protein must break it.
  const saladId = insertRecipeWithChildren(db, {
    title: 'Garden salad',
    servings: 2,
    ingredients: [
      { raw_text: '200g lettuce', food_item_name: 'lettuce', quantity: 200, unit_ucum: 'g' },
      { raw_text: '1 cucumber', food_item_name: 'cucumber', quantity: 1, unit_ucum: '{count}' }
    ],
    steps: [{ text: 'Toss.' }]
  });
  const steakId = insertRecipeWithChildren(db, {
    title: 'Steak and eggs',
    servings: 1,
    ingredients: [
      { raw_text: '250g steak', food_item_name: 'steak', quantity: 250, unit_ucum: 'g' },
      { raw_text: '2 eggs', food_item_name: 'eggs', quantity: 2, unit_ucum: '{count}' }
    ],
    steps: [{ text: 'Fry.' }]
  });

  const byProtein = listCookableRecipes(db, 10, { sort: 'protein' });
  // The in-memory DB is shared across tests in this file, so assert relative order.
  assert.equal(byProtein[0].recipe_id, steakId);
  assert.equal(byProtein[byProtein.length - 1].recipe_id, saladId);
  assert.ok(byProtein[0].nutrition.protein_g > 60, `steak+eggs protein ${byProtein[0].nutrition.protein_g}`);
  assert.equal(byProtein[0].nutrition.counted_count, 2);

  const byScore = listCookableRecipes(db, 10);
  assert.ok(byScore.length >= 2);
  assert.ok(byScore.every((r) => r.nutrition && typeof r.nutrition.protein_g === 'number'));

  // Unknown sort values fall back to score via the route.
  const { default: express } = await import('express');
  const { default: generateRouter } = await import('../routes/generate.js');
  const app = express();
  app.use('/api/generate', generateRouter);
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const bad = await fetch(`${base}/api/generate/cookable-now?sort=nonsense`).then((r) => r.json());
    assert.equal(bad.sort, 'score');
    const good = await fetch(`${base}/api/generate/cookable-now?sort=protein`).then((r) => r.json());
    assert.equal(good.sort, 'protein');
    assert.equal(good.recipes[0].recipe_id, steakId);
  } finally {
    server.close();
  }
});

test('nutrition override routes: read, upsert, validate, delete, search', async () => {
  const db = await openDb();
  const { default: express } = await import('express');
  const { default: nutritionRouter } = await import('../routes/nutrition.js');
  const app = express();
  app.use(express.json());
  app.use('/api/nutrition', nutritionRouter);
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const json = (r) => r.json();
  try {
    const id = insertFoodItem(db, 'greek yoghurt');

    // Seed-resolved, no override.
    let body = await fetch(`${base}/api/nutrition/food-items/${id}`).then(json);
    assert.equal(body.override, null);
    assert.equal(body.resolved.matched, 'greek yoghurt');
    assert.equal(body.resolved.protein_g, 9);

    // Partial override: protein only; other fields fall back to the reference row.
    let res = await fetch(`${base}/api/nutrition/food-items/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ protein_g: 10.5, source: 'label_scan' })
    });
    assert.equal(res.status, 200);
    body = await res.json();
    assert.equal(body.override.source, 'label_scan');
    assert.equal(body.override.ref_name, 'greek yoghurt');
    assert.equal(body.resolved.protein_g, 10.5);
    assert.equal(body.resolved.kcal, 97, 'kcal falls back to reference');
    assert.equal(body.resolved.grams_per_ml, 1.03, 'density falls back to reference');

    // Validation.
    res = await fetch(`${base}/api/nutrition/food-items/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ protein_g: -1 })
    });
    assert.equal(res.status, 400);
    res = await fetch(`${base}/api/nutrition/food-items/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ grams_per_count: 170 })
    });
    assert.equal(res.status, 400, 'at least one macro is required');

    // 404 for unknown food item.
    res = await fetch(`${base}/api/nutrition/food-items/nope`);
    assert.equal(res.status, 404);

    // Delete reverts to seed.
    body = await fetch(`${base}/api/nutrition/food-items/${id}`, { method: 'DELETE' }).then(json);
    assert.equal(body.removed, true);
    assert.equal(body.override, null);
    assert.equal(body.resolved.protein_g, 9);

    // Search hits aliases and prefers exact matches.
    body = await fetch(`${base}/api/nutrition/search?q=chickpea`).then(json);
    assert.ok(body.results.length > 0);
    assert.equal(body.results[0].name, 'chickpeas');
  } finally {
    server.close();
  }
});

test('macro history buckets cook log by week and summarises per-meal macros', async () => {
  const db = await openDb();
  const { insertRecipeWithChildren } = await import('../lib/recipes_store.js');
  const { computeMacroHistory } = await import('../lib/nutrition_history.js');

  // Steak + eggs = 77.6 g protein per serving (1 serving recipe).
  const steakId = insertRecipeWithChildren(db, {
    title: 'History steak',
    servings: 1,
    ingredients: [
      { raw_text: '250g steak', food_item_name: 'steak', quantity: 250, unit_ucum: 'g' },
      { raw_text: '2 eggs', food_item_name: 'eggs', quantity: 2, unit_ucum: '{count}' }
    ],
    steps: [{ text: 'Fry.' }]
  });
  // Recipe with nothing resolvable -> contributes a cook but no macros.
  const mysteryId = insertRecipeWithChildren(db, {
    title: 'Mystery stew',
    servings: 4,
    ingredients: [{ raw_text: '1 jar zorblax', food_item_name: 'zorblax', quantity: 1, unit_ucum: '{count}' }],
    steps: [{ text: 'Stir.' }]
  });

  const insertCook = db.prepare(`
    INSERT INTO cook_log (id, recipe_id, cooked_at, rating, notes, servings_made) VALUES (?, ?, ?, NULL, NULL, ?)
  `);
  const now = new Date();
  const daysAgo = (n) => {
    const d = new Date(now); d.setUTCDate(d.getUTCDate() - n);
    return d.toISOString().slice(0, 19).replace('T', ' ');
  };
  insertCook.run(randomUUID(), steakId, daysAgo(0), 1);      // this week
  insertCook.run(randomUUID(), steakId, daysAgo(14), 2);     // two weeks ago, doubled batch
  insertCook.run(randomUUID(), mysteryId, daysAgo(14), 4);   // no macros
  insertCook.run(randomUUID(), steakId, daysAgo(400), 1);    // outside window

  const history = computeMacroHistory(db, 8);
  assert.equal(history.weeks.length, 8);
  assert.equal(history.summary.cooks_logged, 3, 'old cook excluded');
  assert.equal(history.summary.meals_with_nutrition, 2);
  assert.equal(history.summary.avg_per_meal.protein_g, 77.6);
  assert.equal(history.summary.meals_hitting_protein_target, 2);
  assert.ok(history.summary.energy_share_pct.protein > 30);

  const thisWeek = history.weeks[history.weeks.length - 1];
  assert.equal(thisWeek.cooks, 1);
  assert.equal(thisWeek.avg_per_meal.protein_g, 77.6);

  const twoWeeksAgo = history.weeks[history.weeks.length - 3];
  assert.equal(twoWeeksAgo.cooks, 2);
  assert.equal(twoWeeksAgo.counted_cooks, 1);
  // Batch totals scale by servings_made / recipe servings (2x).
  assert.equal(twoWeeksAgo.batch_totals.protein_g, 155.2);
  assert.equal(twoWeeksAgo.per_serving_totals.protein_g, 77.6);

  const mystery = history.recent_cooks.find((c) => c.recipe_id === mysteryId);
  assert.equal(mystery.confidence, 'none');
  assert.equal(mystery.per_serving, null);

  // Route exposes the same thing.
  const { default: express } = await import('express');
  const { default: nutritionRouter } = await import('../routes/nutrition.js');
  const app = express();
  app.use('/api/nutrition', nutritionRouter);
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  try {
    const body = await fetch(`http://127.0.0.1:${server.address().port}/api/nutrition/history?weeks=4`).then((r) => r.json());
    assert.equal(body.weeks.length, 4);
    assert.equal(body.summary.window_weeks, 4);
  } finally {
    server.close();
  }
});
