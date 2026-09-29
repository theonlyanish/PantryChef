/**
 * Shopping List API routes
 * Grocery run optimizer: grouped by store section, one-tap bought
 */
import { randomUUID } from 'crypto';
import { Router } from 'express';
import { db } from '../db/index.js';
import { tierToDefaultLocation } from '../lib/pantry.js';
import { normalizeCanonical } from '../db/migrate_v2.js';

const router = Router();

const SECTION_MAP = {
  produce: ['lettuce', 'tomato', 'onion', 'garlic', 'pepper', 'carrot', 'celery', 'potato', 'broccoli', 'spinach', 'basil', 'cilantro', 'lemon', 'lime', 'apple', 'banana', 'avocado', 'ginger', 'mushroom', 'zucchini', 'cucumber', 'corn', 'bean', 'pea', 'herb', 'parsley', 'mint', 'thyme', 'rosemary', 'chilli', 'chili'],
  dairy: ['milk', 'cheese', 'butter', 'cream', 'yogurt', 'yoghurt', 'egg', 'sour cream', 'parmesan', 'mozzarella', 'cheddar'],
  meat: ['chicken', 'beef', 'pork', 'lamb', 'turkey', 'bacon', 'sausage', 'steak', 'mince', 'ground', 'thigh', 'breast', 'fish', 'salmon', 'tuna', 'shrimp', 'prawn'],
  pantry: ['oil', 'flour', 'sugar', 'salt', 'pepper', 'rice', 'pasta', 'noodle', 'sauce', 'soy', 'vinegar', 'spice', 'cumin', 'paprika', 'cinnamon', 'can', 'stock', 'broth', 'honey', 'mustard', 'ketchup', 'mayonnaise', 'bread crumb', 'cornstarch', 'baking'],
  frozen: ['frozen', 'ice cream', 'pizza'],
  bakery: ['bread', 'roll', 'bun', 'tortilla', 'pita', 'naan', 'wrap'],
  beverages: ['juice', 'soda', 'water', 'coffee', 'tea', 'wine', 'beer']
};

export function guessSection(name) {
  const lower = String(name || '').toLowerCase();
  for (const [section, keywords] of Object.entries(SECTION_MAP)) {
    if (keywords.some(kw => lower.includes(kw))) return section;
  }
  return 'other';
}

// GET /api/shopping - list all shopping items grouped by section
router.get('/', (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT si.*, fi.name AS food_item_name
      FROM shopping_item si
      LEFT JOIN food_item fi ON fi.id = si.food_item_id
      ORDER BY si.checked ASC, si.store_section ASC, si.name ASC
    `).all();

    const grouped = {};
    for (const row of rows) {
      const section = row.store_section || 'other';
      if (!grouped[section]) grouped[section] = [];
      grouped[section].push(row);
    }

    res.json({ items: rows, grouped });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/shopping - add item to shopping list
router.post('/', (req, res) => {
  try {
    const { name, quantity, unit_ucum, store_section, recipe_id } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: 'name is required' });

    const cleanName = String(name).trim();
    const canonical = normalizeCanonical(cleanName);
    const foodItem = db.prepare('SELECT id FROM food_item WHERE canonical_name = ?').get(canonical);
    const section = store_section || guessSection(cleanName);

    const id = randomUUID();
    db.prepare(`
      INSERT INTO shopping_item (id, food_item_id, name, quantity, unit_ucum, store_section, recipe_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(id, foodItem?.id || null, cleanName, quantity || null, unit_ucum || '{count}', section, recipe_id || null);

    res.status(201).json({ id, name: cleanName, store_section: section });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/shopping/from-recipe/:id - generate shopping list from recipe missing ingredients
router.post('/from-recipe/:id', (req, res) => {
  try {
    const recipe = db.prepare('SELECT id, title FROM recipe WHERE id = ?').get(req.params.id);
    if (!recipe) return res.status(404).json({ error: 'Recipe not found' });

    const ingredients = db.prepare(`
      SELECT ri.raw_text, ri.food_item_id, ri.quantity, ri.unit_ucum, fi.name AS food_item_name, fi.canonical_name
      FROM recipe_ingredient ri
      LEFT JOIN food_item fi ON fi.id = ri.food_item_id
      WHERE ri.recipe_id = ?
    `).all(req.params.id);

    const inventoryMap = new Map();
    const invRows = db.prepare(`
      SELECT fi.canonical_name, SUM(ib.quantity) as total
      FROM inventory_batch ib
      JOIN food_item fi ON fi.id = ib.food_item_id
      WHERE ib.archived = 0 AND ib.quantity > 0
      GROUP BY fi.canonical_name
    `).all();
    for (const row of invRows) {
      inventoryMap.set(row.canonical_name, row.total);
    }

    const added = [];
    for (const ing of ingredients) {
      const canonical = ing.canonical_name || normalizeCanonical(ing.food_item_name || ing.raw_text);
      if (inventoryMap.has(canonical) && inventoryMap.get(canonical) > 0) continue;

      const itemName = ing.food_item_name || ing.raw_text;
      const existing = db.prepare('SELECT id FROM shopping_item WHERE name = ? AND checked = 0').get(itemName);
      if (existing) continue;

      const id = randomUUID();
      const section = guessSection(itemName);
      db.prepare(`
        INSERT INTO shopping_item (id, food_item_id, name, quantity, unit_ucum, store_section, recipe_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run(id, ing.food_item_id || null, itemName, ing.quantity || null, ing.unit_ucum || '{count}', section, recipe.id);
      added.push({ id, name: itemName, store_section: section });
    }

    res.json({ recipe_title: recipe.title, added_count: added.length, items: added });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/shopping/:id - update item (toggle checked, change section, etc.)
router.patch('/:id', (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM shopping_item WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Item not found' });

    const { checked, store_section, quantity, name } = req.body;
    db.prepare(`
      UPDATE shopping_item
      SET checked = COALESCE(?, checked),
          store_section = COALESCE(?, store_section),
          quantity = COALESCE(?, quantity),
          name = COALESCE(?, name),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      checked != null ? (checked ? 1 : 0) : null,
      store_section ?? null,
      quantity ?? null,
      name ?? null,
      req.params.id
    );

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/shopping/:id/bought - mark as bought and add to inventory
router.post('/:id/bought', (req, res) => {
  try {
    const item = db.prepare('SELECT * FROM shopping_item WHERE id = ?').get(req.params.id);
    if (!item) return res.status(404).json({ error: 'Item not found' });

    db.prepare('UPDATE shopping_item SET checked = 1, updated_at = datetime(\'now\') WHERE id = ?').run(item.id);

    let foodItemId = item.food_item_id;
    if (!foodItemId) {
      const canonical = normalizeCanonical(item.name);
      const existing = db.prepare('SELECT id FROM food_item WHERE canonical_name = ?').get(canonical);
      if (existing) {
        foodItemId = existing.id;
      } else {
        foodItemId = randomUUID();
        db.prepare(`
          INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
        `).run(foodItemId, item.name, canonical, null, item.unit_ucum || '{count}', 'staple');
      }
    }

    const section = guessSection(item.name);
    const location = section === 'dairy' || section === 'meat' ? 'fridge'
      : section === 'frozen' ? 'freezer' : 'pantry';

    const batchId = randomUUID();
    db.prepare(`
      INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, source, archived, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'unopened', 'shopping_list', 0, datetime('now'), datetime('now'))
    `).run(batchId, foodItemId, location, item.quantity || 1, item.unit_ucum || '{count}');

    res.json({ ok: true, batch_id: batchId, food_item_id: foodItemId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/shopping/:id
router.delete('/:id', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM shopping_item WHERE id = ?').run(req.params.id);
    if (result.changes === 0) return res.status(404).json({ error: 'Item not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/shopping - clear all checked items
router.delete('/', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM shopping_item WHERE checked = 1').run();
    res.json({ ok: true, removed: result.changes });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
