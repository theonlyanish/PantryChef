/**
 * Nutrition panel normalisation (pure, no API key needed):
 * 1. AU/NZ panel: kJ + per 100 g + per serving -> kcal per 100 g, serving as piece weight
 * 2. US label: per serving only with serving size -> scaled to 100 g
 * 3. Liquid per 100 mL with serving g+mL -> density derived
 * 4. Per serving with no serving size -> error explaining what is missing
 * 5. Route returns 400 without an image
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeNutritionPanel } from '../lib/nutrition_panel.js';

test('AU panel with kJ converts to kcal and keeps per-100 g values', () => {
  const r = normalizeNutritionPanel({
    product_name: 'Whey protein',
    serving_size_g: 35,
    per_100g: { energy_kj: 1590, protein_g: 80, fat_g: 5, carbs_g: 6, fibre_g: 1 },
    per_serving: { energy_kj: 556, protein_g: 28, fat_g: 1.8, carbs_g: 2.1, fibre_g: 0.4 },
    is_liquid: false,
    confidence: 0.9
  });
  assert.equal(r.ok, true);
  assert.equal(r.meta.basis, 'per_100g');
  assert.equal(r.values.kcal, 380);          // 1590 / 4.184
  assert.equal(r.values.protein_g, 80);
  assert.equal(r.values.grams_per_count, 35); // one serving = one scoop
  assert.equal(r.values.grams_per_ml, null);
  assert.equal(r.meta.confidence, 0.9);
});

test('US label with per-serving only scales to 100 g', () => {
  const r = normalizeNutritionPanel({
    serving_size_g: 40,
    per_serving: { energy_kcal: 150, protein_g: 5, fat_g: 3, carbohydrate_g: 27, fiber_g: 4 },
    is_liquid: false,
    confidence: 0.8
  });
  assert.equal(r.ok, true);
  assert.equal(r.meta.basis, 'per_serving_scaled');
  assert.equal(r.values.kcal, 375);
  assert.equal(r.values.protein_g, 12.5);
  assert.equal(r.values.carbs_g, 67.5);
  assert.equal(r.values.fibre_g, 10);
});

test('liquid per 100 mL derives density from a g+mL serving', () => {
  const r = normalizeNutritionPanel({
    serving_size_g: 258,
    serving_size_ml: 250,
    per_100ml: { energy_kj: 270, protein_g: 3.4, fat_g: 3.6, carbs_g: 4.8, fibre_g: 0 },
    is_liquid: true,
    confidence: 0.85
  });
  assert.equal(r.ok, true);
  assert.equal(r.meta.basis, 'per_100ml_with_density');
  assert.equal(r.values.grams_per_ml, 1.03);
  // per 100 g = per 100 mL / density
  assert.equal(r.values.protein_g, 3.3);
  assert.equal(r.values.grams_per_count, 258);
});

test('per-serving without a serving size is rejected with guidance', () => {
  const r = normalizeNutritionPanel({
    per_serving: { energy_kcal: 200, protein_g: 10 },
    is_liquid: false,
    confidence: 0.6
  });
  assert.equal(r.ok, false);
  assert.match(r.error, /serving size/);
  assert.equal(r.partial.protein_g, 10);

  assert.equal(normalizeNutritionPanel(null).ok, false);
  assert.equal(normalizeNutritionPanel({ is_liquid: false, confidence: 1 }).ok, false);
});

test('scan-nutrition-panel route validates input before calling the model', async () => {
  process.env.DATABASE_PATH = ':memory:';
  const { initDb } = await import('../db/index.js');
  await initDb();
  const { default: express } = await import('express');
  const { default: visionRouter } = await import('../routes/vision.js');
  const app = express();
  app.use(express.json());
  app.use('/api/vision', visionRouter);
  const server = await new Promise((res) => { const s = app.listen(0, () => res(s)); });
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    let res = await fetch(`${base}/api/vision/scan-nutrition-panel`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({})
    });
    assert.equal(res.status, 400);
    res = await fetch(`${base}/api/vision/scan-nutrition-panel`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64: 'AAAA', media_type: 'image/bmp' })
    });
    assert.equal(res.status, 400);
  } finally {
    server.close();
  }
});
