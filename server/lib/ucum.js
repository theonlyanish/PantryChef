const UNIT_ALIASES = {
  g: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  ml: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  l: 'l',
  liter: 'l',
  liters: 'l',
  count: '{count}',
  piece: '{count}',
  pieces: '{count}',
  item: '{count}',
  items: '{count}',
  egg: '{count}',
  eggs: '{count}',
  tbsp: 'ml',
  tablespoon: 'ml',
  tablespoons: 'ml',
  tsp: 'ml',
  teaspoon: 'ml',
  teaspoons: 'ml',
  cup: 'ml',
  cups: 'ml'
};

const VOLUME_HINT_FACTOR = {
  tbsp: 15,
  tablespoon: 15,
  tablespoons: 15,
  tsp: 5,
  teaspoon: 5,
  teaspoons: 5,
  cup: 240,
  cups: 240
};

const BASE_UNIT = {
  g: 'g',
  kg: 'g',
  ml: 'ml',
  l: 'ml',
  '{count}': '{count}'
};

const FACTOR_TO_BASE = {
  g: 1,
  kg: 1000,
  ml: 1,
  l: 1000,
  '{count}': 1
};

export function normalizeUcum(unit) {
  const raw = String(unit || '').trim().toLowerCase();
  if (!raw) return '{count}';
  return UNIT_ALIASES[raw] || '{count}';
}

export function parseQuantity(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function toBase(quantity, unit) {
  const qty = parseQuantity(quantity);
  const normalized = normalizeUcum(unit);
  if (qty == null) return null;

  const raw = String(unit || '').trim().toLowerCase();
  const hintedFactor = VOLUME_HINT_FACTOR[raw];
  if (hintedFactor && normalized === 'ml') {
    return { quantity: qty * hintedFactor, unit: 'ml' };
  }

  return {
    quantity: qty * (FACTOR_TO_BASE[normalized] || 1),
    unit: BASE_UNIT[normalized] || '{count}'
  };
}

export function unitsCompatible(unitA, unitB) {
  const a = BASE_UNIT[normalizeUcum(unitA)] || '{count}';
  const b = BASE_UNIT[normalizeUcum(unitB)] || '{count}';
  return a === b;
}
