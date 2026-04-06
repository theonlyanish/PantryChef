/**
 * Pantry Photo Scanner using Claude Vision
 * Photograph fridge/pantry → identify contents → update inventory
 */
import { randomUUID } from 'crypto';
import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { db } from '../db/index.js';
import { normalizeCanonical } from '../db/migrate_v2.js';
import { tierToDefaultLocation } from '../lib/pantry.js';

const router = Router();
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY || ''
});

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

    const validTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    const mType = media_type || 'image/jpeg';
    if (!validTypes.includes(mType)) {
      return res.status(400).json({ error: `media_type must be one of: ${validTypes.join(', ')}` });
    }

    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      messages: [{
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: mType, data: image }
          },
          {
            type: 'text',
            text: `You are a kitchen inventory scanner. Identify all visible food items in this photo.
Return ONLY valid JSON (no markdown) as an array of objects with:
- "name": common ingredient name (lowercase, singular)
- "quantity": estimated count or amount (number)
- "unit": unit of measure if obvious, otherwise "count"
- "tier": "staple" | "fridge" | "occasional" | "rare"
- "confidence": 0.0-1.0 how confident you are

Be thorough but only include items you can actually see. Group similar items.`
          }
        ]
      }]
    });

    const raw = message.content?.[0]?.text || '[]';
    const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    let items;
    try {
      items = JSON.parse(cleaned);
    } catch {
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
    const message = await anthropic.messages.create({
      model: 'claude-sonnet-4-20250514',
      max_tokens: 2048,
      messages: [{
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: mType, data: image } },
          {
            type: 'text',
            text: `Identify all visible food items in this ${location || 'kitchen'} photo.
Return ONLY valid JSON array: [{"name": "item name", "quantity": 1, "unit": "count", "tier": "staple|fridge|occasional|rare"}]`
          }
        ]
      }]
    });

    const raw = message.content?.[0]?.text || '[]';
    const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
    let items;
    try {
      items = JSON.parse(cleaned);
    } catch {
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

export default router;
