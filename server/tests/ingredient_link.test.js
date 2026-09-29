/**
 * Unlinked ingredient tests:
 * 1. suggestLink resolves raw text to an existing food item, else a reference row
 * 2. autolink links what it can and reports the rest; linked rows now count in nutrition
 * 3. PATCH links one ingredient by a typed name and creates the food item
 * 4. link-suggestions merges food items and reference names; unlinked lists library-wide
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';
import { suggestLink, autolink, listUnlinked, searchLinkNames } from '../lib/ingredient_link.js';

async function startApp() {
  process.env.DATABASE_PATH = ':memory:';
  const { initDb } = await import('../db/index.js');
  const db = await initDb();
  const { default: express } = await import('express');
  const { default: recipesRouter } = await import('../routes/recipes.js');
  const app = express();
  app.use(express.json());
  app.use('/api/recipes', recipesRouter);
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  return { db, server, base: `http://127.0.0.1:${server.address().port}` };
}

function insertRecipeWithRawOnly(db, title, rawTexts) {
  const id = randomUUID();
  db.prepare("INSERT INTO recipe (id, title, servings, created_at, updated_at) VALUES (?, ?, 2, datetime('now'), datetime('now'))").run(id, title);
  rawTexts.forEach((raw, i) => {
    db.prepare(`INSERT INTO recipe_ingredient (id, recipe_id, position, raw_text, food_item_id, quantity, unit_ucum, optional)
                VALUES (?, ?, ?, ?, NULL, ?, ?, 0)`).run(randomUUID(), id, i + 1, raw.text, raw.qty ?? null, raw.unit ?? null);
  });
  return id;
}

const patch = (base, path, body) => fetch(base + path, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('suggestLink prefers existing food items, then reference rows', async () => {
  const { db, server } = await startApp();
  try {
    db.prepare("INSERT INTO food_item (id, name, canonical_name, tier, default_unit_ucum) VALUES (?, 'Free Range Eggs', 'free range eggs', 'staple', '{count}')").run(randomUUID());
    assert.deepEqual(suggestLink(db, '2 free range eggs'), { name: 'Free Range Eggs', source: 'food_item', matched: 'free range eggs' });
    assert.equal(suggestLink(db, '200g dried pasta').source, 'reference');
    assert.equal(suggestLink(db, '200g dried pasta').name, 'pasta');
    assert.equal(suggestLink(db, '1 tbsp olive oil').name, 'olive oil');
    assert.equal(suggestLink(db, '3 zorblax pods'), null);
    assert.equal(suggestLink(db, ''), null);
  } finally {
    server.close();
  }
});

test('autolink links resolvable rows and nutrition picks them up', async () => {
  const { db, server, base } = await startApp();
  try {
    const recipeId = insertRecipeWithRawOnly(db, 'Imported carbonara', [
      { text: '200g spaghetti', qty: 200, unit: 'g' },
      { text: '3 eggs, beaten', qty: 3, unit: '{count}' },
      { text: '1 jar zorblax', qty: 1, unit: '{count}' }
    ]);
    assert.equal(listUnlinked(db, recipeId).length, 3);

    const res = await fetch(`${base}/api/recipes/${recipeId}/ingredients/autolink`, { method: 'POST' });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.linked.length, 2);
    assert.deepEqual(body.linked.map((l) => l.name).sort(), ['egg', 'pasta']);
    assert.equal(body.unresolved.length, 1);
    assert.equal(body.unresolved[0].raw_text, '1 jar zorblax');
    assert.equal(listUnlinked(db, recipeId).length, 1);

    assert.equal(body.recipe.ingredients.filter((i) => i.food_item_id).length, 2);
    assert.equal(body.recipe.nutrition.counted_count, 2);
    // 200 g pasta (26 g) + 150 g egg (18.9 g) over 2 servings
    assert.equal(body.recipe.nutrition.per_serving.protein_g, 22.5);

    const again = await fetch(`${base}/api/recipes/${recipeId}/ingredients/autolink`, { method: 'POST' }).then((r) => r.json());
    assert.equal(again.linked.length, 0);
    assert.equal(again.unresolved.length, 1);
    assert.equal((await fetch(`${base}/api/recipes/nope/ingredients/autolink`, { method: 'POST' })).status, 404);
  } finally {
    server.close();
  }
});

test('PATCH links one ingredient by name; suggestions and unlinked listing work', async () => {
  const { db, server, base } = await startApp();
  try {
    const recipeId = insertRecipeWithRawOnly(db, 'Mystery bake', [{ text: '1 jar zorblax', qty: 1, unit: '{count}' }]);
    const ing = listUnlinked(db, recipeId)[0];

    assert.equal((await patch(base, `/api/recipes/${recipeId}/ingredients/${ing.id}`, { food_item_name: '' })).status, 400);
    const res = await patch(base, `/api/recipes/${recipeId}/ingredients/${ing.id}`, { food_item_name: 'Tomato Passata' });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.food_item_id);
    assert.equal(db.prepare("SELECT name FROM food_item WHERE canonical_name = 'tomato passata'").get().name, 'Tomato Passata');
    assert.equal(body.recipe.ingredients[0].food_item_name, 'Tomato Passata');
    assert.equal(listUnlinked(db, recipeId).length, 0);
    assert.equal((await patch(base, `/api/recipes/${recipeId}/ingredients/${randomUUID()}`, { food_item_name: 'x' })).status, 404);

    const sugg = searchLinkNames(db, 'tomato');
    assert.equal(sugg[0].name, 'Tomato Passata');
    assert.ok(sugg.some((s) => s.source === 'reference' && s.name === 'tomato'));
    const viaRoute = await fetch(`${base}/api/recipes/link-suggestions?q=tomato`).then((r) => r.json());
    assert.equal(viaRoute.results[0].name, 'Tomato Passata');

    insertRecipeWithRawOnly(db, 'Another', [{ text: 'a pinch of frobnicate' }]);
    const unlinked = await fetch(`${base}/api/recipes/unlinked`).then((r) => r.json());
    assert.ok(unlinked.count >= 1);
    assert.ok(unlinked.items.some((i) => i.recipe_title === 'Another'));
  } finally {
    server.close();
  }
});
