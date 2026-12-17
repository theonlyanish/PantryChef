/**
 * Batch quick-add (receipt -> pantry):
 * 1. Adds all items in one transaction with source + purchase date
 * 2. Infers units when absent, respects explicit ones
 * 3. tick_shopping marks matching unchecked shopping lines bought without adding a second batch
 * 4. Validation: empty list, missing names; a bad row rolls back the whole batch
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'crypto';

async function startApp() {
  process.env.DATABASE_PATH = ':memory:';
  const { initDb } = await import('../db/index.js');
  const db = await initDb();
  const { default: express } = await import('express');
  const { default: pantryRouter } = await import('../routes/pantry.js');
  const app = express();
  app.use(express.json());
  app.use('/api/pantry', pantryRouter);
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  return { db, server, base: `http://127.0.0.1:${server.address().port}` };
}

const post = (base, body) => fetch(`${base}/api/pantry/quick-add/batch`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
});

test('batch quick-add stores source/purchase date, infers units and ticks the shopping list', async () => {
  const { db, server, base } = await startApp();
  try {
    // Two unchecked shopping lines, one checked already.
    const ins = db.prepare(`INSERT INTO shopping_item (id, name, quantity, unit_ucum, store_section, checked) VALUES (?, ?, ?, ?, 'other', ?)`);
    ins.run(randomUUID(), 'Milk', 1, 'l', 0);
    ins.run(randomUUID(), 'eggs', 12, '{count}', 0);
    ins.run(randomUUID(), 'butter', 1, '{count}', 1);

    const res = await post(base, {
      source: 'receipt_scan',
      purchase_date: '2026-09-30',
      tick_shopping: true,
      items: [
        { name: 'milk', quantity: 2, unit_ucum: 'l', location: 'fridge', expiry_date: '2026-10-07' },
        { name: 'Eggs', quantity: 12, unit_ucum: 'count' },
        { name: 'basmati rice' },               // unit inferred -> 500 g
        { name: 'butter', quantity: 1, unit_ucum: 'count' }
      ]
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.added_count, 4);
    assert.equal(body.ticked_count, 2, 'milk and eggs ticked; butter was already checked');
    assert.deepEqual(body.ticked.map((t) => t.name).sort(), ['Milk', 'eggs']);

    const rice = body.added.find((a) => a.name === 'basmati rice');
    assert.equal(rice.unit_ucum, 'g');
    assert.equal(rice.quantity, 500);
    const milk = body.added.find((a) => a.name === 'milk');
    assert.equal(milk.unit_ucum, 'l');
    assert.equal(milk.location, 'fridge');
    assert.equal(milk.expiry_date, '2026-10-07');

    const batches = db.prepare('SELECT source, purchase_date, last_purchased_date FROM inventory_batch').all();
    assert.equal(batches.length, 4, 'ticking did not create extra batches');
    assert.ok(batches.every((b) => b.source === 'receipt_scan' && b.purchase_date === '2026-09-30' && b.last_purchased_date === '2026-09-30'));
    assert.equal(db.prepare('SELECT COUNT(*) c FROM shopping_item WHERE checked = 0').get().c, 0);
  } finally {
    server.close();
  }
});

test('batch quick-add validates and rolls back atomically', async () => {
  const { db, server, base } = await startApp();
  try {
    // The in-memory DB is shared across tests in this file; count relative to the start.
    const count = () => db.prepare('SELECT COUNT(*) c FROM inventory_batch').get().c;
    const before = count();
    assert.equal((await post(base, { items: [] })).status, 400);
    let res = await post(base, { items: [{ name: 'ok' }, { name: '   ' }] });
    assert.equal(res.status, 400);
    assert.match((await res.json()).error, /positions 1/);
    assert.equal(count(), before, 'nothing written on validation failure');

    res = await post(base, { items: [{ name: 'flour' }, { name: 'sugar' }] });
    assert.equal(res.status, 201);
    assert.equal(count(), before + 2);
    const flour = db.prepare(`
      SELECT ib.source FROM inventory_batch ib JOIN food_item fi ON fi.id = ib.food_item_id WHERE fi.canonical_name = 'flour'
    `).get();
    assert.equal(flour.source, 'quick_add', 'source defaults to quick_add when not given');
  } finally {
    server.close();
  }
});
