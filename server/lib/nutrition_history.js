/**
 * Macro history from the cook log.
 *
 * Joins cook_log rows to deterministic recipe nutrition. Each logged cook
 * contributes one serving of the recipe (what the cook most likely ate); the
 * full batch is also reported so leftovers can be reasoned about later.
 * Weeks start on Monday. No AI involved.
 */
import { computeNutritionForRecipe, MACRO_KEYS } from './nutrition.js';

function mondayOf(dateStr) {
  const d = new Date(dateStr.replace(' ', 'T') + (dateStr.includes('Z') || dateStr.includes('T') ? '' : 'Z'));
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function isoDate(d) {
  return d.toISOString().slice(0, 10);
}

function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

function zeroMacros() {
  return Object.fromEntries(MACRO_KEYS.map((k) => [k, 0]));
}

/**
 * @param db open database
 * @param weeks how many weeks back (including the current one)
 */
export function computeMacroHistory(db, weeks = 8) {
  const span = Math.max(1, Math.min(52, Number(weeks) || 8));
  const thisMonday = mondayOf(new Date().toISOString());
  const start = new Date(thisMonday);
  start.setUTCDate(start.getUTCDate() - 7 * (span - 1));

  const rows = db.prepare(`
    SELECT cl.id, cl.recipe_id, cl.cooked_at, cl.servings_made, cl.rating,
           r.title AS recipe_title, r.servings AS recipe_servings
    FROM cook_log cl
    JOIN recipe r ON r.id = cl.recipe_id
    WHERE cl.cooked_at >= ?
    ORDER BY cl.cooked_at DESC
  `).all(isoDate(start) + ' 00:00:00');

  // Recipe nutrition is deterministic; compute once per recipe.
  const nutritionCache = new Map();
  const nutritionFor = (recipeId) => {
    if (!nutritionCache.has(recipeId)) {
      let n = null;
      try { n = computeNutritionForRecipe(db, recipeId); } catch { n = null; }
      nutritionCache.set(recipeId, n);
    }
    return nutritionCache.get(recipeId);
  };

  // Week buckets, oldest first, always `span` long so the chart has a stable axis.
  const buckets = [];
  const bucketIndex = new Map();
  for (let i = 0; i < span; i += 1) {
    const d = new Date(start);
    d.setUTCDate(d.getUTCDate() + 7 * i);
    const key = isoDate(d);
    bucketIndex.set(key, buckets.length);
    buckets.push({
      week_start: key,
      cooks: 0,
      counted_cooks: 0,
      totals: zeroMacros(),
      batch_totals: zeroMacros(),
      coverage_sum: 0
    });
  }

  const cooks = [];
  for (const row of rows) {
    const nutrition = nutritionFor(row.recipe_id);
    const known = nutrition && nutrition.confidence !== 'none';
    const recipeServings = Number(row.recipe_servings) > 0 ? Number(row.recipe_servings) : 1;
    const servingsMade = Number(row.servings_made) > 0 ? Number(row.servings_made) : recipeServings;
    const batchScale = servingsMade / recipeServings;

    const perServing = known ? nutrition.per_serving : null;
    const batch = known
      ? Object.fromEntries(MACRO_KEYS.map((k) => [k, round1(nutrition.per_recipe[k] * batchScale)]))
      : null;

    const weekKey = isoDate(mondayOf(row.cooked_at));
    const idx = bucketIndex.get(weekKey);
    if (idx !== undefined) {
      const b = buckets[idx];
      b.cooks += 1;
      if (known) {
        b.counted_cooks += 1;
        b.coverage_sum += nutrition.coverage;
        for (const k of MACRO_KEYS) {
          b.totals[k] += perServing[k];
          b.batch_totals[k] += batch[k];
        }
      }
    }

    cooks.push({
      cook_log_id: row.id,
      recipe_id: row.recipe_id,
      recipe_title: row.recipe_title,
      cooked_at: row.cooked_at,
      rating: row.rating,
      servings_made: servingsMade,
      per_serving: perServing,
      batch,
      confidence: known ? nutrition.confidence : 'none',
      counted_count: nutrition?.counted_count ?? 0,
      total_count: nutrition?.total_count ?? 0
    });
  }

  const weeksOut = buckets.map((b) => {
    const avg = (k) => (b.counted_cooks ? round1(b.totals[k] / b.counted_cooks) : null);
    return {
      week_start: b.week_start,
      cooks: b.cooks,
      counted_cooks: b.counted_cooks,
      per_serving_totals: Object.fromEntries(MACRO_KEYS.map((k) => [k, round1(b.totals[k])])),
      batch_totals: Object.fromEntries(MACRO_KEYS.map((k) => [k, round1(b.batch_totals[k])])),
      avg_per_meal: Object.fromEntries(MACRO_KEYS.map((k) => [k, avg(k)])),
      coverage: b.counted_cooks ? Math.round((b.coverage_sum / b.counted_cooks) * 100) / 100 : null
    };
  });

  // Summary across the whole window.
  const counted = cooks.filter((c) => c.per_serving);
  const sum = (k) => counted.reduce((acc, c) => acc + c.per_serving[k], 0);
  const meals = counted.length;
  const avgPerMeal = Object.fromEntries(MACRO_KEYS.map((k) => [k, meals ? round1(sum(k) / meals) : null]));
  const kcalFromProtein = sum('protein_g') * 4;
  const kcalFromCarbs = sum('carbs_g') * 4;
  const kcalFromFat = sum('fat_g') * 9;
  const macroKcal = kcalFromProtein + kcalFromCarbs + kcalFromFat;
  const share = (v) => (macroKcal ? Math.round((v / macroKcal) * 100) : null);

  // Trend: recent half of the window vs the earlier half, avg protein per meal.
  const half = Math.floor(span / 2);
  const early = weeksOut.slice(0, span - half).filter((w) => w.counted_cooks);
  const late = weeksOut.slice(span - half).filter((w) => w.counted_cooks);
  const mean = (arr, k) => (arr.length ? arr.reduce((a, w) => a + w.avg_per_meal[k], 0) / arr.length : null);
  const earlyP = mean(early, 'protein_g');
  const lateP = mean(late, 'protein_g');
  const proteinTrendPct = earlyP && lateP ? Math.round(((lateP - earlyP) / earlyP) * 100) : null;

  return {
    weeks: weeksOut,
    recent_cooks: cooks.slice(0, 20),
    summary: {
      window_weeks: span,
      window_start: isoDate(start),
      cooks_logged: cooks.length,
      meals_with_nutrition: meals,
      avg_per_meal: avgPerMeal,
      energy_share_pct: {
        protein: share(kcalFromProtein),
        carbs: share(kcalFromCarbs),
        fat: share(kcalFromFat)
      },
      protein_trend_pct: proteinTrendPct,
      // Rough guide: 25-30 g protein per meal is a common target for adults.
      meals_hitting_protein_target: counted.filter((c) => c.per_serving.protein_g >= 25).length
    }
  };
}
