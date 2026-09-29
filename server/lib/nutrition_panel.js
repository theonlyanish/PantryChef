/**
 * Normalise a nutrition information panel as read by the vision model into
 * PantryChef's per-100 g shape. Pure and dependency-free so it can be tested
 * without an API key.
 *
 * Panels vary: Australian/NZ panels list energy in kJ with "per serving" and
 * "per 100 g" columns; US labels list calories per serving only with a
 * serving size; liquids are per 100 mL. We accept whatever columns the model
 * found and derive per 100 g.
 */

const KJ_PER_KCAL = 4.184;

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function round1(n) {
  return n == null ? null : Math.round(n * 10) / 10;
}

/** Convert one column ({ energy_kj, energy_kcal, protein_g, ... }) to kcal-based macros. */
function columnToMacros(col) {
  if (!col || typeof col !== 'object') return null;
  const kcalDirect = num(col.energy_kcal ?? col.kcal ?? col.calories);
  const kj = num(col.energy_kj ?? col.kj);
  const kcal = kcalDirect ?? (kj != null ? kj / KJ_PER_KCAL : null);
  const out = {
    kcal,
    protein_g: num(col.protein_g ?? col.protein),
    carbs_g: num(col.carbs_g ?? col.carbohydrate_g ?? col.carbohydrates ?? col.carbohydrate),
    fat_g: num(col.fat_g ?? col.fat_total_g ?? col.total_fat_g ?? col.fat),
    fibre_g: num(col.fibre_g ?? col.fiber_g ?? col.dietary_fibre_g ?? col.fibre ?? col.fiber)
  };
  const any = Object.values(out).some((v) => v != null);
  return any ? out : null;
}

/**
 * @param panel model output: {
 *   product_name?, serving_size_g?, serving_size_ml?, servings_per_pack?,
 *   per_100g?: column, per_100ml?: column, per_serving?: column,
 *   is_liquid?: boolean, confidence?: number, notes?: string
 * }
 * @returns {{ ok: boolean, error?: string, values?: {...per100g, grams_per_count, grams_per_ml, basis}, meta }}
 */
export function normalizeNutritionPanel(panel) {
  if (!panel || typeof panel !== 'object') return { ok: false, error: 'No panel data' };

  const per100g = columnToMacros(panel.per_100g);
  const per100ml = columnToMacros(panel.per_100ml);
  const perServing = columnToMacros(panel.per_serving);
  const servingG = num(panel.serving_size_g);
  const servingMl = num(panel.serving_size_ml);
  const isLiquid = Boolean(panel.is_liquid) || (!!per100ml && !per100g);
  // Density: only trustworthy when the label gives both g and mL for a serving.
  const density = servingG && servingMl ? servingG / servingMl : null;

  let basis = null;
  let macros = null;

  if (per100g) {
    macros = per100g;
    basis = 'per_100g';
  } else if (per100ml) {
    // Treat 100 mL as 100 g unless we know the density.
    const d = density ?? 1.0;
    macros = scale(per100ml, 1 / d);
    basis = density ? 'per_100ml_with_density' : 'per_100ml_assumed_water';
  } else if (perServing && (servingG || servingMl)) {
    const grams = servingG ?? servingMl * (density ?? 1.0);
    macros = scale(perServing, 100 / grams);
    basis = 'per_serving_scaled';
  } else if (perServing) {
    return { ok: false, error: 'Label gives per-serving values but no serving size, so per-100 g cannot be derived. Enter the serving size in grams.' , partial: perServing };
  } else {
    return { ok: false, error: 'No nutrition columns could be read from the label' };
  }

  const values = {
    kcal: round1(macros.kcal),
    protein_g: round1(macros.protein_g),
    carbs_g: round1(macros.carbs_g),
    fat_g: round1(macros.fat_g),
    fibre_g: round1(macros.fibre_g),
    // A serving is the natural "piece" for packaged food (one scoop, one bar).
    grams_per_count: servingG ? round1(servingG) : (servingMl && density ? round1(servingMl * density) : null),
    grams_per_ml: density ? Math.round(density * 100) / 100 : (isLiquid ? 1.0 : null)
  };

  const confidence = clamp01(num(panel.confidence) ?? 0.7);
  return {
    ok: true,
    values,
    meta: {
      basis,
      product_name: panel.product_name || null,
      serving_size_g: servingG,
      serving_size_ml: servingMl,
      servings_per_pack: num(panel.servings_per_pack),
      is_liquid: isLiquid,
      confidence,
      notes: panel.notes || null
    }
  };
}

function scale(col, factor) {
  const out = {};
  for (const k of Object.keys(col)) out[k] = col[k] == null ? null : col[k] * factor;
  return out;
}

function clamp01(n) {
  return Math.max(0, Math.min(1, Number(n) || 0));
}

/** JSON schema handed to Ollama-backed vision (ignored by Anthropic path). */
export const NUTRITION_PANEL_SCHEMA = {
  type: 'object',
  properties: {
    product_name: { type: ['string', 'null'] },
    serving_size_g: { type: ['number', 'null'] },
    serving_size_ml: { type: ['number', 'null'] },
    servings_per_pack: { type: ['number', 'null'] },
    is_liquid: { type: 'boolean' },
    per_100g: { type: ['object', 'null'] },
    per_100ml: { type: ['object', 'null'] },
    per_serving: { type: ['object', 'null'] },
    confidence: { type: 'number' },
    notes: { type: ['string', 'null'] }
  },
  required: ['is_liquid', 'confidence']
};

export const NUTRITION_PANEL_PROMPT = `You are reading a packaged food's Nutrition Information Panel (or US Nutrition Facts label).
Return ONLY valid JSON (no markdown) shaped as:
{
  "product_name": string or null,
  "serving_size_g": number or null,      // serving size in grams if printed
  "serving_size_ml": number or null,     // serving size in millilitres if printed (liquids)
  "servings_per_pack": number or null,
  "is_liquid": boolean,                  // true if the panel is per 100 mL
  "per_100g": { "energy_kj": n, "energy_kcal": n, "protein_g": n, "fat_g": n, "carbs_g": n, "fibre_g": n } or null,
  "per_100ml": same shape or null,
  "per_serving": same shape or null,
  "confidence": 0.0-1.0,                 // how legible the panel was
  "notes": string or null                // anything ambiguous (e.g. "fibre not listed")
}
Rules: copy numbers exactly as printed; use null for anything not shown; energy may be in kJ, kcal or both, report whichever is printed;
"carbs_g" is total carbohydrate (not sugars); "fat_g" is total fat (not saturated); "fibre_g" is dietary fibre.
Fill every column that is printed on the panel.`;
