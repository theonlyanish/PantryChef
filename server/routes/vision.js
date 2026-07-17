/**
 * Pantry Photo Scanner using Claude Vision
 * Photograph fridge/pantry → identify contents → update inventory
 * Receipt scanner → parse line items for client review (no inserts)
 */
import { randomUUID } from 'crypto';
import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { db } from '../db/index.js';
import { normalizeCanonical } from '../db/migrate_v2.js';
import { parseModelJson } from '../lib/vision_parse.js';

const router = Router();
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY || ''
});

const VISION_MODEL = 'claude-sonnet-4-20250514';
const PARSE_FAILED = Symbol('vision-json-parse-failed');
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

/** Shared Claude vision call: sends one image + prompt, returns the raw text reply. */
async function callVisionModel(image, mediaType, prompt) {
  const message = await anthropic.messages.create({
    model: VISION_MODEL,
    max_tokens: 2048,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: mediaType, data: image } },
        { type: 'text', text: prompt }
      ]
    }]
  });
  return message.content?.[0]?.text || '';
}

// POST /api/vision/scan - analyze photo and identify food items
router.post('/scan', async (req, res) => {
  try {
    if (!anthropic.apiKey) {
      return res.status(503).json({ error: 'Claude API key not configured. Set ANTHROPIC_API_KEY in .env' });
    }

    const { image, media_type, location } = req.body;
    if (!image) {
      return res.status(400).json({ error: 'Base64 image data is required in the "image" field' });
    }

    const mType = media_type || 'image/jpeg';
    if (!VALID_MEDIA_TYPES.includes(mType)) {
      return res.status(400).json({ error: `media_type must be one of: ${VALID_MEDIA_TYPES.join(', ')}` });
    }

    const raw = await callVisionModel(image, mType, `You are a kitchen inventory scanner. Identify all visible food items in this photo.
Return ONLY valid JSON (no markdown) as an array of objects with:
- "name": common ingredient name (lowercase, singular)
- "quantity": estimated count or amount (number)
- "unit": unit of measure if obvious, otherwise "count"
- "tier": "staple" | "fridge" | "occasional" | "rare"
- "confidence": 0.0-1.0 how confident you are

Be thorough but only include items you can actually see. Group similar items.`) || '[]';

    let items = parseModelJson(raw, PARSE_FAILED);
    if (items === PARSE_FAILED) {
      return res.status(422).json({ error: 'Vision model returned invalid JSON', raw_response: raw.slice(0, 500) });
    }
    if (!Array.isArray(items)) items = [];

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
    if (!anthropic.apiKey) {
      return res.status(503).json({ error: 'Claude API key not configured. Set ANTHROPIC_API_KEY in .env' });
    }

    const { image, media_type, location } = req.body;
    if (!image) return res.status(400).json({ error: 'Base64 image data required' });

    const mType = media_type || 'image/jpeg';
    const raw = await callVisionModel(image, mType, `Identify all visible food items in this ${location || 'kitchen'} photo.
Return ONLY valid JSON array: [{"name": "item name", "quantity": 1, "unit": "count", "tier": "staple|fridge|occasional|rare"}]`) || '[]';

    let items = parseModelJson(raw, PARSE_FAILED);
    if (items === PARSE_FAILED) {
      return res.status(422).json({ error: 'Vision model returned invalid JSON' });
    }
    if (!Array.isArray(items)) items = [];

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
    if (!anthropic.apiKey) {
      return res.status(503).json({ error: 'Claude API key not configured. Set ANTHROPIC_API_KEY in .env' });
    }

    const { image_base64, media_type } = req.body;
    if (!image_base64) {
      return res.status(400).json({ error: 'image_base64 is required' });
    }

    const mType = media_type || 'image/jpeg';
    if (!VALID_MEDIA_TYPES.includes(mType)) {
      return res.status(400).json({ error: `media_type must be one of: ${VALID_MEDIA_TYPES.join(', ')}` });
    }

    const raw = await callVisionModel(image_base64, mType, `You are a grocery receipt parser. Extract every food/grocery line item from this receipt photo.
Ignore totals, taxes, discounts, loyalty lines and non-food items.
Return ONLY valid JSON (no markdown) shaped exactly as:
{"items": [{
  "name": "common ingredient name (lowercase, singular)",
  "quantity": 1,
  "unit": "count" | "g" | "kg" | "ml" | "l",
  "category_guess": "produce" | "dairy" | "meat" | "pantry" | "frozen" | "bakery" | "beverages" | "other",
  "estimated_shelf_life_days": 7,
  "confidence": 0.0
}]}`) || '{}';

    const parsed = parseModelJson(raw, PARSE_FAILED);
    if (parsed === PARSE_FAILED || parsed === null || typeof parsed !== 'object') {
      return res.status(422).json({ error: 'Vision model returned invalid JSON', raw_response: raw.slice(0, 500) });
    }

    const items = Array.isArray(parsed.items) ? parsed.items : (Array.isArray(parsed) ? parsed : []);
    res.json({ items, count: items.length });
  } catch (err) {
    console.error('[Vision] scan-receipt error', err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
