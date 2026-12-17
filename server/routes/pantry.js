/**
 * Pantry & Inventory API routes
 * PRD v2 Phase 2: batch-aware pantry with quick-add and expiry intelligence
 */
import { randomUUID } from 'crypto';
import { Router } from 'express';
import { db, runInTransaction } from '../db/index.js';
import {
  amountToQuantityLevel,
  categoryIdToTier,
  daysUntil,
  deriveStockStatus,
  expiryUrgency,
  quantityLevelToAmount,
  tierToCategoryName,
  tierToDefaultLocation
} from '../lib/pantry.js';
import { normalizeCanonical } from '../db/migrate_v2.js';
import { normalizeUcum } from '../lib/ucum.js';
import { inferDefaultUnit } from '../lib/nutrition.js';

const TIERS_ALLOWED = ['staple', 'fridge', 'occasional', 'rare'];

const router = Router();

router.use((req, res, next) => {
  console.log('[PantryRoute] REQUEST', {
    method: req.method,
    path: req.originalUrl,
    query: req.query,
    body: req.body
  });
  next();
});

const CATEGORY_ROWS = [
  { id: 1, name: 'pantry_staples', description: 'Always on hand pantry items' },
  { id: 2, name: 'fridge_regulars', description: 'Common refrigerated items' },
  { id: 3, name: 'occasional_buys', description: 'Occasional market items' },
  { id: 4, name: 'rare_special', description: 'Rare or specialty ingredients' }
];

function ensureFoodItem(name, tier = 'staple', notes = null, defaultUnit = '{count}') {
  const canonical = normalizeCanonical(name);
  const existing = db.prepare('SELECT id FROM food_item WHERE canonical_name = ?').get(canonical);
  if (existing?.id) {
    console.log('[PantryRoute] ensureFoodItem existing', { name, canonical, id: existing.id });
    if (notes) {
      db.prepare('UPDATE food_item SET notes = COALESCE(?, notes), updated_at = datetime(\'now\') WHERE id = ?')
        .run(notes, existing.id);
    }
    return existing.id;
  }

  const id = randomUUID();
  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(id, name, canonical, tierToCategoryName(tier), normalizeUcum(defaultUnit), tier, notes);
  console.log('[PantryRoute] ensureFoodItem created', { name, canonical, id, tier, defaultUnit });
  return id;
}

function serializeItemRow(row) {
  const totalQuantity = Number(row.total_quantity || 0);
  const status = deriveStockStatus(totalQuantity);
  const quantityLevel = amountToQuantityLevel(totalQuantity);
  const days = daysUntil(row.nearest_expiry);
  return {
    id: row.id,
    name: row.name,
    tier: row.tier,
    status,
    quantity_level: quantityLevel,
    total_quantity: totalQuantity,
    unit_ucum: row.unit_ucum || '{count}',
    category_name: tierToCategoryName(row.tier),
    expiry_date: row.nearest_expiry || null,
    expiry_days: days,
    expiry_urgency: expiryUrgency(days),
    notes: row.notes,
    updated_at: row.updated_at
  };
}

// GET /api/pantry/items - backward-compatible inventory list
router.get('/items', (req, res) => {
  try {
    const { status, category } = req.query;
    const rows = db.prepare(`
      SELECT
        fi.id,
        fi.name,
        fi.tier,
        fi.notes,
        fi.updated_at,
        SUM(CASE WHEN ib.archived = 0 THEN ib.quantity ELSE 0 END) AS total_quantity,
        MAX(CASE WHEN ib.archived = 0 THEN ib.unit_ucum ELSE NULL END) AS unit_ucum,
        MIN(CASE WHEN ib.archived = 0 AND ib.expiry_date IS NOT NULL THEN ib.expiry_date END) AS nearest_expiry
      FROM food_item fi
      LEFT JOIN inventory_batch ib ON ib.food_item_id = fi.id
      GROUP BY fi.id
      ORDER BY fi.updated_at DESC
    `).all();

    let items = rows.map(serializeItemRow);
    if (status) items = items.filter((item) => item.status === status);
    if (category) {
      const categoryTier = categoryIdToTier(Number(category));
      items = items.filter((item) => item.tier === categoryTier);
    }

    console.log('[PantryRoute] items response', { count: items.length });
    res.json(items);
  } catch (err) {
    console.error('[PantryRoute] items error', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pantry/items - backward-compatible add
router.post('/items', (req, res) => {
  try {
    const {
      name,
      category_id = 1,
      status = 'in_stock',
      quantity_level = 'some',
      expiry_date = null,
      notes = null
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ error: 'name is required' });
    }

    const tier = categoryIdToTier(category_id);
    const location = tierToDefaultLocation(tier);
    const foodItemId = ensureFoodItem(String(name).trim(), tier, notes);
    const quantity = quantityLevelToAmount(quantity_level, status);

    db.prepare(`
      INSERT INTO inventory_batch (
        id, food_item_id, location, sub_location, quantity, unit_ucum, state,
        purchase_date, expiry_date, expiry_confidence, last_purchased_date, source, archived, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `).run(
      randomUUID(),
      foodItemId,
      location,
      null,
      quantity,
      '{count}',
      status === 'running_low' ? 'opened' : 'unopened',
      null,
      expiry_date,
      expiry_date ? 80 : 0,
      null,
      'manual',
      0
    );

    res.status(201).json({ id: foodItemId, name, status });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/pantry/items/:id - backward-compatible update
router.patch('/items/:id', (req, res) => {
  try {
    const { id } = req.params;
    const { status, quantity_level, expiry_date, notes, tier } = req.body;

    const item = db.prepare('SELECT id FROM food_item WHERE id = ?').get(id);
    if (!item) return res.status(404).json({ error: 'Item not found' });

    db.prepare(`
      UPDATE food_item
      SET notes = COALESCE(?, notes),
          tier = COALESCE(?, tier),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(notes ?? null, tier ?? null, id);

    const latestBatch = db.prepare(`
      SELECT id, quantity
      FROM inventory_batch
      WHERE food_item_id = ? AND archived = 0
      ORDER BY updated_at DESC, created_at DESC
      LIMIT 1
    `).get(id);

    if (!latestBatch) {
      db.prepare(`
        INSERT INTO inventory_batch (
          id, food_item_id, location, sub_location, quantity, unit_ucum, state, expiry_date,
          expiry_confidence, source, archived, created_at, updated_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
      `).run(
        randomUUID(),
        id,
        tierToDefaultLocation(tier || 'staple'),
        null,
        quantityLevelToAmount(quantity_level || 'some', status || 'in_stock'),
        '{count}',
        status === 'running_low' ? 'opened' : 'unopened',
        expiry_date || null,
        expiry_date ? 80 : 0,
        'manual',
        0
      );
    } else {
      let nextQuantity = latestBatch.quantity;
      if (status === 'out_of_stock') {
        nextQuantity = 0;
      } else if (quantity_level) {
        nextQuantity = quantityLevelToAmount(quantity_level, status || 'in_stock');
      }

      // Only touch expiry_date when the field is present in the request body;
      // an explicit null still clears it, but omitting it preserves the stored value.
      const hasExpiry = Object.prototype.hasOwnProperty.call(req.body, 'expiry_date');
      db.prepare(`
        UPDATE inventory_batch
        SET quantity = ?,
            state = COALESCE(?, state),
            expiry_date = CASE WHEN ? THEN ? ELSE expiry_date END,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(
        nextQuantity,
        status === 'running_low' ? 'opened' : null,
        hasExpiry ? 1 : 0,
        expiry_date ?? null,
        latestBatch.id
      );
    }

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/pantry/items/:id - archive all batches
router.delete('/items/:id', (req, res) => {
  try {
    const result = db.prepare(`
      UPDATE inventory_batch
      SET archived = 1, updated_at = datetime('now')
      WHERE food_item_id = ?
    `).run(req.params.id);
    if (result.changes === 0) return res.status(404).json({ error: 'Item not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/pantry/categories
router.get('/categories', (req, res) => {
  res.json(CATEGORY_ROWS);
});

// GET /api/pantry/batches
router.get('/batches', (req, res) => {
  try {
    const { location, food_item_id } = req.query;
    let sql = `
      SELECT
        ib.*,
        fi.name AS food_item_name,
        fi.tier
      FROM inventory_batch ib
      JOIN food_item fi ON fi.id = ib.food_item_id
      WHERE ib.archived = 0
    `;
    const params = [];

    if (location) {
      sql += ' AND ib.location = ?';
      params.push(location);
    }
    if (food_item_id) {
      sql += ' AND ib.food_item_id = ?';
      params.push(food_item_id);
    }

    sql += ' ORDER BY ib.expiry_date IS NULL, ib.expiry_date ASC, ib.updated_at DESC';
    const rows = db.prepare(sql).all(...params);
    const response = rows.map((row) => {
      const days = daysUntil(row.expiry_date);
      return {
        ...row,
        expiry_days: days,
        expiry_urgency: expiryUrgency(days)
      };
    });
    console.log('[PantryRoute] batches response', { count: response.length });
    res.json(response);
  } catch (err) {
    console.error('[PantryRoute] batches error', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pantry/batches
router.post('/batches', (req, res) => {
  try {
    const {
      food_item_id,
      food_item_name,
      tier = 'staple',
      location,
      sub_location = null,
      quantity = 1,
      unit_ucum = '{count}',
      state = 'unopened',
      purchase_date = null,
      expiry_date = null,
      expiry_confidence = 100,
      source = 'manual',
      notes = null
    } = req.body;

    const foodItemId = food_item_id || ensureFoodItem(food_item_name, tier, notes);
    if (!foodItemId) {
      return res.status(400).json({ error: 'food_item_id or food_item_name is required' });
    }

    const id = randomUUID();
    db.prepare(`
      INSERT INTO inventory_batch (
        id, food_item_id, location, sub_location, quantity, unit_ucum, state,
        purchase_date, expiry_date, expiry_confidence, last_purchased_date, source, archived, created_at, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
    `).run(
      id,
      foodItemId,
      location || tierToDefaultLocation(tier),
      sub_location,
      Number(quantity) || 1,
      normalizeUcum(unit_ucum),
      state,
      purchase_date,
      expiry_date,
      Number(expiry_confidence) || 100,
      purchase_date,
      source
    );

    res.status(201).json({ id, food_item_id: foodItemId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/pantry/batches/:id
router.patch('/batches/:id', (req, res) => {
  try {
    const existing = db.prepare('SELECT id FROM inventory_batch WHERE id = ?').get(req.params.id);
    if (!existing) return res.status(404).json({ error: 'Batch not found' });

    const {
      location,
      sub_location,
      quantity,
      unit_ucum,
      state,
      purchase_date,
      expiry_date,
      expiry_confidence,
      archived
    } = req.body;

    // Only touch expiry_date when the field is present in the request body;
    // an explicit null still clears it, but omitting it preserves the stored value.
    const hasExpiry = Object.prototype.hasOwnProperty.call(req.body, 'expiry_date');
    db.prepare(`
      UPDATE inventory_batch
      SET location = COALESCE(?, location),
          sub_location = COALESCE(?, sub_location),
          quantity = COALESCE(?, quantity),
          unit_ucum = COALESCE(?, unit_ucum),
          state = COALESCE(?, state),
          purchase_date = COALESCE(?, purchase_date),
          expiry_date = CASE WHEN ? THEN ? ELSE expiry_date END,
          expiry_confidence = COALESCE(?, expiry_confidence),
          archived = COALESCE(?, archived),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      location ?? null,
      sub_location ?? null,
      quantity != null ? Number(quantity) : null,
      unit_ucum ? normalizeUcum(unit_ucum) : null,
      state ?? null,
      purchase_date ?? null,
      hasExpiry ? 1 : 0,
      expiry_date ?? null,
      expiry_confidence != null ? Number(expiry_confidence) : null,
      archived != null ? (archived ? 1 : 0) : null,
      req.params.id
    );

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pantry/quick-add
router.post('/quick-add', (req, res) => {
  try {
    const {
      name,
      tier = 'staple',
      location,
      expiry_date = null
    } = req.body;

    if (!name || !String(name).trim()) {
      console.warn('[PantryRoute] quick-add validation failed: missing name');
      return res.status(400).json({ error: 'name is required' });
    }

    // Fast capture: when the client sends no unit, pick how the item is
    // naturally measured (eggs -> count, rice -> g, milk -> ml) so cookability
    // does not later treat "3 count of rice" as a unit mismatch. An explicit
    // unit or quantity from the client always wins.
    const inferred = inferDefaultUnit(db, String(name).trim());
    const unitProvided = req.body.unit_ucum != null && String(req.body.unit_ucum).trim() !== '';
    const quantityProvided = req.body.quantity != null && req.body.quantity !== '';
    const unit_ucum = unitProvided ? req.body.unit_ucum : inferred.unit_ucum;
    const quantity = quantityProvided
      ? req.body.quantity
      : (unitProvided ? 1 : inferred.default_quantity);

    const foodItemId = ensureFoodItem(String(name).trim(), tier, null, unit_ucum);
    const batchId = randomUUID();
    db.prepare(`
      INSERT INTO inventory_batch (
        id, food_item_id, location, sub_location, quantity, unit_ucum, state,
        purchase_date, expiry_date, expiry_confidence, source, archived, created_at, updated_at
      )
      VALUES (?, ?, ?, NULL, ?, ?, 'unopened', NULL, ?, ?, 'quick_add', 0, datetime('now'), datetime('now'))
    `).run(
      batchId,
      foodItemId,
      location || tierToDefaultLocation(tier),
      Number(quantity) || 1,
      normalizeUcum(unit_ucum),
      expiry_date,
      expiry_date ? 85 : 0
    );

    console.log('[PantryRoute] quick-add inserted', {
      batchId,
      foodItemId,
      name: String(name).trim(),
      tier,
      location: location || tierToDefaultLocation(tier),
      quantity: Number(quantity) || 1,
      unit_ucum: normalizeUcum(unit_ucum),
      expiry_date
    });
    res.status(201).json({
      id: batchId,
      food_item_id: foodItemId,
      quantity: Number(quantity) || 1,
      unit_ucum: normalizeUcum(unit_ucum),
      unit_inferred: !unitProvided && inferred.source === 'reference'
    });
  } catch (err) {
    console.error('[PantryRoute] quick-add error', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/pantry/quick-add/batch - add several items in one transaction
// Body: { items: [{ name, tier?, location?, quantity?, unit_ucum?, expiry_date? }],
//         source?: 'receipt_scan' | 'vision_scan' | 'quick_add', purchase_date?: 'YYYY-MM-DD',
//         tick_shopping?: boolean }
// With tick_shopping, unchecked shopping-list lines whose name (or food item) matches an
// added item are marked bought WITHOUT creating a second batch.
router.post('/quick-add/batch', (req, res) => {
  try {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length) return res.status(400).json({ error: 'items must be a non-empty array' });
    if (items.length > 200) return res.status(400).json({ error: 'at most 200 items per batch' });
    const source = ['receipt_scan', 'vision_scan', 'quick_add', 'manual'].includes(body.source) ? body.source : 'quick_add';
    const purchaseDate = body.purchase_date && /^\d{4}-\d{2}-\d{2}$/.test(body.purchase_date) ? body.purchase_date : null;
    const tickShopping = Boolean(body.tick_shopping);

    const invalid = items.map((it, i) => (!it || !String(it.name || '').trim() ? i : -1)).filter((i) => i >= 0);
    if (invalid.length) return res.status(400).json({ error: `items at positions ${invalid.join(', ')} are missing a name` });

    const insertBatch = db.prepare(`
      INSERT INTO inventory_batch (
        id, food_item_id, location, sub_location, quantity, unit_ucum, state,
        purchase_date, expiry_date, expiry_confidence, last_purchased_date, source, archived, created_at, updated_at
      )
      VALUES (?, ?, ?, NULL, ?, ?, 'unopened', ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
    `);
    const findShopping = db.prepare(`
      SELECT id, name FROM shopping_item
      WHERE checked = 0 AND (food_item_id = ? OR lower(name) = lower(?))
    `);
    const tick = db.prepare("UPDATE shopping_item SET checked = 1, updated_at = datetime('now') WHERE id = ?");

    const result = runInTransaction(db, () => {
      const added = [];
      const ticked = [];
      for (const it of items) {
        const name = String(it.name).trim();
        const tier = TIERS_ALLOWED.includes(it.tier) ? it.tier : 'staple';
        const inferred = inferDefaultUnit(db, name);
        const unitProvided = it.unit_ucum != null && String(it.unit_ucum).trim() !== '';
        const quantityProvided = it.quantity != null && it.quantity !== '';
        const unit = unitProvided ? it.unit_ucum : inferred.unit_ucum;
        const quantity = quantityProvided ? Number(it.quantity) || 1 : (unitProvided ? 1 : inferred.default_quantity);
        const location = ['pantry', 'fridge', 'freezer'].includes(it.location) ? it.location : tierToDefaultLocation(tier);
        const expiry = it.expiry_date && /^\d{4}-\d{2}-\d{2}$/.test(it.expiry_date) ? it.expiry_date : null;

        const foodItemId = ensureFoodItem(name, tier, null, unit);
        const batchId = randomUUID();
        insertBatch.run(
          batchId, foodItemId, location, quantity, normalizeUcum(unit),
          purchaseDate, expiry, expiry ? 85 : 0, purchaseDate, source
        );
        added.push({ id: batchId, food_item_id: foodItemId, name, quantity, unit_ucum: normalizeUcum(unit), location, expiry_date: expiry });

        if (tickShopping) {
          for (const row of findShopping.all(foodItemId, name)) {
            tick.run(row.id);
            ticked.push({ id: row.id, name: row.name });
          }
        }
      }
      return { added, ticked };
    });

    res.status(201).json({ added_count: result.added.length, ticked_count: result.ticked.length, ...result });
  } catch (err) {
    console.error('[PantryRoute] quick-add batch error', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/pantry/suggest?q=... - autosuggest food item names
router.get('/suggest', (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 1) return res.json([]);

    const rows = db.prepare(`
      SELECT DISTINCT fi.id, fi.name, fi.canonical_name, fi.tier,
        CASE
          WHEN fi.canonical_name = ? THEN 100
          WHEN fi.canonical_name LIKE ? THEN 80
          WHEN fi.canonical_name LIKE ? THEN 60
          ELSE 40
        END AS relevance
      FROM food_item fi
      WHERE fi.canonical_name LIKE ?
      ORDER BY relevance DESC, fi.name ASC
      LIMIT 12
    `).all(q, q + '%', '% ' + q + '%', '%' + q + '%');

    res.json(rows.map(row => ({
      id: row.id,
      name: row.name,
      tier: row.tier,
      relevance: row.relevance
    })));
  } catch (err) {
    console.error('[PantryRoute] suggest error', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/pantry/expiring-soon?days=7
router.get('/expiring-soon', (req, res) => {
  try {
    const days = Math.max(1, Number(req.query.days) || 7);
    const rows = db.prepare(`
      SELECT
        ib.*,
        fi.name AS food_item_name
      FROM inventory_batch ib
      JOIN food_item fi ON fi.id = ib.food_item_id
      WHERE ib.archived = 0
        AND ib.expiry_date IS NOT NULL
      ORDER BY ib.expiry_date ASC
    `).all();

    const filtered = rows
      .map((row) => {
        const expiryDays = daysUntil(row.expiry_date);
        return {
          ...row,
          expiry_days: expiryDays,
          expiry_urgency: expiryUrgency(expiryDays)
        };
      })
      .filter((row) => row.expiry_days != null && row.expiry_days <= days);

    res.json(filtered);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
