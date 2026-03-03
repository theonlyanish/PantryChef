import { randomUUID } from 'crypto';

function runInTransaction(db, fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

function tableExists(db, name) {
  const row = db
    .prepare("SELECT 1 AS ok FROM sqlite_master WHERE type='table' AND name = ?")
    .get(name);
  return !!row;
}

function getMeta(db, key) {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row?.value ?? null;
}

function setMeta(db, key, value) {
  db.prepare(`
    INSERT INTO meta (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(key, value);
}

function normalizeCanonical(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function categoryToTier(categoryName) {
  const key = String(categoryName || '').toLowerCase();
  if (key.includes('fridge')) return 'fridge';
  if (key.includes('occasional')) return 'occasional';
  if (key.includes('rare')) return 'rare';
  return 'staple';
}

function tierToLocation(tier) {
  if (tier === 'fridge') return 'fridge';
  return 'pantry';
}

function quantityLevelToAmount(level, status) {
  if (status === 'out_of_stock') return 0;
  if (level === 'plenty') return 3;
  if (level === 'low') return 0.5;
  return 1.5;
}

function normalizeUcum(unit) {
  const raw = String(unit || '').trim().toLowerCase();
  if (!raw) return '{count}';
  if (['g', 'gram', 'grams'].includes(raw)) return 'g';
  if (['kg', 'kilogram', 'kilograms'].includes(raw)) return 'kg';
  if (['ml', 'milliliter', 'milliliters'].includes(raw)) return 'ml';
  if (['l', 'liter', 'liters'].includes(raw)) return 'l';
  if (['count', 'piece', 'pieces', 'item', 'items', 'egg', 'eggs'].includes(raw)) return '{count}';
  return '{count}';
}

function legacyDifficultyToNew(value) {
  if (value === 'weeknight_easy') return 'easy';
  if (value === 'weekend_project') return 'hard';
  if (value === 'in_between') return 'medium';
  if (value === 'easy' || value === 'medium' || value === 'hard') return value;
  return 'medium';
}

function safeJson(value, fallback = []) {
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function ensureFoodItem(db, name, defaults = {}) {
  const canonical = normalizeCanonical(name);
  if (!canonical) return null;

  const existing = db.prepare('SELECT id FROM food_item WHERE canonical_name = ?').get(canonical);
  if (existing?.id) return existing.id;

  const id = defaults.id || randomUUID();
  const tier = defaults.tier || 'occasional';
  const note = defaults.notes || null;
  const unit = defaults.default_unit_ucum || '{count}';
  const category = defaults.category || null;

  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
  `).run(id, name, canonical, category, unit, tier, note);

  return id;
}

function migrateLegacyPantry(db) {
  if (!tableExists(db, 'pantry_items')) return 0;

  const hasCategories = tableExists(db, 'categories');
  const rows = hasCategories
    ? db.prepare(`
      SELECT pi.*, c.name AS category_name
      FROM pantry_items pi
      LEFT JOIN categories c ON c.id = pi.category_id
      ORDER BY pi.id
    `).all()
    : db.prepare('SELECT * FROM pantry_items ORDER BY id').all();

  let migrated = 0;
  const insertBatch = db.prepare(`
    INSERT OR IGNORE INTO inventory_batch (
      id, food_item_id, location, sub_location, quantity, unit_ucum, state,
      purchase_date, expiry_date, expiry_confidence, last_purchased_date, source, archived, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const row of rows) {
    const name = String(row.name || '').trim();
    if (!name) continue;

    const tier = categoryToTier(row.category_name);
    const foodItemId = `legacy-food-${row.id}`;
    const canonical = normalizeCanonical(name);
    db.prepare(`
      INSERT OR IGNORE INTO food_item (
        id, name, canonical_name, category, default_unit_ucum, tier, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')), COALESCE(?, datetime('now')))
    `).run(
      foodItemId,
      name,
      canonical,
      row.category_name || null,
      '{count}',
      tier,
      row.notes || null,
      row.created_at || null,
      row.updated_at || null
    );

    db.prepare('INSERT OR IGNORE INTO legacy_id_map (entity, legacy_id, new_id) VALUES (?, ?, ?)')
      .run('pantry_items', row.id, foodItemId);

    const batchId = `legacy-batch-${row.id}`;
    const status = row.status || 'in_stock';
    const state = status === 'running_low' ? 'opened' : 'unopened';
    const quantity = quantityLevelToAmount(row.quantity_level, status);
    const location = tierToLocation(tier);

    insertBatch.run(
      batchId,
      foodItemId,
      location,
      null,
      quantity,
      '{count}',
      state,
      row.last_purchased_at || null,
      row.expiry_date || null,
      row.expiry_date ? 70 : 0,
      row.last_purchased_at || null,
      'legacy_migration',
      0,
      row.created_at || null,
      row.updated_at || null
    );

    migrated += 1;
  }

  return migrated;
}

function migrateLegacyRecipes(db) {
  if (!tableExists(db, 'recipes')) return 0;

  const rows = db.prepare('SELECT * FROM recipes ORDER BY id').all();
  const insertRecipe = db.prepare(`
    INSERT OR IGNORE INTO recipe (
      id, title, source_url, servings, yield_text, prep_time_seconds, cook_time_seconds,
      total_time_seconds, difficulty, notes, ai_generated, is_favorite, created_at, updated_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, COALESCE(?, datetime('now')), COALESCE(?, datetime('now')))
  `);

  const insertIngredient = db.prepare(`
    INSERT OR IGNORE INTO recipe_ingredient
      (id, recipe_id, position, raw_text, food_item_id, quantity, unit_ucum, optional)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertStep = db.prepare(`
    INSERT OR IGNORE INTO recipe_step
      (id, recipe_id, position, text, timer_seconds)
    VALUES (?, ?, ?, ?, ?)
  `);

  let migrated = 0;

  for (const row of rows) {
    const recipeId = `legacy-recipe-${row.id}`;
    const totalTimeSeconds = row.estimated_minutes ? Number(row.estimated_minutes) * 60 : null;
    const notes = row.description || null;
    const sourceUrl =
      typeof row.source === 'string' && row.source.startsWith('http') ? row.source : null;
    const aiGenerated =
      typeof row.source === 'string' && row.source.toLowerCase().includes('ai') ? 1 : 0;

    insertRecipe.run(
      recipeId,
      row.title || `Legacy recipe ${row.id}`,
      sourceUrl,
      row.servings || 2,
      null,
      null,
      null,
      totalTimeSeconds,
      legacyDifficultyToNew(row.difficulty),
      notes,
      aiGenerated,
      row.is_favorite || 0,
      row.created_at || null,
      row.updated_at || null
    );

    db.prepare('INSERT OR IGNORE INTO legacy_id_map (entity, legacy_id, new_id) VALUES (?, ?, ?)')
      .run('recipes', row.id, recipeId);

    const ingredients = safeJson(row.ingredients_json, []);
    ingredients.forEach((ingredient, idx) => {
      const name = String(ingredient?.name || ingredient?.ingredient_name || '').trim();
      const quantity = ingredient?.quantity != null && ingredient?.quantity !== ''
        ? Number(ingredient.quantity)
        : null;
      const unit = normalizeUcum(ingredient?.unit || ingredient?.unit_ucum);
      const rawText = ingredient?.raw_text || [ingredient?.quantity, ingredient?.unit, name].filter(Boolean).join(' ').trim();
      const foodItemId = name
        ? ensureFoodItem(db, name, { default_unit_ucum: unit, tier: 'occasional' })
        : null;

      insertIngredient.run(
        `legacy-recipe-ingredient-${row.id}-${idx + 1}`,
        recipeId,
        idx + 1,
        rawText || name || 'ingredient',
        foodItemId,
        Number.isFinite(quantity) ? quantity : null,
        unit,
        ingredient?.optional ? 1 : 0
      );
    });

    const steps = safeJson(row.instructions_json, []);
    steps.forEach((step, idx) => {
      const text = typeof step === 'string' ? step : (step?.text || '');
      if (!text.trim()) return;
      insertStep.run(
        `legacy-recipe-step-${row.id}-${idx + 1}`,
        recipeId,
        idx + 1,
        text.trim(),
        step?.timer_seconds || null
      );
    });

    migrated += 1;
  }

  return migrated;
}

export function runV2Migration(db) {
  const alreadyDone = getMeta(db, 'migration.v2.completed');
  if (alreadyDone === '1') return;

  const hasLegacyPantry = tableExists(db, 'pantry_items');
  const hasLegacyRecipes = tableExists(db, 'recipes');

  if (!hasLegacyPantry && !hasLegacyRecipes) {
    setMeta(db, 'migration.v2.completed', '1');
    setMeta(db, 'migration.v2.migrated_rows', '0');
    return;
  }

  runInTransaction(db, () => {
    const pantryCount = migrateLegacyPantry(db);
    const recipeCount = migrateLegacyRecipes(db);
    setMeta(db, 'migration.v2.completed', '1');
    setMeta(db, 'migration.v2.migrated_rows', String(pantryCount + recipeCount));
  });
}

export {
  normalizeUcum,
  safeJson,
  legacyDifficultyToNew,
  normalizeCanonical
};
