/**
 * External recipe discovery (free API)
 * Separate from user's own recipe library.
 */
import { Router } from 'express';
import { db } from '../db/index.js';

const router = Router();
const MEALDB_BASE = 'https://www.themealdb.com/api/json/v1/1';

function normalizeName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getPantryIngredients(limit = 8) {
  try {
    const rows = db.prepare(`
      SELECT DISTINCT fi.name
      FROM inventory_batch ib
      JOIN food_item fi ON fi.id = ib.food_item_id
      WHERE ib.archived = 0
        AND ib.quantity > 0
      ORDER BY fi.updated_at DESC
      LIMIT ?
    `).all(limit);
    return rows.map((r) => r.name).filter(Boolean);
  } catch {
    // Compatibility fallback for legacy schema.
    try {
      const rows = db.prepare(`
        SELECT DISTINCT name
        FROM pantry_items
        WHERE status != 'out_of_stock'
        ORDER BY updated_at DESC
        LIMIT ?
      `).all(limit);
      return rows.map((r) => r.name).filter(Boolean);
    } catch {
      return [];
    }
  }
}

async function fetchJson(url) {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'PantryChef/0.2 external-recipes' }
    });
    if (!response.ok) return null;
    return response.json();
  } catch (err) {
    console.warn('[ExternalRecipes] fetchJson failed', { url, message: err.message });
    return null;
  }
}

async function searchMealsByIngredient(ingredient) {
  const ingredientQuery = encodeURIComponent(String(ingredient).trim().replace(/\s+/g, '_'));
  const url = `${MEALDB_BASE}/filter.php?i=${ingredientQuery}`;
  const data = await fetchJson(url);
  return data?.meals || [];
}

async function fetchMealDetails(mealId) {
  const url = `${MEALDB_BASE}/lookup.php?i=${encodeURIComponent(mealId)}`;
  const data = await fetchJson(url);
  return data?.meals?.[0] || null;
}

function collectMealIngredients(meal) {
  const ingredients = [];
  for (let i = 1; i <= 20; i += 1) {
    const ing = meal[`strIngredient${i}`];
    if (!ing || !String(ing).trim()) continue;
    ingredients.push(String(ing).trim());
  }
  return ingredients;
}

router.get('/pantry-suggestions', async (req, res) => {
  const limit = Math.max(1, Math.min(20, Number(req.query.limit) || 10));
  const pantryIngredients = getPantryIngredients(10);

  if (pantryIngredients.length === 0) {
    return res.json({
      source: 'TheMealDB',
      pantry_ingredients: [],
      external_recipes: []
    });
  }

  try {
    const mealMap = new Map();
    for (const ingredient of pantryIngredients) {
      const meals = await searchMealsByIngredient(ingredient);
      for (const meal of meals) {
        if (!mealMap.has(meal.idMeal)) {
          mealMap.set(meal.idMeal, {
            idMeal: meal.idMeal,
            strMeal: meal.strMeal,
            strMealThumb: meal.strMealThumb,
            matched: new Set()
          });
        }
        mealMap.get(meal.idMeal).matched.add(ingredient);
      }
    }

    const ranked = [...mealMap.values()]
      .sort((a, b) => b.matched.size - a.matched.size)
      .slice(0, limit);

    const pantrySet = new Set(pantryIngredients.map(normalizeName));
    const externalRecipes = [];
    for (const row of ranked) {
      const details = await fetchMealDetails(row.idMeal);
      if (!details) continue;

      const detailIngredients = collectMealIngredients(details);
      const matchedIngredients = detailIngredients.filter((ing) => pantrySet.has(normalizeName(ing)));
      const missingIngredients = detailIngredients.filter((ing) => !pantrySet.has(normalizeName(ing)));

      externalRecipes.push({
        external_id: row.idMeal,
        title: row.strMeal,
        thumbnail: row.strMealThumb,
        source_url: details.strSource || `https://www.themealdb.com/meal/${row.idMeal}`,
        matched_pantry_ingredients: [...row.matched],
        match_count: row.matched.size,
        ingredients_external: detailIngredients,
        missing_ingredients: missingIngredients,
        instructions_preview: details.strInstructions
          ? `${details.strInstructions.slice(0, 220)}...`
          : null
      });
    }

    res.json({
      source: 'TheMealDB',
      pantry_ingredients: pantryIngredients,
      external_recipes: externalRecipes
    });
  } catch (err) {
    console.error('[ExternalRecipes] failed', err);
    res.json({
      source: 'TheMealDB',
      pantry_ingredients: pantryIngredients,
      external_recipes: [],
      error: 'External recipe service unavailable'
    });
  }
});

export default router;
