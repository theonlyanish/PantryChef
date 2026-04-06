const viteApiBase = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE)
  ? import.meta.env.VITE_API_BASE
  : '';
const API_BASE = viteApiBase
  || (typeof window !== 'undefined' && window.location.port === '5173'
    ? 'http://localhost:3000/api'
    : '/api');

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
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch pantry items');
  return res.json();
}

export async function fetchPantryBatches(filter = {}) {
  const query = new URLSearchParams();
  if (filter.location) query.set('location', filter.location);
  if (filter.food_item_id) query.set('food_item_id', filter.food_item_id);

  const url = `${API_BASE}/pantry/batches?${query}`;
  const res = await fetch(url);
  if (res.ok) return res.json();

  if (res.status === 404) {
    const legacyItems = await fetchPantryItems();
    return mapLegacyItemsToBatchRows(legacyItems);
  }

  throw new Error('Failed to fetch pantry batches');
}

export async function fetchRecipes(search = '') {
  const query = new URLSearchParams();
  if (search) query.set('q', search);

  const url = `${API_BASE}/recipes?${query}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch recipes');
  return res.json();
}

export async function fetchExternalPantryRecipes(limit = 8) {
  const url = `${API_BASE}/external/pantry-suggestions?limit=${encodeURIComponent(limit)}`;
  const res = await fetch(url);
  if (!res.ok) {
    if (res.status === 404) return [];
    throw new Error('Failed to fetch external pantry recipes');
  }
  const data = await res.json();
  return data?.external_recipes || [];
}

export async function fetchRecipeDetails(id) {
  const recipeRes = await fetch(`${API_BASE}/recipes/${id}`);
  if (!recipeRes.ok) throw new Error('Recipe not found');
  const recipe = await recipeRes.json();
  if (!recipe || recipe.error) throw new Error(recipe?.error || 'Recipe not found');

  const cookability = await fetch(`${API_BASE}/recipes/${id}/cookability`).then(r => r.ok ? r.json() : null);

  if (cookability) {
    recipe.cookability = cookability.final_score;
    recipe.missing_ingredients = cookability.missing_ingredients || [];
  }

  return recipe;
}

export async function quickAdd(name, tier = 'staple', location = null, expiryDate = null) {
  const body = { name, tier };
  if (location) body.location = location;
  if (expiryDate) body.expiry_date = expiryDate;

  const res = await fetch(`${API_BASE}/pantry/quick-add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;

  if (res.status === 404) {
    const fallbackPayload = {
      name,
      category_id: tierToCategoryId(tier),
      status: 'in_stock',
      quantity_level: 'some'
    };
    const legacyRes = await fetch(`${API_BASE}/pantry/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fallbackPayload)
    });
    const legacyBody = await legacyRes.json().catch(() => ({}));
    if (legacyRes.ok) return legacyBody;
    throw new Error(legacyBody.error || 'Quick add fallback failed');
  }

  throw new Error(data.error || 'Quick add failed');
}

export async function deleteItem(foodItemId) {
  const res = await fetch(`${API_BASE}/pantry/items/${foodItemId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete item');
  return res.json();
}

export async function updateBatch(batchId, updates) {
  const res = await fetch(`${API_BASE}/pantry/batches/${batchId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error('Failed to update batch');
  return res.json();
}

export async function generateDraftRecipes(payload) {
  const res = await fetch(`${API_BASE}/generate/draft`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Draft generation failed');
  return data.recipes || [];
}

export async function fetchCookableNow(limit = 10) {
  const res = await fetch(`${API_BASE}/generate/cookable-now?limit=${limit}`);
  if (!res.ok) throw new Error('Failed to fetch cookable recipes');
  const data = await res.json();
  return data.recipes || [];
}

export async function importRecipeFromUrl(url, save = false) {
  const res = await fetch(`${API_BASE}/recipes/import/url`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, save })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Import failed');
  return data;
}

export async function importRecipeFromPaste(text, save = false) {
  const res = await fetch(`${API_BASE}/recipes/import/paste`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, save })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Paste import failed');
  return data;
}

export async function saveRecipe(recipe) {
  const res = await fetch(`${API_BASE}/recipes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(recipe)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save recipe');
  return data;
}

export async function updateRecipe(id, updates) {
  const res = await fetch(`${API_BASE}/recipes/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error('Failed to update recipe');
  return res.json();
}

export async function deleteRecipe(id) {
  const res = await fetch(`${API_BASE}/recipes/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete recipe');
  return res.json();
}

export async function fetchExpiringSoon(days = 7) {
  const res = await fetch(`${API_BASE}/pantry/expiring-soon?days=${days}`);
  if (!res.ok) throw new Error('Failed to fetch expiring items');
  return res.json();
}

// --- Autosuggest ---
export async function fetchSuggestions(query) {
  if (!query || query.trim().length < 1) return [];
  const res = await fetch(`${API_BASE}/pantry/suggest?q=${encodeURIComponent(query.trim())}`);
  if (!res.ok) return [];
  return res.json();
}

// --- Shopping List ---
export async function fetchShoppingList() {
  const res = await fetch(`${API_BASE}/shopping`);
  if (!res.ok) throw new Error('Failed to fetch shopping list');
  return res.json();
}

export async function addShoppingItem(item) {
  const res = await fetch(`${API_BASE}/shopping`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(item)
  });
  if (!res.ok) throw new Error('Failed to add shopping item');
  return res.json();
}

export async function addShoppingFromRecipe(recipeId) {
  const res = await fetch(`${API_BASE}/shopping/from-recipe/${recipeId}`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to generate shopping list from recipe');
  return res.json();
}

export async function updateShoppingItem(id, updates) {
  const res = await fetch(`${API_BASE}/shopping/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error('Failed to update shopping item');
  return res.json();
}

export async function markBought(id) {
  const res = await fetch(`${API_BASE}/shopping/${id}/bought`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to mark as bought');
  return res.json();
}

export async function deleteShoppingItem(id) {
  const res = await fetch(`${API_BASE}/shopping/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete shopping item');
  return res.json();
}

export async function clearCheckedItems() {
  const res = await fetch(`${API_BASE}/shopping`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to clear checked items');
  return res.json();
}

// --- Preferences ---
export async function fetchPreferences(type = '') {
  const url = type ? `${API_BASE}/preferences?type=${type}` : `${API_BASE}/preferences`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Failed to fetch preferences');
  return res.json();
}

export async function addPreference(preference) {
  const res = await fetch(`${API_BASE}/preferences`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(preference)
  });
  if (!res.ok) throw new Error('Failed to add preference');
  return res.json();
}

export async function deletePreference(id) {
  const res = await fetch(`${API_BASE}/preferences/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete preference');
  return res.json();
}

export async function fetchExcludedIngredients() {
  const res = await fetch(`${API_BASE}/preferences/excluded-ingredients`);
  if (!res.ok) return [];
  return res.json();
}

// --- Vision (Photo Scanner) ---
export async function scanPhoto(imageBase64, mediaType = 'image/jpeg', location = 'fridge') {
  const res = await fetch(`${API_BASE}/vision/scan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: imageBase64, media_type: mediaType, location })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Photo scan failed');
  return data;
}

export async function scanAndAddPhoto(imageBase64, mediaType = 'image/jpeg', location = 'fridge') {
  const res = await fetch(`${API_BASE}/vision/scan-and-add`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: imageBase64, media_type: mediaType, location })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Photo scan and add failed');
  return data;
}
