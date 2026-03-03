export const CATEGORY_TO_TIER = {
  1: 'staple',
  2: 'fridge',
  3: 'occasional',
  4: 'rare'
};

export function tierToCategoryName(tier) {
  if (tier === 'fridge') return 'fridge_regulars';
  if (tier === 'occasional') return 'occasional_buys';
  if (tier === 'rare') return 'rare_special';
  return 'pantry_staples';
}

export function categoryIdToTier(categoryId) {
  const key = Number(categoryId) || 1;
  return CATEGORY_TO_TIER[key] || 'staple';
}

export function tierToDefaultLocation(tier) {
  if (tier === 'fridge') return 'fridge';
  return 'pantry';
}

export function quantityLevelToAmount(level, status = 'in_stock') {
  if (status === 'out_of_stock') return 0;
  if (level === 'plenty') return 3;
  if (level === 'low') return 0.5;
  return 1.5;
}

export function amountToQuantityLevel(amount) {
  const n = Number(amount) || 0;
  if (n <= 0.75) return 'low';
  if (n >= 2.5) return 'plenty';
  return 'some';
}

export function deriveStockStatus(totalQuantity) {
  const n = Number(totalQuantity) || 0;
  if (n <= 0) return 'out_of_stock';
  if (n < 1) return 'running_low';
  return 'in_stock';
}

export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const now = new Date();
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const diff = target.setHours(0, 0, 0, 0) - now.setHours(0, 0, 0, 0);
  return Math.floor(diff / 86400000);
}

export function expiryUrgency(days) {
  if (days == null) return 'green';
  if (days < 0) return 'red';
  if (days <= 7) return 'amber';
  return 'green';
}
