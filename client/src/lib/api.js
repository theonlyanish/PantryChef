// Simple API client for PantryChef

const viteApiBase = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE)
  ? import.meta.env.VITE_API_BASE
  : '';
const API_BASE = viteApiBase
  || (typeof window !== 'undefined' && window.location.port === '5173'
    ? 'http://localhost:3000/api'
    : '/api');
const LOG_PREFIX = '[PantryAPI]';

function logApi(event, payload) {
  // Intentionally verbose for local debugging.
  console.log(`${LOG_PREFIX} ${event}`, payload ?? '');
}

logApi('CONFIG', { API_BASE });

function tierToCategoryId(tier) {
  if (tier === 'fridge') return 2;
  if (tier === 'occasional') return 3;
  if (tier === 'rare') return 4;
  return 1;
}

function mapLegacyItemsToBatchRows(items) {
  return items.map((item) => ({
    id: `legacy-item-${item.id}`,
    food_item_id: String(item.id),
    food_item_name: item.name,
    tier: item.tier || (item.category_name?.includes('fridge') ? 'fridge' : 'staple'),
    location: item.location || (item.category_name?.includes('fridge') ? 'fridge' : 'pantry'),
    quantity: item.total_quantity ?? 1,
    unit_ucum: item.unit_ucum || '{count}',
    state: item.status === 'running_low' ? 'opened' : 'unopened',
    expiry_date: item.expiry_date || null
  }));
}

export async function fetchPantryItems(filter = {}) {
  const query = new URLSearchParams();
  if (filter.status) query.set('status', filter.status);
  if (filter.category) query.set('category', filter.category);

  const url = `${API_BASE}/pantry/items?${query}`;
  logApi('REQUEST fetchPantryItems', { url, filter });
  const res = await fetch(url);
  logApi('RESPONSE fetchPantryItems', { status: res.status, ok: res.ok });
  if (!res.ok) throw new Error('Failed to fetch pantry items');
  const data = await res.json();
  logApi('DATA fetchPantryItems', { count: data.length });
  return data;
}

export async function fetchPantryBatches(filter = {}) {
  const query = new URLSearchParams();
  if (filter.location) query.set('location', filter.location);
  if (filter.food_item_id) query.set('food_item_id', filter.food_item_id);

  const url = `${API_BASE}/pantry/batches?${query}`;
  logApi('REQUEST fetchPantryBatches', { url, filter });
  const res = await fetch(url);
  logApi('RESPONSE fetchPantryBatches', { status: res.status, ok: res.ok });
  if (res.ok) {
    const data = await res.json();
    logApi('DATA fetchPantryBatches', { count: data.length });
    return data;
  }

  // Backward compatibility: older API may not expose /pantry/batches.
  if (res.status === 404) {
    logApi('FALLBACK fetchPantryBatches -> fetchPantryItems');
    const legacyItems = await fetchPantryItems();
    const mapped = mapLegacyItemsToBatchRows(legacyItems);
    logApi('DATA fetchPantryBatches fallback', { count: mapped.length });
    return mapped;
  }

  throw new Error('Failed to fetch pantry batches');
}

export async function fetchRecipes(search = '') {
  const query = new URLSearchParams();
  if (search) query.set('q', search);

  const url = `${API_BASE}/recipes?${query}`;
  logApi('REQUEST fetchRecipes', { url, search });
  const res = await fetch(url);
  logApi('RESPONSE fetchRecipes', { status: res.status, ok: res.ok });
  if (!res.ok) throw new Error('Failed to fetch recipes');
  const data = await res.json();
  logApi('DATA fetchRecipes', { count: data.length });
  return data;
}

export async function fetchExternalPantryRecipes(limit = 8) {
  const url = `${API_BASE}/external/pantry-suggestions?limit=${encodeURIComponent(limit)}`;
  logApi('REQUEST fetchExternalPantryRecipes', { url, limit });
  const res = await fetch(url);
  logApi('RESPONSE fetchExternalPantryRecipes', { status: res.status, ok: res.ok });
  if (!res.ok) {
    if (res.status === 404) {
      logApi('FALLBACK fetchExternalPantryRecipes -> [] (route not available)');
      return [];
    }
    throw new Error('Failed to fetch external pantry recipes');
  }

  const data = await res.json();
  const recipes = data?.external_recipes || [];
  logApi('DATA fetchExternalPantryRecipes', { count: recipes.length, source: data?.source });
  return recipes;
}

export async function fetchRecipeDetails(id) {
  logApi('REQUEST fetchRecipeDetails', { id });
  const [recipe, cookability] = await Promise.all([
    fetch(`${API_BASE}/recipes/${id}`).then(r => r.json()),
    fetch(`${API_BASE}/recipes/${id}/cookability`).then(r => r.ok ? r.json() : null)
  ]);

  if (!recipe) throw new Error('Recipe not found');

  // Merge cookability data if available
  if (cookability) {
    recipe.cookability = cookability.final_score;
    recipe.missing_ingredients = cookability.missing_ingredients || [];
    // Mark ingredients as inStock based on missing list
    // Note: cookability returns missing ingredients by name/canonical
    // We'll do a best-effort match in the UI or here
  }

  logApi('DATA fetchRecipeDetails', {
    id,
    title: recipe.title,
    ingredientCount: recipe.ingredients?.length || 0,
    cookability: recipe.cookability ?? null
  });
  return recipe;
}

export async function quickAdd(name, tier = 'staple') {
  logApi('REQUEST quickAdd', { name, tier });
  const res = await fetch(`${API_BASE}/pantry/quick-add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, tier })
  });
  const body = await res.json().catch(() => ({}));
  logApi('RESPONSE quickAdd', { status: res.status, ok: res.ok, body });
  if (res.ok) return body;

  // Backward compatibility: older API may only support POST /pantry/items.
  if (res.status === 404) {
    const fallbackPayload = {
      name,
      category_id: tierToCategoryId(tier),
      status: 'in_stock',
      quantity_level: 'some'
    };
    logApi('FALLBACK quickAdd -> POST /pantry/items', fallbackPayload);
    const legacyRes = await fetch(`${API_BASE}/pantry/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fallbackPayload)
    });
    const legacyBody = await legacyRes.json().catch(() => ({}));
    logApi('RESPONSE quickAdd fallback', {
      status: legacyRes.status,
      ok: legacyRes.ok,
      body: legacyBody
    });
    if (legacyRes.ok) return legacyBody;
    throw new Error(legacyBody.error || 'Quick add fallback failed');
  }

  throw new Error(body.error || 'Quick add failed');
}
