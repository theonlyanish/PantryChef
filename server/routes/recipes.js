/**
 * Recipe Library API routes
 * PRD v2 Phase 2: normalized recipes, import, FTS search, cookability
 */
import { Router } from 'express';
import { db } from '../db/index.js';
import {
  insertRecipeWithChildren,
  loadRecipeDetails,
  serializeRecipeSummary
} from '../lib/recipes_store.js';
import {
  parseRecipeFromHtmlFallback,
  parseRecipeFromJsonLd,
  parseRecipeFromPaste
} from '../lib/import_parsers.js';
import { computeCookabilityForRecipe } from '../lib/cookability.js';
import { computeNutritionForRecipe } from '../lib/nutrition.js';
import { autolink, linkIngredient, listUnlinked, searchLinkNames } from '../lib/ingredient_link.js';

const router = Router();

function buildFtsQuery(raw) {
  const tokens = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return '';
  return tokens.map((t) => `${t}*`).join(' AND ');
}

function mapRecipeRowsWithCookability(rows) {
  return rows.map((row) => {
    const summary = serializeRecipeSummary(row);
    const cookability = computeCookabilityForRecipe(db, row.id);
    return {
      ...summary,
      coverage_percent: cookability?.coverage_percent ?? null,
      final_score: cookability?.final_score ?? null
    };
  });
}

import https from 'node:https';

function fetchWithHttps(url, headers) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    const options = {
      hostname: parsedUrl.hostname,
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'GET',
      headers,
      timeout: 15000
    };

    const req = https.request(options, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const redirectUrl = res.headers.location.startsWith('http')
          ? res.headers.location
          : `https://${parsedUrl.hostname}${res.headers.location}`;
        fetchWithHttps(redirectUrl, headers).then(resolve).catch(reject);
        return;
      }
      if (res.statusCode !== 200) {
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
      res.on('error', reject);
    });

    req.on('error', reject);
    req.on('timeout', () => { req.destroy(); reject(new Error('HTTPS request timed out')); });
    req.end();
  });
}

async function fetchHtml(url) {
  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
    'Cache-Control': 'no-cache'
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(url, { signal: controller.signal, redirect: 'follow', headers });
      if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
      return await response.text();
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Request timed out after 20 seconds');
    console.warn('[RecipeImport] Native fetch failed, trying https fallback:', err.message);
    return fetchWithHttps(url, headers);
  }
}

// GET /api/recipes - list recipes (backward compatible)
router.get('/', (req, res) => {
  try {
    const { q, favorite } = req.query;
    let rows;
    if (q) {
      const ftsQuery = buildFtsQuery(q);
      if (!ftsQuery) return res.json([]);
      rows = db.prepare(`
        SELECT DISTINCT r.*
        FROM recipe_fts f
        JOIN recipe r ON r.id = f.recipe_id
        WHERE recipe_fts MATCH ?
        ORDER BY r.updated_at DESC
      `).all(ftsQuery);
    } else {
      rows = db.prepare('SELECT * FROM recipe ORDER BY updated_at DESC').all();
    }

    if (favorite === '1') {
      rows = rows.filter((row) => row.is_favorite === 1);
    }

    res.json(mapRecipeRowsWithCookability(rows));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/recipes/search?q=...&diet=...&max_time=...
router.get('/search', (req, res) => {
  try {
    const { q = '', max_time } = req.query;
    let rows;

    if (q) {
      const ftsQuery = buildFtsQuery(q);
      if (!ftsQuery) return res.json([]);
      rows = db.prepare(`
        SELECT DISTINCT r.*
        FROM recipe_fts f
        JOIN recipe r ON r.id = f.recipe_id
        WHERE recipe_fts MATCH ?
        ORDER BY bm25(recipe_fts), r.updated_at DESC
      `).all(ftsQuery);
    } else {
      rows = db.prepare('SELECT * FROM recipe ORDER BY updated_at DESC').all();
    }

    if (max_time) {
      const maxSeconds = Number(max_time) * 60;
      rows = rows.filter((row) => !row.total_time_seconds || row.total_time_seconds <= maxSeconds);
    }

    // Dietary filtering can be implemented via tags in later iterations.
    const result = mapRecipeRowsWithCookability(rows);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/recipes/import/url
router.post('/import/url', async (req, res) => {
  try {
    const { url, save = false } = req.body;
    if (!url) return res.status(400).json({ error: 'url is required' });

    const html = await fetchHtml(url);
    let parsed = parseRecipeFromJsonLd(html, url);
    let warnings = [];

    if (!parsed) {
      parsed = parseRecipeFromHtmlFallback(html, url);
      warnings = parsed?.warnings || [];
    }

    if (!parsed || !parsed.title || !parsed.ingredients?.length || !parsed.steps?.length) {
      return res.status(422).json({
        error: 'Could not extract a valid recipe from URL',
        warnings: warnings.length ? warnings : ['No valid Recipe structure found in source URL']
      });
    }

    if (!save) {
      return res.json({ preview: parsed, warnings });
    }

    const id = insertRecipeWithChildren(db, {
      ...parsed,
      ai_generated: false
    });
    const recipe = loadRecipeDetails(db, id);
    return res.status(201).json({ id, recipe, warnings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/recipes/import/paste
router.post('/import/paste', (req, res) => {
  try {
    const { text, save = false } = req.body;
    if (!text) return res.status(400).json({ error: 'text is required' });

    const parsed = parseRecipeFromPaste(text);
    const warnings = parsed?.warnings || [];
    if (!parsed || !parsed.title || !parsed.ingredients?.length || !parsed.steps?.length) {
      return res.status(422).json({
        error: 'Could not parse pasted recipe text',
        warnings: warnings.length ? warnings : ['Parser could not detect ingredient and step sections']
      });
    }

    if (!save) {
      return res.json({ preview: parsed, warnings });
    }

    const id = insertRecipeWithChildren(db, parsed);
    const recipe = loadRecipeDetails(db, id);
    return res.status(201).json({ id, recipe, warnings });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/recipes/:id/cookability
router.get('/:id/cookability', (req, res) => {
  try {
    const result = computeCookabilityForRecipe(db, req.params.id);
    if (!result) return res.status(404).json({ error: 'Recipe not found' });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/recipes/link-suggestions?q= - food item / reference names for linking an ingredient
router.get('/link-suggestions', (req, res) => {
  try {
    res.json({ results: searchLinkNames(db, req.query.q) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/recipes/unlinked - every ingredient row with no food item, across the library
router.get('/unlinked', (req, res) => {
  try {
    const rows = listUnlinked(db);
    res.json({ count: rows.length, items: rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/recipes/:id/ingredients/autolink - link what can be resolved deterministically
router.post('/:id/ingredients/autolink', (req, res) => {
  try {
    if (!db.prepare('SELECT 1 FROM recipe WHERE id = ?').get(req.params.id)) {
      return res.status(404).json({ error: 'Recipe not found' });
    }
    const result = autolink(db, req.params.id);
    const recipe = loadRecipeDetails(db, req.params.id);
    recipe.nutrition = computeNutritionForRecipe(db, req.params.id);
    res.json({ ...result, recipe });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/recipes/:id/ingredients/:ingredientId - link (or relink) one ingredient by name
router.patch('/:id/ingredients/:ingredientId', (req, res) => {
  try {
    const row = db.prepare('SELECT id FROM recipe_ingredient WHERE id = ? AND recipe_id = ?').get(req.params.ingredientId, req.params.id);
    if (!row) return res.status(404).json({ error: 'Ingredient not found on this recipe' });
    const name = String(req.body?.food_item_name || '').trim();
    if (!name) return res.status(400).json({ error: 'food_item_name is required' });
    const foodItemId = linkIngredient(db, row.id, name);
    const recipe = loadRecipeDetails(db, req.params.id);
    recipe.nutrition = computeNutritionForRecipe(db, req.params.id);
    res.json({ ingredient_id: row.id, food_item_id: foodItemId, recipe });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/recipes/:id/nutrition - deterministic macros from ingredient reference data
router.get('/:id/nutrition', (req, res) => {
  try {
    const nutrition = computeNutritionForRecipe(db, req.params.id);
    if (!nutrition) return res.status(404).json({ error: 'Recipe not found' });
    res.json(nutrition);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/recipes/:id
router.get('/:id', (req, res) => {
  try {
    const recipe = loadRecipeDetails(db, req.params.id);
    if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
    try {
      recipe.nutrition = computeNutritionForRecipe(db, req.params.id);
    } catch (nutritionErr) {
      console.warn('[Recipes] nutrition calc failed', nutritionErr.message);
      recipe.nutrition = null;
    }
    res.json(recipe);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/recipes - save recipe (manual, import, or AI draft)
router.post('/', (req, res) => {
  try {
    const payload = req.body || {};
    if (!payload.title || !String(payload.title).trim()) {
      return res.status(400).json({ error: 'title is required' });
    }

    const id = insertRecipeWithChildren(db, payload);
    const recipe = loadRecipeDetails(db, id);
    res.status(201).json({ id, recipe });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/recipes/:id - update recipe fields/favorite
router.patch('/:id', (req, res) => {
  try {
    const current = db.prepare('SELECT id FROM recipe WHERE id = ?').get(req.params.id);
    if (!current) return res.status(404).json({ error: 'Recipe not found' });

    const { title, notes, description, difficulty, servings, is_favorite } = req.body;
    db.prepare(`
      UPDATE recipe
      SET title = COALESCE(?, title),
          notes = COALESCE(?, notes),
          difficulty = COALESCE(?, difficulty),
          servings = COALESCE(?, servings),
          is_favorite = COALESCE(?, is_favorite),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      title ?? null,
      notes ?? description ?? null,
      difficulty ?? null,
      servings ?? null,
      is_favorite != null ? (is_favorite ? 1 : 0) : null,
      req.params.id
    );

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/recipes/:id
router.delete('/:id', (req, res) => {
  try {
    const result = db.prepare('DELETE FROM recipe WHERE id = ?').run(req.params.id);
    if (result.changes === 0) return res.status(404).json({ error: 'Recipe not found' });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
