/**
 * Pantry Photo Scanner
 * Photograph fridge/pantry → identify contents → update inventory
 * Receipt scanner → parse line items for client review (no inserts)
 *
 * Backend is chosen by AI_VISION_PROVIDER (ollama | anthropic), see lib/ai_provider.js.
 */
import { randomUUID } from 'crypto';
import { Router } from 'express';
import { db } from '../db/index.js';
import { normalizeCanonical } from '../db/migrate_v2.js';
import { describeImageJson, PARSE_FAILED } from '../lib/ai_provider.js';
import { normalizeNutritionPanel, NUTRITION_PANEL_PROMPT, NUTRITION_PANEL_SCHEMA } from '../lib/nutrition_panel.js';

const router = Router();

const VALID_MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

const SECTION_LOCATION = {
  fridge: 'fridge',
  freezer: 'freezer',
  pantry: 'pantry',
  counter: 'pantry'
};

function ensureFoodItem(name, tier = 'staple') {
  const canonical = normalizeCanonical(name);
  const existing = db.prepare('SELECT id FROM food_item WHERE canonical_name = ?').get(canonical);
  if (existing?.id) return existing.id;

  const id = randomUUID();
  db.prepare(`
    INSERT INTO food_item (id, name, canonical_name, category, default_unit_ucum, tier, created_at, updated_at)
    VALUES (?, ?, ?, ?, '{count}', ?, datetime('now'), datetime('now'))
  `).run(id, name, canonical, null, tier);
  return id;
}

/** Schema for detected pantry items; local models are constrained to this shape. */
const SCAN_ITEMS_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          quantity: { type: 'number' },
          unit: { type: 'string' },
          tier: { type: 'string', enum: ['staple', 'fridge', 'occasional', 'rare'] },
          confidence: { type: 'number' }
        },
        required: ['name', 'quantity', 'unit', 'tier']
      }
    }
  },
  required: ['items']
};

const RECEIPT_ITEMS_SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          quantity: { type: 'number' },
          unit: { type: 'string', enum: ['count', 'g', 'kg', 'ml', 'l'] },
          category_guess: { type: 'string', enum: ['produce', 'dairy', 'meat', 'pantry', 'frozen', 'bakery', 'beverages', 'other'] },
          estimated_shelf_life_days: { type: 'integer' },
          confidence: { type: 'number' }
        },
        required: ['name', 'quantity', 'unit', 'category_guess', 'estimated_shelf_life_days', 'confidence']
      }
    }
  },
  required: ['items']
};

/**
 * Shared vision call: sends one image + prompt through the configured provider.
 * Returns { raw, json } where json is PARSE_FAILED when the reply was not JSON.
 */
async function callVisionModel(image, mediaType, prompt, schema) {
  const { raw, json } = await describeImageJson({ image, mediaType, prompt, schema, maxTokens: 2048 });
  return { raw: raw || '', json };
}

/** Accept either a bare array or {items:[...]} from the model. */
function extractItems(json) {
  if (Array.isArray(json)) return json;
  if (json && Array.isArray(json.items)) return json.items;
  return [];
}

// POST /api/vision/scan - analyze photo and identify food items
router.post('/scan', async (req, res) => {
  try {
    const { image, media_type, location } = req.body;
    if (!image) {
      return res.status(400).json({ error: 'Base64 image data is required in the "image" field' });
    }

    const mType = media_type || 'image/jpeg';
    if (!VALID_MEDIA_TYPES.includes(mType)) {
      return res.status(400).json({ error: `media_type must be one of: ${VALID_MEDIA_TYPES.join(', ')}` });
    }

    const { raw, json } = await callVisionModel(image, mType, `You are a kitchen inventory scanner. Identify all visible food items in this photo.
Return ONLY valid JSON (no markdown) shaped as {"items": [...]} where each item has:
- "name": common ingredient name (lowercase, singular)
- "quantity": estimated count or amount (number)
- "unit": unit of measure if obvious, otherwise "count"
- "tier": "staple" | "fridge" | "occasional" | "rare"
- "confidence": 0.0-1.0 how confident you are

Be thorough but only include items you can actually see. Group similar items.`, SCAN_ITEMS_SCHEMA);

    if (json === PARSE_FAILED) {
      return res.status(422).json({ error: 'Vision model returned invalid JSON', raw_response: raw.slice(0, 500) });
    }
    const items = extractItems(json);

    const scanLocation = SECTION_LOCATION[location] || 'pantry';
    res.json({
      detected_items: items,
      location: scanLocation,
      count: items.length
    });
  } catch (err) {
    console.error('[Vision] scan error', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/vision/scan-and-add - scan photo and add items to inventory
router.post('/scan-and-add', async (req, res) => {
  try {
    const { image, media_type, location } = req.body;
    if (!image) return res.status(400).json({ error: 'Base64 image data required' });

    const mType = media_type || 'image/jpeg';
    const { json } = await callVisionModel(image, mType, `Identify all visible food items in this ${location || 'kitchen'} photo.
Return ONLY valid JSON shaped as {"items": [{"name": "item name", "quantity": 1, "unit": "count", "tier": "staple|fridge|occasional|rare"}]}`, SCAN_ITEMS_SCHEMA);

    if (json === PARSE_FAILED) {
      return res.status(422).json({ error: 'Vision model returned invalid JSON' });
    }
    const items = extractItems(json);

    const added = [];
    const scanLocation = SECTION_LOCATION[location] || 'fridge';
    for (const item of items) {
      const name = String(item.name || '').trim();
      if (!name) continue;

      const tier = item.tier || 'staple';
      const foodItemId = ensureFoodItem(name, tier);
      const batchId = randomUUID();
      db.prepare(`
        INSERT INTO inventory_batch (id, food_item_id, location, quantity, unit_ucum, state, source, archived, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'unopened', 'vision_scan', 0, datetime('now'), datetime('now'))
      `).run(batchId, foodItemId, scanLocation, item.quantity || 1, item.unit || '{count}');

      added.push({ batch_id: batchId, food_item_id: foodItemId, name, quantity: item.quantity || 1 });
    }

    res.json({ added_count: added.length, items: added });
  } catch (err) {
    console.error('[Vision] scan-and-add error', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/vision/scan-receipt - parse a grocery receipt photo (parse only, no inserts)
router.post('/scan-receipt', async (req, res) => {
  try {
    const { image_base64, media_type } = req.body;
    if (!image_base64) {
      return res.status(400).json({ error: 'image_base64 is required' });
    }

    const mType = media_type || 'image/jpeg';
    if (!VALID_MEDIA_TYPES.includes(mType)) {
      return res.status(400).json({ error: `media_type must be one of: ${VALID_MEDIA_TYPES.join(', ')}` });
    }

    const { raw, json } = await callVisionModel(image_base64, mType, `You are a grocery receipt parser. Extract every food/grocery line item from this receipt photo.
Ignore totals, taxes, discounts, loyalty lines and non-food items.
Return ONLY valid JSON (no markdown) shaped exactly as:
{"items": [{
  "name": "common ingredient name (lowercase, singular)",
  "quantity": 1,
  "unit": "count" | "g" | "kg" | "ml" | "l",
  "category_guess": "produce" | "dairy" | "meat" | "pantry" | "frozen" | "bakery" | "beverages" | "other",
  "estimated_shelf_life_days": 7,
  "confidence": 0.0
}]}`, RECEIPT_ITEMS_SCHEMA);

    if (json === PARSE_FAILED || json === null || typeof json !== 'object') {
      return res.status(422).json({ error: 'Vision model returned invalid JSON', raw_response: raw.slice(0, 500) });
    }

    const items = extractItems(json);
    res.json({ items, count: items.length });
  } catch (err) {
    console.error('[Vision] scan-receipt error', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/vision/scan-nutrition-panel - read a packet's nutrition panel (parse only)
router.post('/scan-nutrition-panel', async (req, res) => {
  try {
    const { image_base64, image, media_type } = req.body || {};
    const data = image_base64 || image;
    if (!data) return res.status(400).json({ error: 'image_base64 is required' });

    const mType = media_type || 'image/jpeg';
    if (!VALID_MEDIA_TYPES.includes(mType)) {
      return res.status(400).json({ error: `media_type must be one of: ${VALID_MEDIA_TYPES.join(', ')}` });
    }

    const { raw, json } = await callVisionModel(data, mType, NUTRITION_PANEL_PROMPT, NUTRITION_PANEL_SCHEMA);
    if (json === PARSE_FAILED || json === null || typeof json !== 'object') {
      return res.status(422).json({ error: 'Vision model returned invalid JSON', raw_response: raw.slice(0, 500) });
    }

    const normalized = normalizeNutritionPanel(json);
    if (!normalized.ok) {
      return res.status(422).json({ error: normalized.error, partial: normalized.partial || null, panel: json });
    }
    res.json({ ...normalized, panel: json });
  } catch (err) {
    console.error('[Vision] scan-nutrition-panel error', err);
    res.status(err.statusCode || 500).json({ error: err.message });
  }
});

export default router;
