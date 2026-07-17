import { normalizeUcum, parseQuantity, toBase } from './ucum.js';

function parseIsoDurationSeconds(value) {
  if (!value || typeof value !== 'string') return null;
  const match = value.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2] || 0);
  const seconds = Number(match[3] || 0);
  return (hours * 3600) + (minutes * 60) + seconds;
}

function toInstructionList(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((v) => (typeof v === 'string' ? v : (v?.text || '')))
      .map((v) => String(v).trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(/\r?\n|\.\s+/)
      .map((line) => line.trim())
      .filter((line) => line.length > 2);
  }
  return [];
}

function normalizeIngredient(raw, index) {
  const text = String(raw || '').trim();
  if (!text) return null;
  const match = text.match(/^([\d.\/]+)?\s*([a-zA-Z]+)?\s*(.+)$/);
  const rawQty = parseQuantity(match?.[1]);
  const rawUnit = match?.[2] || '';
  // Convert to base units at parse time (e.g. "1 cup" -> 240 ml, "1 kg" -> 1000 g).
  // normalizeUcum alone loses the cup/tbsp/tsp scale factor once persisted.
  const base = rawQty != null ? toBase(rawQty, rawUnit || '{count}') : null;
  const qty = base ? base.quantity : rawQty;
  const unit = base ? base.unit : normalizeUcum(rawUnit || '{count}');
  const name = (match?.[3] || text).trim();
  return {
    id: `preview-ing-${index + 1}`,
    position: index + 1,
    raw_text: text,
    food_item_name: name,
    quantity: qty,
    unit_ucum: unit,
    optional: false
  };
}

function normalizeSteps(steps) {
  return steps.map((text, idx) => ({
    id: `preview-step-${idx + 1}`,
    position: idx + 1,
    text
  }));
}

function findRecipeObject(value) {
  if (!value) return null;
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findRecipeObject(item);
      if (found) return found;
    }
    return null;
  }

  if (typeof value !== 'object') return null;

  const type = value['@type'];
  if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) {
    return value;
  }

  if (Array.isArray(value['@graph'])) {
    return findRecipeObject(value['@graph']);
  }

  return null;
}

export function parseRecipeFromJsonLd(html, sourceUrl) {
  const scripts = [...String(html || '').matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  )];

  for (const script of scripts) {
    const raw = script[1]?.trim();
    if (!raw) continue;

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      continue;
    }

    const recipe = findRecipeObject(parsed);
    if (!recipe) continue;

    const ingredients = (recipe.recipeIngredient || [])
      .map((line, idx) => normalizeIngredient(line, idx))
      .filter(Boolean);
    const steps = normalizeSteps(toInstructionList(recipe.recipeInstructions));
    if (!recipe.name || ingredients.length === 0 || steps.length === 0) {
      continue;
    }

    return {
      title: String(recipe.name).trim(),
      source_url: sourceUrl || null,
      servings: parseQuantity(recipe.recipeYield) || parseQuantity(recipe.yield) || 2,
      yield_text: typeof recipe.recipeYield === 'string' ? recipe.recipeYield : null,
      prep_time_seconds: parseIsoDurationSeconds(recipe.prepTime),
      cook_time_seconds: parseIsoDurationSeconds(recipe.cookTime),
      total_time_seconds: parseIsoDurationSeconds(recipe.totalTime),
      difficulty: 'medium',
      notes: recipe.description ? String(recipe.description).trim() : null,
      ingredients,
      steps,
      parser: 'jsonld'
    };
  }

  return null;
}

export function parseRecipeFromHtmlFallback(html, sourceUrl) {
  const titleMatch = String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch?.[1]?.replace(/\s+/g, ' ').trim();
  if (!title) {
    return {
      warnings: ['Could not derive recipe title from HTML document.']
    };
  }

  const text = String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 2);

  const ingredientCandidates = lines
    .filter((line) => /^[-*•]?\s*[\d/]/.test(line) || /\b(cup|cups|tbsp|tsp|g|kg|ml|l)\b/i.test(line))
    .slice(0, 18);

  const stepCandidates = lines
    .filter((line) => /^(step\s*\d+|\d+\.)/i.test(line) || /\b(mix|stir|bake|cook|heat|serve)\b/i.test(line))
    .slice(0, 16);

  if (ingredientCandidates.length < 2 || stepCandidates.length < 2) {
    return {
      warnings: ['Fallback parser found insufficient ingredient or instruction structure.']
    };
  }

  return {
    title,
    source_url: sourceUrl || null,
    servings: 2,
    yield_text: null,
    prep_time_seconds: null,
    cook_time_seconds: null,
    total_time_seconds: null,
    difficulty: 'medium',
    notes: null,
    ingredients: ingredientCandidates.map((line, idx) => normalizeIngredient(line, idx)).filter(Boolean),
    steps: normalizeSteps(stepCandidates),
    parser: 'fallback'
  };
}

export function parseRecipeFromPaste(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 3) {
    return { warnings: ['Paste input is too short to parse.'] };
  }

  const title = lines[0];
  let section = 'body';
  const ingredients = [];
  const steps = [];

  for (const line of lines.slice(1)) {
    const lower = line.toLowerCase();
    if (/^ingredients?\s*:?$/.test(lower)) {
      section = 'ingredients';
      continue;
    }
    if (/^(instructions?|method|directions?)\s*:?$/.test(lower)) {
      section = 'steps';
      continue;
    }

    if (section === 'ingredients') {
      ingredients.push(line.replace(/^[-*•]\s*/, ''));
      continue;
    }

    if (section === 'steps') {
      steps.push(line.replace(/^\d+[.)]\s*/, ''));
      continue;
    }

    // Heuristic if no explicit headings.
    if (/^[-*•]?\s*[\d/]/.test(line) || /\b(cup|cups|tbsp|tsp|g|kg|ml|l)\b/i.test(line)) {
      ingredients.push(line.replace(/^[-*•]\s*/, ''));
    } else {
      steps.push(line.replace(/^\d+[.)]\s*/, ''));
    }
  }

  if (ingredients.length === 0 || steps.length === 0) {
    return { warnings: ['Could not confidently split ingredients and steps from pasted text.'] };
  }

  return {
    title,
    source_url: null,
    servings: 2,
    yield_text: null,
    prep_time_seconds: null,
    cook_time_seconds: null,
    total_time_seconds: null,
    difficulty: 'medium',
    notes: null,
    ingredients: ingredients.map((line, idx) => normalizeIngredient(line, idx)).filter(Boolean),
    steps: normalizeSteps(steps),
    parser: 'paste'
  };
}
