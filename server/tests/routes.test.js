/**
 * Route tests:
 * 1. POST /api/pantry/quick-add creates food_item + batch; 400 without name
 * 2. POST /api/recipes/:id/cooked decrements FIFO, archives zeroed batches,
 *    skips unit-base mismatches, logs to cook_log, respects multiplier
 * 3. apiTokenMiddleware: 401 without header, passes with token, no-op when unset
 * 4. Vision JSON cleanup helpers parse markdown-fenced JSON
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { apiTokenMiddleware } from '../lib/auth.js';
import { cleanModelJson, parseModelJson } from '../lib/vision_parse.js';

async function startApp() {
  process.env.DATABASE_PATH = ':memory:';
  const { initDb } = await import('../db/index.js');
  const db = await initDb();
  const { default: express } = await import('express');
  const { default: pantryRouter } = await import('../routes/pantry.js');
  const { default: cookRouter } = await import('../routes/cook.js');
  const app = express();
  app.use(express.json());
  app.use('/api/pantry', pantryRouter);
  app.use('/api/recipes', cookRouter);
  const server = await new Promise((res) => {
    const s = app.listen(0, () => res(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  return { db, server, base };
}

// --- 1. quick-add ------------------------------------------------------------

test('quick-add creates food_item + batch and rejects missing name', async () => {
  const { db, server, base } = await startApp();
  try {
    const res = await fetch(`${base}/api/pantry/quick-add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Rolled Oats', quantity: 2, unit_ucum: 'count' })
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.ok(body.id);
    assert.ok(body.food_item_id);

    const item = db.prepare('SELECT name, canonical_name FROM food_item WHERE id = ?').get(body.food_item_id);
    assert.equal(item.name, 'Rolled Oats');
    assert.equal(item.canonical_name, 'rolled oats');

    const batch = db.prepare('SELECT quantity, unit_ucum, archived FROM inventory_batch WHERE id = ?').get(body.id);
    assert.equal(batch.quantity, 2);
    assert.equal(batch.unit_ucum, '{count}');
    assert.equal(batch.archived, 0);

    const bad = await fetch(`${base}/api/pantry/quick-add`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ quantity: 1 })
    });
    assert.equal(bad.status, 400);
  } finally {
    server.close();
  }
});

// --- 2. cooked decrement ------------------------------------------------------

test('cooked decrements FIFO, archives zeroed batch, skips unit mismatch, logs cook', async () => {
  const { db, server, base } = await startApp();
  try {
    const insertFood = db.prepare(`
      INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, created_at, updated_at)
      VALUES (?, ?, ?, NULL, ?, 'staple', datetime('now'), datetime('now'))
    `);
    insertFood.run('cook-food-flour', 'Flour', 'flour', 'g');
    insertFood.run('cook-food-butter', 'Butter', 'butter', '{count}');

    const insertBatch = db.prepare(`
      INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, expiry_date, archived, created_at, updated_at)
      VALUES (?, ?, 'pantry', ?, ?, 'unopened', ?, 0, ?, datetime('now'))
    `);
    // FIFO: batch-a expires first and must be drained before batch-b
    insertBatch.run('cook-batch-a', 'cook-food-flour', 300, 'g', '2026-07-20', '2026-07-01 10:00:00');
    insertBatch.run('cook-batch-b', 'cook-food-flour', 400, 'g', '2026-08-01', '2026-07-02 10:00:00');
    // Butter held as {count} while the recipe asks for grams → must be skipped
    insertBatch.run('cook-batch-butter', 'cook-food-butter', 1, '{count}', null, '2026-07-01 10:00:00');

    db.prepare(`
      INSERT INTO recipe (id, title, servings, created_at, updated_at)
      VALUES (?, ?, ?, datetime('now'), datetime('now'))
    `).run('cook-recipe-1', 'Shortbread', 2);
    const insertIng = db.prepare(`
      INSERT INTO recipe_ingredient (id, recipe_id, position, raw_text, food_item_id, quantity, unit_ucum, optional)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertIng.run('cook-ing-flour', 'cook-recipe-1', 1, '250 g flour', 'cook-food-flour', 250, 'g', 0);
    insertIng.run('cook-ing-butter', 'cook-recipe-1', 2, '100 g butter', 'cook-food-butter', 100, 'g', 0);
    insertIng.run('cook-ing-opt', 'cook-recipe-1', 3, 'pinch of salt', null, null, null, 1);

    // 404 for unknown recipe
    const missing = await fetch(`${base}/api/recipes/does-not-exist/cooked`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });
    assert.equal(missing.status, 404);

    // Cook at 2x → needs 500 g flour: drains batch-a (300 g) then takes 200 g from batch-b
    const res = await fetch(`${base}/api/recipes/cook-recipe-1/cooked`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ servings_multiplier: 2, rating: 5, notes: 'great' })
    });
    assert.equal(res.status, 200);
    const body = await res.json();

    assert.ok(body.cook_log_id);
    assert.equal(body.decremented.length, 1);
    assert.deepEqual(body.decremented[0], { ingredient: 'Flour', amount: 500, unit: 'g' });
    assert.equal(body.skipped.length, 1);
    assert.equal(body.skipped[0].ingredient, 'Butter');
    assert.match(body.skipped[0].reason, /unit base/i);

    const batchA = db.prepare('SELECT quantity, archived FROM inventory_batch WHERE id = ?').get('cook-batch-a');
    assert.equal(batchA.quantity, 0);
    assert.equal(batchA.archived, 1);

    const batchB = db.prepare('SELECT quantity, archived FROM inventory_batch WHERE id = ?').get('cook-batch-b');
    assert.equal(batchB.quantity, 200);
    assert.equal(batchB.archived, 0);

    const butterBatch = db.prepare('SELECT quantity, archived FROM inventory_batch WHERE id = ?').get('cook-batch-butter');
    assert.equal(butterBatch.quantity, 1);
    assert.equal(butterBatch.archived, 0);

    const log = db.prepare('SELECT recipe_id, rating, notes, servings_made FROM cook_log WHERE id = ?').get(body.cook_log_id);
    assert.equal(log.recipe_id, 'cook-recipe-1');
    assert.equal(log.rating, 5);
    assert.equal(log.notes, 'great');
    assert.equal(log.servings_made, 4);
  } finally {
    server.close();
  }
});

// --- 3. API token middleware ---------------------------------------------------

test('apiTokenMiddleware enforces token only when API_TOKEN is set', async () => {
  const { default: express } = await import('express');
  const app = express();
  app.use('/api', apiTokenMiddleware);
  app.get('/api/ping', (req, res) => res.json({ ok: true }));
  const server = await new Promise((res) => {
    const s = app.listen(0, () => res(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;

  try {
    process.env.API_TOKEN = 'secret-token';

    const noHeader = await fetch(`${base}/api/ping`);
    assert.equal(noHeader.status, 401);
    assert.deepEqual(await noHeader.json(), { error: 'unauthorized' });

    const wrong = await fetch(`${base}/api/ping`, { headers: { Authorization: 'Bearer nope' } });
    assert.equal(wrong.status, 401);

    const bearer = await fetch(`${base}/api/ping`, { headers: { Authorization: 'Bearer secret-token' } });
    assert.equal(bearer.status, 200);

    const alt = await fetch(`${base}/api/ping`, { headers: { 'x-api-token': 'secret-token' } });
    assert.equal(alt.status, 200);

    delete process.env.API_TOKEN;
    const open = await fetch(`${base}/api/ping`);
    assert.equal(open.status, 200);
  } finally {
    delete process.env.API_TOKEN;
    server.close();
  }
});

// --- 4. vision JSON parse helpers ------------------------------------------------

test('vision parse helpers handle markdown-fenced JSON', () => {
  const fenced = '```json\n{"items": [{"name": "milk", "quantity": 1, "unit": "l"}]}\n```';
  assert.equal(cleanModelJson(fenced), '{"items": [{"name": "milk", "quantity": 1, "unit": "l"}]}');

  const parsed = parseModelJson(fenced);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].name, 'milk');

  assert.equal(parseModelJson('not json at all', 'FALLBACK'), 'FALLBACK');
  assert.equal(parseModelJson(null), null);
});
