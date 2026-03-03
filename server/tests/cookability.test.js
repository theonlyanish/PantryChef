import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { computeCookabilityForRecipe } from '../lib/cookability.js';

function setupDb() {
  const db = new DatabaseSync(':memory:');
  const schema = readFileSync(resolve(process.cwd(), 'db', 'schema.sql'), 'utf8');
  db.exec(schema);
  return db;
}

test('cookability returns full coverage for available ingredients', () => {
  const db = setupDb();
  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run('food-milk', 'Milk', 'milk', 'dairy', 'ml', 'fridge');

  db.prepare(`
    INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, archived, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
  `).run('batch-milk', 'food-milk', 'fridge', 500, 'ml', 'opened');

  db.prepare(`
    INSERT INTO recipe (id, title, servings, difficulty, created_at, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run('recipe-1', 'Milk Drink', 1, 'easy');

  db.prepare(`
    INSERT INTO recipe_ingredient (id, recipe_id, position, raw_text, food_item_id, quantity, unit_ucum, optional)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ing-1', 'recipe-1', 1, '250 ml milk', 'food-milk', 250, 'ml', 0);

  const result = computeCookabilityForRecipe(db, 'recipe-1');
  assert.equal(result.coverage_percent, 100);
  assert.equal(result.missing_ingredients.length, 0);
  assert.equal(result.final_score >= 100, true);
});

test('cookability returns missing ingredient list for partial coverage', () => {
  const db = setupDb();
  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run('food-rice', 'Rice', 'rice', 'grain', 'g', 'staple');

  db.prepare(`
    INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, archived, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
  `).run('batch-rice', 'food-rice', 'pantry', 200, 'g', 'unopened');

  db.prepare(`
    INSERT INTO recipe (id, title, servings, difficulty, created_at, updated_at)
    VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run('recipe-2', 'Rice and Eggs', 2, 'medium');

  db.prepare(`
    INSERT INTO recipe_ingredient (id, recipe_id, position, raw_text, food_item_id, quantity, unit_ucum, optional)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ing-2-1', 'recipe-2', 1, '150 g rice', 'food-rice', 150, 'g', 0);
  db.prepare(`
    INSERT INTO recipe_ingredient (id, recipe_id, position, raw_text, food_item_id, quantity, unit_ucum, optional)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run('ing-2-2', 'recipe-2', 2, '2 eggs', null, 2, '{count}', 0);

  const result = computeCookabilityForRecipe(db, 'recipe-2');
  assert.equal(result.coverage_percent < 100, true);
  assert.equal(result.missing_ingredients.length, 1);
});
