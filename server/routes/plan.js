/**
 * Weekly meal plan routes.
 *
 * GET    /api/plan?start=YYYY-MM-DD        week (Monday-aligned) with nutrition, cookability, hints
 * POST   /api/plan                          { plan_date, slot, recipe_id, servings?, notes? }
 * PATCH  /api/plan/:id                      { plan_date?, slot?, servings?, notes? }
 * DELETE /api/plan/:id
 * GET    /api/plan/shopping?start=          shortfall for the week vs pantry
 * POST   /api/plan/shopping/add?start=      push the shortfall onto the shopping list
 */
import { randomUUID } from 'crypto';
import { Router } from 'express';
import { db } from '../db/index.js';
import { loadWeek, computeShortfall, expiringHints, SLOTS, isValidDate } from '../lib/plan.js';
import { guessSection } from './shopping.js';

const router = Router();

router.get('/', (req, res) => {
  try {
    const week = loadWeek(db, req.query.start);
    week.hints = expiringHints(db, week.start);
    res.json(week);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', (req, res) => {
  try {
    const { plan_date, slot = 'dinner', recipe_id, servings = null, notes = null } = req.body || {};
    if (!isValidDate(plan_date)) return res.status(400).json({ error: 'plan_date must be YYYY-MM-DD' });
    if (!SLOTS.includes(slot)) return res.status(400).json({ error: `slot must be one of ${SLOTS.join(', ')}` });
    const recipe = db.prepare('SELECT id, servings FROM recipe WHERE id = ?').get(recipe_id);
    if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
    const s = servings == null || servings === '' ? recipe.servings : Number(servings);
    if (s != null && (!Number.isFinite(s) || s <= 0)) return res.status(400).json({ error: 'servings must be a positive number' });

    const id = randomUUID();
    db.prepare(`
      INSERT INTO meal_plan_entry (id, plan_date, slot, recipe_id, servings, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(id, plan_date, slot, recipe.id, s, notes);
    res.status(201).json({ id, ...loadWeek(db, plan_date) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.patch('/:id', (req, res) => {
  try {
    const existing = db.prepare('SELECT * FROM meal_plan_entry WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Plan entry not found' });
    const body = req.body || {};
    const plan_date = body.plan_date ?? existing.plan_date;
    const slot = body.slot ?? existing.slot;
    const servings = body.servings === undefined ? existing.servings : (body.servings === null || body.servings === '' ? null : Number(body.servings));
    const notes = body.notes === undefined ? existing.notes : body.notes;
    if (!isValidDate(plan_date)) return res.status(400).json({ error: 'plan_date must be YYYY-MM-DD' });
    if (!SLOTS.includes(slot)) return res.status(400).json({ error: `slot must be one of ${SLOTS.join(', ')}` });
    if (servings != null && (!Number.isFinite(servings) || servings <= 0)) return res.status(400).json({ error: 'servings must be a positive number' });

    db.prepare(`
      UPDATE meal_plan_entry SET plan_date = ?, slot = ?, servings = ?, notes = ?, updated_at = datetime('now') WHERE id = ?
    `).run(plan_date, slot, servings, notes, existing.id);
    res.json({ id: existing.id, ...loadWeek(db, plan_date) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', (req, res) => {
  try {
    const existing = db.prepare('SELECT id, plan_date FROM meal_plan_entry WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Plan entry not found' });
    db.prepare('DELETE FROM meal_plan_entry WHERE id = ?').run(existing.id);
    res.json({ deleted: true, ...loadWeek(db, existing.plan_date) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/shopping', (req, res) => {
  try {
    res.json(computeShortfall(db, req.query.start));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/shopping/add', (req, res) => {
  try {
    const shortfall = computeShortfall(db, req.query.start || req.body?.start);
    const existingStmt = db.prepare('SELECT id FROM shopping_item WHERE lower(name) = lower(?) AND checked = 0');
    const insert = db.prepare(`
      INSERT INTO shopping_item (id, food_item_id, name, quantity, unit_ucum, store_section, recipe_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, datetime('now'), datetime('now'))
    `);
    const added = [];
    const skipped = [];
    for (const item of shortfall.items) {
      if (existingStmt.get(item.name)) { skipped.push(item.name); continue; }
      const id = randomUUID();
      insert.run(id, item.food_item_id, item.name, item.short, item.unit_ucum, guessSection(item.name));
      added.push({ id, name: item.name, quantity: item.short, unit_ucum: item.unit_ucum });
    }
    res.json({ added_count: added.length, added, skipped, week: { start: shortfall.start, end: shortfall.end } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
