/**
 * Log a cook and decrement pantry stock FIFO. Shared by
 * POST /api/recipes/:id/cooked and POST /api/plan/:id/cooked.
 */
import { randomUUID } from 'crypto';
import { runInTransaction } from '../db/index.js';
import { extractNameFromRaw } from './cookability.js';
import { toBase } from './ucum.js';

function resolveFoodItemId(db, ing) {
  if (ing.food_item_id) return ing.food_item_id;
  const canonical = extractNameFromRaw(ing.raw_text);
  if (!canonical) return null;
  const match = db.prepare('SELECT id FROM food_item WHERE canonical_name = ?').get(canonical);
  return match?.id || null;
}

function httpError(message, statusCode) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * @param db open database
 * @param recipeId recipe to log
 * @param opts { multiplier = 1, rating = null, notes = null }
 * @returns { cook_log_id, servings_made, decremented: [], skipped: [] }
 */
export function logCookAndDecrement(db, recipeId, { multiplier = 1, rating = null, notes = null } = {}) {
  const m = Number(multiplier);
  if (!Number.isFinite(m) || m <= 0) throw httpError('servings_multiplier must be a positive number', 400);
  if (rating != null && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
    throw httpError('rating must be an integer between 1 and 5', 400);
  }

  const recipe = db.prepare('SELECT id, servings FROM recipe WHERE id = ?').get(recipeId);
  if (!recipe) throw httpError('Recipe not found', 404);

  return runInTransaction(db, () => {
    const cookLogId = randomUUID();
    const servingsMade = recipe.servings != null ? recipe.servings * m : null;
    db.prepare(`
      INSERT INTO cook_log (id, recipe_id, cooked_at, rating, notes, servings_made)
      VALUES (?, ?, datetime('now'), ?, ?, ?)
    `).run(cookLogId, recipe.id, rating, notes, servingsMade);

    const ingredients = db.prepare(`
      SELECT ri.raw_text, ri.food_item_id, ri.quantity, ri.unit_ucum, fi.name AS ingredient_name
      FROM recipe_ingredient ri
      LEFT JOIN food_item fi ON fi.id = ri.food_item_id
      WHERE ri.recipe_id = ? AND ri.optional = 0
      ORDER BY ri.position
    `).all(recipe.id);

    const decremented = [];
    const skipped = [];

    for (const ing of ingredients) {
      const displayName = ing.ingredient_name || ing.raw_text;
      const foodItemId = resolveFoodItemId(db, ing);
      if (!foodItemId) { skipped.push({ ingredient: displayName, reason: 'no matching pantry item' }); continue; }
      if (ing.quantity == null || ing.quantity === '') { skipped.push({ ingredient: displayName, reason: 'no quantity on recipe ingredient' }); continue; }
      const requiredBase = toBase(ing.quantity, ing.unit_ucum || '{count}');
      if (!requiredBase) { skipped.push({ ingredient: displayName, reason: 'unparseable quantity' }); continue; }

      // FIFO: soonest expiry first (nulls last), then oldest batch first.
      const batches = db.prepare(`
        SELECT id, quantity, unit_ucum
        FROM inventory_batch
        WHERE food_item_id = ? AND archived = 0
        ORDER BY expiry_date IS NULL, expiry_date ASC, created_at ASC
      `).all(foodItemId);

      const usable = batches.filter((b) => {
        const base = toBase(b.quantity, b.unit_ucum);
        return base != null && base.unit === requiredBase.unit && base.quantity > 0;
      });
      if (usable.length === 0) { skipped.push({ ingredient: displayName, reason: 'no stock held in a compatible unit base' }); continue; }

      let remaining = requiredBase.quantity * m;
      let taken = 0;
      for (const batch of usable) {
        if (remaining <= 0) break;
        const base = toBase(batch.quantity, batch.unit_ucum);
        const take = Math.min(base.quantity, remaining);
        const newBaseQty = Math.max(0, base.quantity - take);
        const factor = batch.quantity / base.quantity;
        const newStoredQty = newBaseQty * factor;
        db.prepare(`
          UPDATE inventory_batch
          SET quantity = ?, archived = CASE WHEN ? <= 0 THEN 1 ELSE archived END, updated_at = datetime('now')
          WHERE id = ?
        `).run(newStoredQty, newStoredQty, batch.id);
        remaining -= take;
        taken += take;
      }
      decremented.push({ ingredient: displayName, amount: taken, unit: requiredBase.unit });
    }

    return { cook_log_id: cookLogId, servings_made: servingsMade, decremented, skipped };
  });
}
