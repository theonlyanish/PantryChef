import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runV2Migration } from '../db/migrate_v2.js';

function setupDbWithSchema() {
  const db = new DatabaseSync(':memory:');
  const schema = readFileSync(resolve(process.cwd(), 'db', 'schema.sql'), 'utf8');
  db.exec(schema);
  return db;
}

test('migrate_v2 migrates legacy pantry and recipes once', () => {
  const db = setupDbWithSchema();

  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      description TEXT
    );
    CREATE TABLE IF NOT EXISTS pantry_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category_id INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'in_stock',
      quantity_level TEXT,
      expiry_date TEXT,
      notes TEXT,
      last_purchased_at TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS recipes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      estimated_minutes INTEGER,
      difficulty TEXT,
      servings INTEGER DEFAULT 2,
      cuisine TEXT,
      ingredients_json TEXT NOT NULL,
      instructions_json TEXT NOT NULL,
      source TEXT,
      is_favorite INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);

  db.prepare('INSERT INTO categories (id, name, description) VALUES (?, ?, ?)')
    .run(2, 'fridge_regulars', 'fridge');
  db.prepare(`
    INSERT INTO pantry_items (id, name, category_id, status, quantity_level, expiry_date, notes, last_purchased_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(1, 'Milk', 2, 'in_stock', 'some', '2030-01-01', 'legacy', '2026-03-01');

  db.prepare(`
    INSERT INTO recipes (id, title, description, estimated_minutes, difficulty, servings, ingredients_json, instructions_json, source, is_favorite)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    10,
    'Legacy Omelette',
    'classic',
    15,
    'weeknight_easy',
    2,
    JSON.stringify([{ name: 'Milk', quantity: 100, unit: 'ml' }]),
    JSON.stringify(['Whisk', 'Cook']),
    'manual',
    1
  );

  runV2Migration(db);

  const foodCount = db.prepare('SELECT COUNT(*) AS c FROM food_item').get().c;
  const batchCount = db.prepare('SELECT COUNT(*) AS c FROM inventory_batch').get().c;
  const recipeCount = db.prepare('SELECT COUNT(*) AS c FROM recipe').get().c;
  const ingredientCount = db.prepare('SELECT COUNT(*) AS c FROM recipe_ingredient').get().c;
  const stepCount = db.prepare('SELECT COUNT(*) AS c FROM recipe_step').get().c;
  assert.equal(foodCount >= 1, true);
  assert.equal(batchCount, 1);
  assert.equal(recipeCount, 1);
  assert.equal(ingredientCount, 1);
  assert.equal(stepCount, 2);

  runV2Migration(db);
  const recipeCount2 = db.prepare('SELECT COUNT(*) AS c FROM recipe').get().c;
  const batchCount2 = db.prepare('SELECT COUNT(*) AS c FROM inventory_batch').get().c;
  assert.equal(recipeCount2, recipeCount);
  assert.equal(batchCount2, batchCount);
});
