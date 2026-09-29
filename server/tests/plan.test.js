/**
 * Weekly plan tests:
 * 1. Date helpers: Monday alignment, validation
 * 2. CRUD via routes with validation
 * 3. Week load: entries in the right day, per-day nutrition totals, summary
 * 4. Shortfall: scaled by planned servings, minus pantry, grouped across recipes
 * 5. Shopping add: inserts shortfall, skips duplicates
 * 6. Expiry hints: suggests a day before expiry for recipes using the item
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { weekStart, addDays, isValidDate, computeShortfall, expiringHints, loadWeek } from '../lib/plan.js';

async function startApp() {
  process.env.DATABASE_PATH = ':memory:';
  const { initDb } = await import('../db/index.js');
  const db = await initDb();
  const { default: express } = await import('express');
  const { default: planRouter } = await import('../routes/plan.js');
  const app = express();
  app.use(express.json());
  app.use('/api/plan', planRouter);
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  return { db, server, base: `http://127.0.0.1:${server.address().port}` };
}

const json = (r) => r.json();
const post = (base, path, body) => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('week helpers align to Monday and validate dates', () => {
  assert.equal(weekStart('2026-09-30'), '2026-09-28'); // Wednesday -> Monday
  assert.equal(weekStart('2026-09-28'), '2026-09-28');
  assert.equal(weekStart('2026-10-04'), '2026-09-28'); // Sunday -> previous Monday
  assert.equal(addDays('2026-09-28', 6), '2026-10-04');
  assert.equal(isValidDate('2026-02-30'), false);
  assert.equal(isValidDate('2026-2-3'), false);
  assert.equal(isValidDate('2026-02-03'), true);
});

test('plan CRUD, week totals, shortfall, shopping add and hints', async () => {
  const { db, server, base } = await startApp();
  const { insertRecipeWithChildren } = await import('../lib/recipes_store.js');
  try {
    const steakId = insertRecipeWithChildren(db, {
      title: 'Plan steak', servings: 1,
      ingredients: [
        { raw_text: '250g steak', food_item_name: 'steak', quantity: 250, unit_ucum: 'g' },
        { raw_text: '2 eggs', food_item_name: 'eggs', quantity: 2, unit_ucum: '{count}' }
      ],
      steps: [{ text: 'Fry.' }]
    });
    const pastaId = insertRecipeWithChildren(db, {
      title: 'Plan pasta', servings: 2,
      ingredients: [
        { raw_text: '200g pasta', food_item_name: 'pasta', quantity: 200, unit_ucum: 'g' },
        { raw_text: '2 eggs', food_item_name: 'eggs', quantity: 2, unit_ucum: '{count}' },
        { raw_text: 'parsley to garnish', food_item_name: 'parsley', quantity: null, unit_ucum: null, optional: true }
      ],
      steps: [{ text: 'Boil.' }]
    });

    const monday = weekStart('2026-09-30');

    // Validation.
    assert.equal((await post(base, '/api/plan', { plan_date: 'nope', slot: 'dinner', recipe_id: steakId })).status, 400);
    assert.equal((await post(base, '/api/plan', { plan_date: monday, slot: 'brunch', recipe_id: steakId })).status, 400);
    assert.equal((await post(base, '/api/plan', { plan_date: monday, slot: 'dinner', recipe_id: 'missing' })).status, 404);
    assert.equal((await post(base, '/api/plan', { plan_date: monday, slot: 'dinner', recipe_id: steakId, servings: -1 })).status, 400);

    // Create: steak Monday dinner, pasta Tuesday dinner cooked for 4 (2x recipe).
    let res = await post(base, '/api/plan', { plan_date: monday, slot: 'dinner', recipe_id: steakId });
    assert.equal(res.status, 201);
    const created = await res.json();
    const steakEntryId = created.id;
    res = await post(base, '/api/plan', { plan_date: addDays(monday, 1), slot: 'dinner', recipe_id: pastaId, servings: 4 });
    assert.equal(res.status, 201);

    // Week load.
    const week = await fetch(`${base}/api/plan?start=2026-10-01`).then(json);
    assert.equal(week.start, monday);
    assert.equal(week.days.length, 7);
    assert.equal(week.days[0].entries[0].recipe_title, 'Plan steak');
    assert.equal(week.days[0].totals.protein_g, 77.6);
    assert.equal(week.days[1].entries[0].servings, 4);
    assert.equal(week.days[1].entries[0].recipe_servings, 2);
    assert.equal(week.summary.meals_planned, 2);
    assert.equal(week.summary.days_planned, 2);
    assert.ok(week.summary.avg_per_day.protein_g > 40);
    assert.ok(Array.isArray(week.hints));

    // Shortfall with an empty pantry: steak 250 g, pasta 400 g (2x), eggs 2 + 4 = 6.
    let short = computeShortfall(db, monday);
    const byName = Object.fromEntries(short.items.map((i) => [i.name, i]));
    assert.equal(byName.steak.short, 250);
    assert.equal(byName.pasta.short, 400);
    assert.equal(byName.eggs.short, 6);
    assert.equal(byName.eggs.recipes.length, 2, 'eggs aggregated across both recipes');
    assert.equal(byName.parsley, undefined, 'optional ingredients are not shopped');

    // Add 4 eggs to the pantry -> short 2.
    const eggsItem = db.prepare("SELECT id FROM food_item WHERE canonical_name = 'eggs'").get();
    db.prepare(`INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, archived)
                VALUES (?, ?, 'fridge', 4, '{count}', 'unopened', 0)`).run(randomUUID(), eggsItem.id);
    short = computeShortfall(db, monday);
    assert.equal(short.items.find((i) => i.name === 'eggs').short, 2);

    // Shopping add inserts shortfall lines and skips duplicates on a second call.
    let add = await post(base, `/api/plan/shopping/add?start=${monday}`, {}).then(json);
    assert.equal(add.added_count, 3);
    assert.equal(db.prepare('SELECT COUNT(*) c FROM shopping_item').get().c, 3);
    add = await post(base, `/api/plan/shopping/add?start=${monday}`, {}).then(json);
    assert.equal(add.added_count, 0);
    assert.equal(add.skipped.length, 3);

    // Expiry hints: cheese expiring Thursday, used by a recipe not yet planned.
    const cheeseId = insertRecipeWithChildren(db, {
      title: 'Cheese toastie', servings: 1,
      ingredients: [{ raw_text: '50g cheddar', food_item_name: 'cheddar', quantity: 50, unit_ucum: 'g' }],
      steps: [{ text: 'Grill.' }]
    });
    const cheddar = db.prepare("SELECT id FROM food_item WHERE canonical_name = 'cheddar'").get();
    const today = loadWeek(db, monday).today;
    const expiry = addDays(today, 3);
    db.prepare(`INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, archived, expiry_date)
                VALUES (?, ?, 'fridge', 200, 'g', 'opened', 0, ?)`).run(randomUUID(), cheddar.id, expiry);
    const hints = expiringHints(db, weekStart(today));
    const cheeseHint = hints.find((h) => h.name === 'cheddar');
    assert.ok(cheeseHint, 'hint present');
    assert.equal(cheeseHint.suggested_date, addDays(expiry, -1));
    assert.equal(cheeseHint.recipes[0].id, cheeseId);

    // Move steak to Wednesday lunch with 2 servings; then delete it.
    res = await fetch(`${base}/api/plan/${steakEntryId}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan_date: addDays(monday, 2), slot: 'lunch', servings: 2 })
    });
    assert.equal(res.status, 200);
    const moved = await res.json();
    assert.equal(moved.days[2].entries[0].slot, 'lunch');
    assert.equal(moved.days[2].entries[0].servings, 2);
    assert.equal(moved.days[0].entries.length, 0);

    res = await fetch(`${base}/api/plan/${steakEntryId}`, { method: 'DELETE' });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).summary.meals_planned, 1);
    assert.equal((await fetch(`${base}/api/plan/${steakEntryId}`, { method: 'DELETE' })).status, 404);
  } finally {
    server.close();
  }
});

test('marking a planned meal cooked logs the cook, decrements pantry by planned servings, and links it', async () => {
  const { db, server, base } = await startApp();
  const { insertRecipeWithChildren } = await import('../lib/recipes_store.js');
  try {
    const recipeId = insertRecipeWithChildren(db, {
      title: 'Cooked plan pasta', servings: 2,
      ingredients: [{ raw_text: '200g pasta', food_item_name: 'pasta', quantity: 200, unit_ucum: 'g' }],
      steps: [{ text: 'Boil.' }]
    });
    const pasta = db.prepare("SELECT id FROM food_item WHERE canonical_name = 'pasta'").get();
    db.prepare(`INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, archived)
                VALUES (?, ?, 'pantry', 1000, 'g', 'unopened', 0)`).run(randomUUID(), pasta.id);

    const monday = weekStart('2026-09-30');
    // Plan for 4 servings = 2x the recipe -> 400 g pasta.
    const created = await post(base, '/api/plan', { plan_date: monday, slot: 'dinner', recipe_id: recipeId, servings: 4 }).then(json);

    let res = await post(base, `/api/plan/${created.id}/cooked`, { rating: 5 });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.cook_log_id);
    assert.equal(body.servings_made, 4);
    assert.equal(body.decremented[0].amount, 400);
    assert.equal(body.week.days[0].entries[0].cooked_log_id, body.cook_log_id);

    const remaining = db.prepare('SELECT quantity FROM inventory_batch WHERE food_item_id = ?').get(pasta.id).quantity;
    assert.equal(remaining, 600);
    const log = db.prepare('SELECT rating, servings_made FROM cook_log WHERE id = ?').get(body.cook_log_id);
    assert.equal(log.rating, 5);
    assert.equal(log.servings_made, 4);

    // Second mark is refused; unlink clears the link but keeps the cook log.
    assert.equal((await post(base, `/api/plan/${created.id}/cooked`, {})).status, 409);
    res = await fetch(`${base}/api/plan/${created.id}/cooked`, { method: 'DELETE' });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).days[0].entries[0].cooked_log_id, null);
    assert.equal(db.prepare('SELECT COUNT(*) c FROM cook_log').get().c, 1);
    assert.equal((await post(base, '/api/plan/nope/cooked', {})).status, 404);
  } finally {
    server.close();
  }
});
