/**
 * Quick-win regression tests:
 * 1. Cookability results carry estimated_minutes / difficulty / servings
 * 2. Quick-add infers a natural unit + pack quantity when none is given,
 *    but respects explicit unit/quantity
 * 3. Backup: download returns a valid SQLite snapshot; restore rejects junk
 *    and non-PantryChef databases; validateSqliteFile accepts a real snapshot
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { DatabaseSync } from 'node:sqlite';

async function startApp() {
  process.env.DATABASE_PATH = ':memory:';
  const { initDb } = await import('../db/index.js');
  const db = await initDb();
  const { default: express } = await import('express');
  const { default: pantryRouter } = await import('../routes/pantry.js');
  const { default: generateRouter } = await import('../routes/generate.js');
  const { default: backupRouter } = await import('../routes/backup.js');
  const app = express();
  app.use(express.json());
  app.use('/api/pantry', pantryRouter);
  app.use('/api/generate', generateRouter);
  app.use('/api/backup/restore', express.raw({ type: '*/*', limit: '50mb' }));
  app.use('/api/backup', backupRouter);
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  return { db, server, base: `http://127.0.0.1:${server.address().port}` };
}

test('cookable-now carries time, difficulty and servings', async () => {
  const { db, server, base } = await startApp();
  const { insertRecipeWithChildren } = await import('../lib/recipes_store.js');
  try {
    insertRecipeWithChildren(db, {
      title: 'Timed toast',
      servings: 2,
      difficulty: 'easy',
      prep_time_seconds: 120,
      cook_time_seconds: 180,
      ingredients: [{ raw_text: '2 slices bread', food_item_name: 'bread', quantity: 2, unit_ucum: '{count}' }],
      steps: [{ text: 'Toast.' }]
    });
    const body = await fetch(`${base}/api/generate/cookable-now`).then((r) => r.json());
    const toast = body.recipes.find((r) => r.recipe_title === 'Timed toast');
    assert.ok(toast, 'recipe listed');
    assert.equal(toast.estimated_minutes, 5);
    assert.equal(toast.difficulty, 'easy');
    assert.equal(toast.servings, 2);
  } finally {
    server.close();
  }
});

test('quick-add infers natural units and respects explicit ones', async () => {
  const { server, base } = await startApp();
  const post = (body) => fetch(`${base}/api/pantry/quick-add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then((r) => r.json());
  try {
    const rice = await post({ name: 'basmati rice' });
    assert.equal(rice.unit_ucum, 'g');
    assert.equal(rice.quantity, 500);
    assert.equal(rice.unit_inferred, true);

    const milk = await post({ name: 'milk' });
    assert.equal(milk.unit_ucum, 'ml');
    assert.equal(milk.quantity, 1000);

    const eggs = await post({ name: 'eggs' });
    assert.equal(eggs.unit_ucum, '{count}');
    assert.equal(eggs.quantity, 1);

    const mystery = await post({ name: 'grandma secret blend' });
    assert.equal(mystery.unit_ucum, '{count}');
    assert.equal(mystery.unit_inferred, false);

    // Explicit unit wins, and an explicit unit without quantity means 1.
    const explicit = await post({ name: 'jasmine rice', unit_ucum: 'count' });
    assert.equal(explicit.unit_ucum, '{count}');
    assert.equal(explicit.quantity, 1);

    // Explicit quantity with inferred unit.
    const flour = await post({ name: 'plain flour', quantity: 2000 });
    assert.equal(flour.unit_ucum, 'g');
    assert.equal(flour.quantity, 2000);
  } finally {
    server.close();
  }
});

test('backup download yields a valid snapshot; restore validates input', async () => {
  const { server, base } = await startApp();
  const { validateSqliteFile } = await import('../routes/backup.js');
  const tmp = join(tmpdir(), `pantry-test-${process.pid}-${Date.now()}.sqlite`);
  try {
    const res = await fetch(`${base}/api/backup/download`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-disposition') || '', /pantry-\d{8}-\d{6}\.sqlite/);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.equal(bytes.subarray(0, 15).toString('utf8'), 'SQLite format 3');
    writeFileSync(tmp, bytes);

    const check = validateSqliteFile(tmp);
    assert.equal(check.ok, true, check.error);
    assert.ok(check.stats.recipes >= 0);

    // The snapshot is a real database with the seed inside it.
    const probe = new DatabaseSync(tmp, { readOnly: true });
    assert.ok(probe.prepare('SELECT COUNT(*) c FROM nutrition_ref').get().c > 200);
    probe.close();

    // Listing shows the snapshot we just created.
    const list = await fetch(`${base}/api/backup`).then((r) => r.json());
    assert.ok(list.snapshots.length >= 1);

    // Restore rejects junk...
    let bad = await fetch(`${base}/api/backup/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: Buffer.alloc(4096, 1)
    });
    assert.equal(bad.status, 400);

    // ...and a valid SQLite file that is not a PantryChef database.
    const foreign = new DatabaseSync(tmp + '.foreign');
    foreign.exec('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)');
    foreign.close();
    const foreignCheck = validateSqliteFile(tmp + '.foreign');
    assert.equal(foreignCheck.ok, false);
    assert.match(foreignCheck.error, /missing tables/);

    // In-memory test DB cannot be restored into; route says so rather than crashing.
    bad = await fetch(`${base}/api/backup/restore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: readFileSync(tmp)
    });
    assert.equal(bad.status, 400);
  } finally {
    server.close();
    rmSync(tmp, { force: true });
    rmSync(tmp + '.foreign', { force: true });
  }
});
