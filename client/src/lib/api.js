const viteApiBase = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_API_BASE)
  ? import.meta.env.VITE_API_BASE
  : '';
const API_BASE = viteApiBase
  || (typeof window !== 'undefined' && window.location.port === '5173'
    ? 'http://localhost:3000/api'
    : '/api');

// If an API token is saved (Settings screen), send it on every request.
function getApiToken() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage.getItem('pantry_api_token') : null;
  } catch {
    return null;
  }
}

async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const token = getApiToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    throw new Error('Unauthorized (401). Add or update your API token in Settings.');
  }
  return res;
}

export async function fetchPantryItems(filter = {}) {
  const query = new URLSearchParams();
  if (filter.status) query.set('status', filter.status);
  if (filter.category) query.set('category', filter.category);

  const url = `${API_BASE}/pantry/items?${query}`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error('Failed to fetch pantry items');
  return res.json();
}

export async function fetchPantryBatches(filter = {}) {
  const query = new URLSearchParams();
  if (filter.location) query.set('location', filter.location);
  if (filter.food_item_id) query.set('food_item_id', filter.food_item_id);

  const url = `${API_BASE}/pantry/batches?${query}`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error('Failed to fetch pantry batches');
  return res.json();
}

export async function fetchRecipes(search = '') {
  const query = new URLSearchParams();
  if (search) query.set('q', search);

  const url = `${API_BASE}/recipes?${query}`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error('Failed to fetch recipes');
  return res.json();
}

export async function fetchExternalPantryRecipes(limit = 8) {
  const url = `${API_BASE}/external/pantry-suggestions?limit=${encodeURIComponent(limit)}`;
  const res = await apiFetch(url);
  if (!res.ok) {
    if (res.status === 404) return [];
    throw new Error('Failed to fetch external pantry recipes');
  }
  const data = await res.json();
  return data?.external_recipes || [];
}

export async function fetchRecipeDetails(id) {
  const recipeRes = await apiFetch(`${API_BASE}/recipes/${id}`);
  if (!recipeRes.ok) throw new Error('Recipe not found');
  const recipe = await recipeRes.json();
  if (!recipe || recipe.error) throw new Error(recipe?.error || 'Recipe not found');

  const cookability = await apiFetch(`${API_BASE}/recipes/${id}/cookability`).then(r => r.ok ? r.json() : null);

  if (cookability) {
    recipe.cookability = cookability.final_score;
    recipe.missing_ingredients = cookability.missing_ingredients || [];
  }

  return recipe;
}

export async function quickAdd(name, tier = 'staple', location = null, expiryDate = null, extra = {}) {
  const body = { name, tier };
  if (location) body.location = location;
  if (expiryDate) body.expiry_date = expiryDate;
  if (extra.quantity != null) body.quantity = extra.quantity;
  if (extra.unit_ucum) body.unit_ucum = extra.unit_ucum;

  const res = await apiFetch(`${API_BASE}/pantry/quick-add`, {
    method: 'POST',
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;

  throw new Error(data.error || 'Quick add failed');
}

export async function deleteItem(foodItemId) {
  const res = await apiFetch(`${API_BASE}/pantry/items/${foodItemId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete item');
  return res.json();
}

export async function updateBatch(batchId, updates) {
  const res = await apiFetch(`${API_BASE}/pantry/batches/${batchId}`, {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error('Failed to update batch');
  return res.json();
}

export async function generateDraftRecipes(payload) {
  const res = await apiFetch(`${API_BASE}/generate/draft`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Draft generation failed');
  return data.recipes || [];
}

export async function fetchCookableNow(limit = 10, sort = 'score') {
  const params = new URLSearchParams({ limit: String(limit), sort });
  const res = await apiFetch(`${API_BASE}/generate/cookable-now?${params}`);
  if (!res.ok) throw new Error('Failed to fetch cookable recipes');
  const data = await res.json();
  return data.recipes || [];
}

export async function importRecipeFromUrl(url, save = false) {
  const res = await apiFetch(`${API_BASE}/recipes/import/url`, {
    method: 'POST',
    body: JSON.stringify({ url, save })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Import failed');
  return data;
}

export async function importRecipeFromPaste(text, save = false) {
  const res = await apiFetch(`${API_BASE}/recipes/import/paste`, {
    method: 'POST',
    body: JSON.stringify({ text, save })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Paste import failed');
  return data;
}

export async function saveRecipe(recipe) {
  const res = await apiFetch(`${API_BASE}/recipes`, {
    method: 'POST',
    body: JSON.stringify(recipe)
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Failed to save recipe');
  return data;
}

export async function updateRecipe(id, updates) {
  const res = await apiFetch(`${API_BASE}/recipes/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error('Failed to update recipe');
  return res.json();
}

export async function deleteRecipe(id) {
  const res = await apiFetch(`${API_BASE}/recipes/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete recipe');
  return res.json();
}

// "I cooked this": log a cook, decrement pantry quantities server-side.
export async function cookedRecipe(id, body) {
  const res = await apiFetch(`${API_BASE}/recipes/${id}/cooked`, {
    method: 'POST',
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to log cook');
  return data;
}

export async function fetchExpiringSoon(days = 7) {
  const res = await apiFetch(`${API_BASE}/pantry/expiring-soon?days=${days}`);
  if (!res.ok) throw new Error('Failed to fetch expiring items');
  return res.json();
}

// --- Autosuggest ---
export async function fetchSuggestions(query) {
  if (!query || query.trim().length < 1) return [];
  try {
    const res = await apiFetch(`${API_BASE}/pantry/suggest?q=${encodeURIComponent(query.trim())}`);
    if (!res.ok) return [];
    return res.json();
  } catch {
    // Autosuggest is best-effort — never surface errors (incl. 401) on keystroke.
    return [];
  }
}

// --- Shopping List ---
export async function fetchShoppingList() {
  const res = await apiFetch(`${API_BASE}/shopping`);
  if (!res.ok) throw new Error('Failed to fetch shopping list');
  return res.json();
}

export async function addShoppingItem(item) {
  const res = await apiFetch(`${API_BASE}/shopping`, {
    method: 'POST',
    body: JSON.stringify(item)
  });
  if (!res.ok) throw new Error('Failed to add shopping item');
  return res.json();
}

export async function addShoppingFromRecipe(recipeId) {
  const res = await apiFetch(`${API_BASE}/shopping/from-recipe/${recipeId}`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to generate shopping list from recipe');
  return res.json();
}

export async function updateShoppingItem(id, updates) {
  const res = await apiFetch(`${API_BASE}/shopping/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates)
  });
  if (!res.ok) throw new Error('Failed to update shopping item');
  return res.json();
}

export async function markBought(id) {
  const res = await apiFetch(`${API_BASE}/shopping/${id}/bought`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to mark as bought');
  return res.json();
}

export async function deleteShoppingItem(id) {
  const res = await apiFetch(`${API_BASE}/shopping/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete shopping item');
  return res.json();
}

export async function clearCheckedItems() {
  const res = await apiFetch(`${API_BASE}/shopping`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to clear checked items');
  return res.json();
}

// --- Preferences ---
export async function fetchPreferences(type = '') {
  const url = type ? `${API_BASE}/preferences?type=${type}` : `${API_BASE}/preferences`;
  const res = await apiFetch(url);
  if (!res.ok) throw new Error('Failed to fetch preferences');
  return res.json();
}

export async function addPreference(preference) {
  const res = await apiFetch(`${API_BASE}/preferences`, {
    method: 'POST',
    body: JSON.stringify(preference)
  });
  if (!res.ok) throw new Error('Failed to add preference');
  return res.json();
}

export async function deletePreference(id) {
  const res = await apiFetch(`${API_BASE}/preferences/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete preference');
  return res.json();
}

// --- Vision (Photo Scanner) ---
export async function scanPhoto(imageBase64, mediaType = 'image/jpeg', location = 'fridge') {
  const res = await apiFetch(`${API_BASE}/vision/scan`, {
    method: 'POST',
    body: JSON.stringify({ image: imageBase64, media_type: mediaType, location })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Photo scan failed');
  return data;
}

// --- Vision (Receipt Scanner) ---
export async function scanReceipt(payload) {
  const res = await apiFetch(`${API_BASE}/vision/scan-receipt`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 422) {
      throw new Error("Couldn't read that receipt. Try a clearer, well-lit photo of the itemized section.");
    }
    if (res.status === 503) {
      throw new Error(data.error || 'Receipt scanning is unavailable: no vision backend is configured on the server.');
    }
    throw new Error(data.error || 'Receipt scan failed');
  }
  return data;
}

// --- Nutrition overrides ------------------------------------------------------

export async function fetchFoodItemNutrition(foodItemId) {
  const res = await apiFetch(`${API_BASE}/nutrition/food-items/${foodItemId}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to load nutrition');
  return data;
}

export async function saveFoodItemNutrition(foodItemId, values) {
  const res = await apiFetch(`${API_BASE}/nutrition/food-items/${foodItemId}`, {
    method: 'PUT',
    body: JSON.stringify(values)
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to save nutrition');
  return data;
}

export async function resetFoodItemNutrition(foodItemId) {
  const res = await apiFetch(`${API_BASE}/nutrition/food-items/${foodItemId}`, { method: 'DELETE' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to reset nutrition');
  return data;
}

// --- Backup / restore ---------------------------------------------------------

export async function fetchBackups() {
  const res = await apiFetch(`${API_BASE}/backup`);
  if (!res.ok) throw new Error('Failed to list backups');
  return res.json();
}

/** Download a fresh snapshot of the database as a .sqlite file. */
export async function downloadBackup() {
  const res = await apiFetch(`${API_BASE}/backup/download`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Backup failed');
  }
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : 'pantry-backup.sqlite';
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename, bytes: blob.size };
}

/** Replace the database with a previously downloaded .sqlite file. */
export async function restoreBackup(file) {
  const res = await apiFetch(`${API_BASE}/backup/restore`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: file
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Restore failed');
  return data;
}

/** Weekly macro trend derived from the cook log. */
export async function fetchMacroHistory(weeks = 8) {
  const res = await apiFetch(`${API_BASE}/nutrition/history?weeks=${encodeURIComponent(weeks)}`);
  if (!res.ok) throw new Error('Failed to load macro history');
  return res.json();
}

/** Read a packet's nutrition panel photo into per-100 g values for the editor. */
export async function scanNutritionPanel(imageBase64, mediaType = 'image/jpeg') {
  const res = await apiFetch(`${API_BASE}/vision/scan-nutrition-panel`, {
    method: 'POST',
    body: JSON.stringify({ image_base64: imageBase64, media_type: mediaType })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 422) throw new Error(data.error || "Couldn't read that label. Try a straight-on, well-lit photo of the nutrition panel.");
    throw new Error(data.error || 'Label scan failed');
  }
  return data;
}

// --- Weekly plan --------------------------------------------------------------

async function planJson(res, fallback) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || fallback);
  return data;
}

export async function fetchPlanWeek(start) {
  const q = start ? `?start=${encodeURIComponent(start)}` : '';
  return planJson(await apiFetch(`${API_BASE}/plan${q}`), 'Failed to load plan');
}

export async function addPlanEntry(entry) {
  return planJson(await apiFetch(`${API_BASE}/plan`, { method: 'POST', body: JSON.stringify(entry) }), 'Failed to add to plan');
}

export async function updatePlanEntry(id, updates) {
  return planJson(await apiFetch(`${API_BASE}/plan/${id}`, { method: 'PATCH', body: JSON.stringify(updates) }), 'Failed to update plan');
}

export async function deletePlanEntry(id) {
  return planJson(await apiFetch(`${API_BASE}/plan/${id}`, { method: 'DELETE' }), 'Failed to remove from plan');
}

export async function fetchPlanShortfall(start) {
  const q = start ? `?start=${encodeURIComponent(start)}` : '';
  return planJson(await apiFetch(`${API_BASE}/plan/shopping${q}`), 'Failed to load shortfall');
}

export async function addPlanShortfallToShopping(start) {
  const q = start ? `?start=${encodeURIComponent(start)}` : '';
  return planJson(await apiFetch(`${API_BASE}/plan/shopping/add${q}`, { method: 'POST', body: '{}' }), 'Failed to add to shopping list');
}

export async function markPlanEntryCooked(id, body = {}) {
  return planJson(await apiFetch(`${API_BASE}/plan/${id}/cooked`, { method: 'POST', body: JSON.stringify(body) }), 'Failed to mark as cooked');
}

export async function unmarkPlanEntryCooked(id) {
  return planJson(await apiFetch(`${API_BASE}/plan/${id}/cooked`, { method: 'DELETE' }), 'Failed to undo');
}

// --- Ingredient linking -------------------------------------------------------

export async function fetchLinkSuggestions(q) {
  if (!q || !q.trim()) return [];
  try {
    const res = await apiFetch(`${API_BASE}/recipes/link-suggestions?q=${encodeURIComponent(q.trim())}`);
    if (!res.ok) return [];
    const data = await res.json();
    return data.results || [];
  } catch {
    return [];
  }
}

export async function autolinkIngredients(recipeId) {
  const res = await apiFetch(`${API_BASE}/recipes/${recipeId}/ingredients/autolink`, { method: 'POST', body: '{}' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Auto-link failed');
  return data;
}

export async function linkIngredient(recipeId, ingredientId, foodItemName) {
  const res = await apiFetch(`${API_BASE}/recipes/${recipeId}/ingredients/${ingredientId}`, {
    method: 'PATCH',
    body: JSON.stringify({ food_item_name: foodItemName })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Link failed');
  return data;
}

/**
 * Add several pantry items in one transaction (used by the scanner review step).
 * opts: { source, purchase_date, tick_shopping }
 */
export async function quickAddBatch(items, opts = {}) {
  const res = await apiFetch(`${API_BASE}/pantry/quick-add/batch`, {
    method: 'POST',
    body: JSON.stringify({ items, ...opts })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Batch add failed');
  return data;
}
