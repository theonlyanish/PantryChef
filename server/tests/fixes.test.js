/**
 * Regression tests for correctness fixes:
 * 1. PATCH /pantry/items/:id and /batches/:id must not wipe expiry_date when omitted
 * 2. Cookability must not mark owned items missing due to unit-base mismatch
 * 3. cup/tbsp/tsp quantities must be converted to base units at import time
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { computeCookabilityForRecipe } from '../lib/cookability.js';
import { parseRecipeFromPaste } from '../lib/import_parsers.js';

function setupDb() {
  const db = new DatabaseSync(':memory:');
  const schema = readFileSync(resolve(process.cwd(), 'db', 'schema.sql'), 'utf8');
  db.exec(schema);
  return db;
}

// --- Fix 1: PATCH must not wipe expiry_date --------------------------------

async function startApp() {
  process.env.DATABASE_PATH = ':memory:';
  const { initDb, db: _ } = await import('../db/index.js');
  const db = await initDb();
  const { default: express } = await import('express');
  const { default: pantryRouter } = await import('../routes/pantry.js');
  const app = express();
  app.use(express.json());
  app.use('/api/pantry', pantryRouter);
  const server = await new Promise((res) => {
    const s = app.listen(0, () => res(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { db, server, base };
}

test('PATCH preserves expiry_date when omitted, clears on explicit null', async () => {
  const { db, server, base } = await startApp();
  try {
    // Batch route
    const created = await (await fetch(`${base}/api/pantry/batches`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ food_item_name: 'Yoghurt', location: 'fridge', quantity: 1, expiry_date: '2026-07-20' })
    })).json();

    // Update only quantity — expiry must survive
    await fetch(`${base}/api/pantry/batches/${created.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: 3 })
    });
    let row = db.prepare('SELECT quantity, expiry_date FROM inventory_batch WHERE id = ?').get(created.id);
    assert.equal(row.quantity, 3);
    assert.equal(row.expiry_date, '2026-07-20');

    // Explicit null still clears
    await fetch(`${base}/api/pantry/batches/${created.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expiry_date: null })
    });
    row = db.prepare('SELECT expiry_date FROM inventory_batch WHERE id = ?').get(created.id);
    assert.equal(row.expiry_date, null);

    // Legacy items route
    const item = await (await fetch(`${base}/api/pantry/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Cheddar', expiry_date: '2026-08-01' })
    })).json();

    await fetch(`${base}/api/pantry/items/${item.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity_level: 'low' })
    });
    const batch = db.prepare('SELECT expiry_date FROM inventory_batch WHERE food_item_id = ?').get(item.id);
    assert.equal(batch.expiry_date, '2026-08-01');
  } finally {
    server.close();
  }
});

// --- Fix 2: cookability unit-base fallback ----------------------------------

test('cookability treats count-held items as covering g/ml requirements', () => {
  const db = setupDb();
  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run('food-flour', 'Flour', 'flour', 'pantry_staples', '{count}', 'staple');
  // Quick-add style batch: 1 {count}
  db.prepare(`
    INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, archived, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
  `).run('batch-flour', 'food-flour', 'pantry', 1, '{count}', 'unopened');

  db.prepare(`
    INSERT INTO recipe (id, title, servings, difficulty, created_at, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run('recipe-1', 'Bread', 1, 'easy');
  db.prepare(`
    INSERT INTO recipe_ingredient (id, recipe_id, position, raw_text, food_item_id, quantity, unit_ucum, optional)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ing-1', 'recipe-1', 1, '500 g flour', 'food-flour', 500, 'g', 0);

  const result = computeCookabilityForRecipe(db, 'recipe-1');
  assert.equal(result.coverage_percent, 100);
  assert.equal(result.missing_ingredients.length, 0);
});

test('cookability still reports genuine shortfall in the same unit base', () => {
  const db = setupDb();
  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run('food-milk', 'Milk', 'milk', 'dairy', 'ml', 'fridge');
  db.prepare(`
    INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, archived, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
  `).run('batch-milk', 'food-milk', 'fridge', 100, 'ml', 'opened');

  db.prepare(`
    INSERT INTO recipe (id, title, servings, difficulty, created_at, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run('recipe-1', 'Custard', 1, 'easy');
  db.prepare(`
    INSERT INTO recipe_ingredient (id, recipe_id, position, raw_text, food_item_id, quantity, unit_ucum, optional)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ing-1', 'recipe-1', 1, '250 ml milk', 'food-milk', 250, 'ml', 0);

  const result = computeCookabilityForRecipe(db, 'recipe-1');
  assert.equal(result.coverage_percent, 0);
  assert.equal(result.missing_ingredients.length, 1);
  assert.equal(result.missing_ingredients[0].available_quantity, 100);
});

// --- Fix 3: cup/tbsp/tsp converted at import time ----------------------------

test('paste import converts cup/tbsp/kg quantities to base units', () => {
  const parsed = parseRecipeFromPaste([
    'Test Bake',
    'Ingredients:',
    '1 cup flour',
    '2 tbsp oil',
    '1 kg rice',
    'Instructions:',
    'Mix everything together.',
    'Bake it well.'
  ].join('\n'));

  const byName = Object.fromEntries(parsed.ingredients.map((i) => [i.food_item_name, i]));
  assert.equal(byName['flour'].quantity, 240);
  assert.equal(byName['flour'].unit_ucum, 'ml');
  assert.equal(byName['oil'].quantity, 30);
  assert.equal(byName['oil'].unit_ucum, 'ml');
  assert.equal(byName['rice'].quantity, 1000);
  assert.equal(byName['rice'].unit_ucum, 'g');
});
