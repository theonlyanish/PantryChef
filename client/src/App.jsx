import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  fetchPantryBatches,
  fetchRecipes,
  fetchRecipeDetails,
  quickAdd,
  fetchExternalPantryRecipes,
  fetchCookableNow,
  fetchMacroHistory,
  deleteItem,
  updateBatch,
  generateDraftRecipes,
  importRecipeFromUrl,
  importRecipeFromPaste,
  saveRecipe,
  updateRecipe,
  deleteRecipe,
  fetchExpiringSoon,
  fetchShoppingList,
  addShoppingItem,
  addShoppingFromRecipe,
  updateShoppingItem,
  markBought,
  deleteShoppingItem,
  clearCheckedItems,
  addPreference,
  deletePreference,
  fetchPreferences
} from './lib/api';
import { Icons } from './components/icons';
import { SidebarItem, BottomNavItem, getDaysUntil } from './components/ui';
import QuickAddForm from './components/QuickAddForm';
import CookMode from './components/CookMode';
import CookedDialog from './components/CookedDialog';
import NutritionEditor from './components/NutritionEditor';
import PhotoScanner from './components/PhotoScanner';
import RecipeDetail from './components/RecipeDetail';
import HomeScreen from './screens/HomeScreen';
import PantryScreen from './screens/PantryScreen';
import EngineScreen from './screens/EngineScreen';
import LibraryScreen from './screens/LibraryScreen';
import ShoppingScreen from './screens/ShoppingScreen';
import PlanScreen from './screens/PlanScreen';
import SettingsScreen from './screens/SettingsScreen';

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [selectedRecipe, setSelectedRecipe] = useState(null);
  const [cookMode, setCookMode] = useState(false);
  const [cookedDialogOpen, setCookedDialogOpen] = useState(false);

  // Data
  const [inventory, setInventory] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [cookableRecipes, setCookableRecipes] = useState([]);
  const [externalRecipes, setExternalRecipes] = useState([]);
  const [expiringSoon, setExpiringSoon] = useState([]);
  const [macroHistory, setMacroHistory] = useState(null);
  const [loading, setLoading] = useState(true);

  // Pantry filters
  const [pantryLocation, setPantryLocation] = useState('All');
  const [pantrySearch, setPantrySearch] = useState('');

  // Engine state
  const [engineMode, setEngineMode] = useState('match');
  const [onlyPantryReady, setOnlyPantryReady] = useState(false);
  // 'score' (cookability) or 'protein' (protein per serving, deterministic from ingredient data)
  const [cookableSort, setCookableSort] = useState('score');
  const cookableSortMounted = useRef(false);
  // Ingredient whose food item is open in the nutrition editor (null = closed)
  const [nutritionEditIngredient, setNutritionEditIngredient] = useState(null);
  const [genMode, setGenMode] = useState('use_what_i_have');
  const [genHero, setGenHero] = useState('');
  const [genServings, setGenServings] = useState(2);
  const [genDietary, setGenDietary] = useState([]);
  const [genDifficulty, setGenDifficulty] = useState('');
  const [genExcludes, setGenExcludes] = useState('');
  const [genLoading, setGenLoading] = useState(false);
  const [genResults, setGenResults] = useState([]);
  const [genError, setGenError] = useState('');

  // Library
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryFilter, setLibraryFilter] = useState('all');
  const [importMode, setImportMode] = useState(null);
  const [importUrl, setImportUrl] = useState('');
  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState(null);
  const [importLoading, setImportLoading] = useState(false);
  const [importError, setImportError] = useState('');
  const [libraryPreviewId, setLibraryPreviewId] = useState(null);
  const [libraryPreview, setLibraryPreview] = useState(null);
  const [libraryPreviewLoading, setLibraryPreviewLoading] = useState(false);

  // Quick Add
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddName, setQuickAddName] = useState('');
  const [quickAddLocation, setQuickAddLocation] = useState('');
  const [quickAddExpiry, setQuickAddExpiry] = useState('');
  const [toast, setToast] = useState(null);
  const quickAddInputRef = useRef(null);

  // Inventory editing
  const [editingBatch, setEditingBatch] = useState(null);

  // Shopping list
  const [shoppingItems, setShoppingItems] = useState([]);
  const [shoppingGrouped, setShoppingGrouped] = useState({});
  const [shoppingNewName, setShoppingNewName] = useState('');

  // Preferences
  const [preferences, setPreferences] = useState([]);

  // Vision scanner
  const [scannerOpen, setScannerOpen] = useState(false);

  const navItems = [
    { key: 'home', label: 'Home', icon: Icons.Dashboard },
    { key: 'pantry', label: 'Pantry', icon: Icons.Inventory },
    { key: 'generate', label: 'Engine', icon: Icons.Engine },
    { key: 'library', label: 'Library', icon: Icons.Vault },
    { key: 'plan', label: 'Plan', icon: Icons.Clock },
    { key: 'shopping', label: 'Shop', icon: Icons.Cart },
    { key: 'settings', label: 'Settings', short: 'Setup', icon: Icons.Gear }
  ];

  const showToast = useCallback((kind, message) => {
    setToast({ kind, message });
  }, []);

  const refreshInventory = useCallback(async () => {
    const [batchesData, cookableData, externalData, expiringData] = await Promise.all([
      fetchPantryBatches(),
      fetchCookableNow(6, cookableSort),
      fetchExternalPantryRecipes(8),
      fetchExpiringSoon(7)
    ]);
    setInventory(batchesData);
    setCookableRecipes(cookableData);
    setExternalRecipes(externalData);
    setExpiringSoon(expiringData);
    // Cook log may have changed (this runs after "I cooked this"); best effort.
    fetchMacroHistory(8).then(setMacroHistory).catch(() => {});
    return batchesData;
  }, [cookableSort]);

  const refreshRecipes = useCallback(async (search = '') => {
    const [recipesData, cookableData] = await Promise.all([
      fetchRecipes(search),
      fetchCookableNow(6, cookableSort)
    ]);
    setRecipes(recipesData);
    setCookableRecipes(cookableData);
    return recipesData;
  }, [cookableSort]);

  // Re-rank Cookable Now when the sort changes (initial load already fetched it).
  useEffect(() => {
    if (!cookableSortMounted.current) {
      cookableSortMounted.current = true;
      return;
    }
    fetchCookableNow(6, cookableSort)
      .then(setCookableRecipes)
      .catch(() => { /* keep the previous list */ });
  }, [cookableSort]);

  const refreshShopping = useCallback(async () => {
    try {
      const data = await fetchShoppingList();
      setShoppingItems(data.items || []);
      setShoppingGrouped(data.grouped || {});
    } catch { /* shopping table may not exist yet */ }
  }, []);

  const refreshPreferences = useCallback(async () => {
    try {
      const data = await fetchPreferences();
      setPreferences(data);
    } catch { /* preferences table may not exist yet */ }
  }, []);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        // External recipe suggestions hit a third-party API and can take
        // several seconds; never hold the whole UI on them.
        fetchExternalPantryRecipes(8)
          .then(setExternalRecipes)
          .catch(() => setExternalRecipes([]));
        fetchMacroHistory(8).then(setMacroHistory).catch(() => setMacroHistory(null));
        const [batchesData, recipesData, cookableData, expiringData] = await Promise.all([
          fetchPantryBatches(),
          fetchRecipes(),
          fetchCookableNow(6, cookableSort),
          fetchExpiringSoon(7)
        ]);
        setInventory(batchesData);
        setRecipes(recipesData);
        setCookableRecipes(cookableData);
        setExpiringSoon(expiringData);
        refreshShopping();
        refreshPreferences();
      } catch (err) {
        console.error("Failed to load data", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [refreshShopping, refreshPreferences]);

  useEffect(() => {
    if (quickAddOpen) quickAddInputRef.current?.focus();
  }, [quickAddOpen]);

  // Home-screen shortcuts from the PWA manifest: /?action=scan or /?action=add
  useEffect(() => {
    const action = new URLSearchParams(window.location.search).get('action');
    if (!action) return;
    if (action === 'scan') { setActiveTab('pantry'); setScannerOpen(true); }
    if (action === 'add') { setActiveTab('pantry'); setQuickAddOpen(true); }
    window.history.replaceState({}, '', window.location.pathname);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  // --- Handlers ---

  const handleNavigate = (tab) => {
    setActiveTab(tab);
    setSelectedRecipe(null);
  };

  const handleRecipeSelect = async (recipeSummary) => {
    try {
      const fullRecipe = await fetchRecipeDetails(recipeSummary.id || recipeSummary.recipe_id);
      setSelectedRecipe(fullRecipe);
      setCookMode(false);
    } catch (err) {
      console.error("Failed to load recipe details", err);
    }
  };

  const handleLibraryPreview = useCallback(async (recipeSummary) => {
    if (!recipeSummary) {
      setLibraryPreviewId(null);
      setLibraryPreview(null);
      return;
    }

    const previewId = recipeSummary.id || recipeSummary.recipe_id;
    setLibraryPreviewId(previewId);
    setLibraryPreviewLoading(true);

    try {
      const fullRecipe = await fetchRecipeDetails(previewId);
      setLibraryPreview(fullRecipe);
    } catch (err) {
      console.error("Failed to load library preview", err);
      setLibraryPreview(recipeSummary);
    } finally {
      setLibraryPreviewLoading(false);
    }
  }, []);

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    const name = quickAddName.trim();
    if (!name) return;
    try {
      await quickAdd(name, 'staple', quickAddLocation || null, quickAddExpiry || null);
      setQuickAddName('');
      setQuickAddLocation('');
      setQuickAddExpiry('');
      showToast('success', `"${name}" added to pantry`);
      await refreshInventory();
      quickAddInputRef.current?.focus();
    } catch (err) {
      showToast('error', 'Quick add failed');
    }
  };

  const handleDeleteItem = async (foodItemId, name) => {
    if (!confirm(`Remove "${name}" from pantry?`)) return;
    try {
      await deleteItem(foodItemId);
      showToast('success', `"${name}" removed`);
      await refreshInventory();
    } catch (err) {
      showToast('error', 'Failed to remove item');
    }
  };

  const handleUpdateBatch = async (batchId, updates) => {
    try {
      await updateBatch(batchId, updates);
      showToast('success', 'Item updated');
      setEditingBatch(null);
      await refreshInventory();
    } catch (err) {
      showToast('error', 'Failed to update item');
    }
  };

  const handleToggleFavorite = async (recipeId, currentFav) => {
    try {
      await updateRecipe(recipeId, { is_favorite: currentFav ? 0 : 1 });
      if (selectedRecipe?.id === recipeId) {
        setSelectedRecipe(prev => ({ ...prev, is_favorite: currentFav ? 0 : 1 }));
      }
      if (libraryPreview?.id === recipeId) {
        setLibraryPreview(prev => prev ? { ...prev, is_favorite: currentFav ? 0 : 1 } : prev);
      }
      await refreshRecipes(librarySearch);
      showToast('success', currentFav ? 'Removed from favorites' : 'Added to favorites');
    } catch (err) {
      showToast('error', 'Failed to toggle favorite');
    }
  };

  const handleDeleteRecipe = async (recipeId) => {
    if (!confirm('Delete this recipe?')) return;
    try {
      await deleteRecipe(recipeId);
      setSelectedRecipe(null);
      if (libraryPreview?.id === recipeId) {
        setLibraryPreview(null);
        setLibraryPreviewId(null);
      }
      await refreshRecipes(librarySearch);
      showToast('success', 'Recipe deleted');
    } catch (err) {
      showToast('error', 'Failed to delete recipe');
    }
  };

  const handleGenerate = async () => {
    setGenLoading(true);
    setGenError('');
    setGenResults([]);
    try {
      const payload = {
        mode: genMode,
        hero_ingredient: genMode === 'feature_ingredient' ? genHero : null,
        servings: Number(genServings) || 2,
        filters: {},
        excludes: genExcludes ? genExcludes.split(',').map(s => s.trim()).filter(Boolean) : []
      };
      if (genDietary.length > 0) payload.filters.dietary = genDietary;
      if (genDifficulty) payload.filters.difficulty = genDifficulty;

      const results = await generateDraftRecipes(payload);
      setGenResults(results);
      if (results.length === 0) setGenError('No recipes generated. Try different settings.');
    } catch (err) {
      setGenError(err.message);
    } finally {
      setGenLoading(false);
    }
  };

  const handleSaveDraft = async (recipe) => {
    try {
      await saveRecipe({ ...recipe, ai_generated: true });
      showToast('success', `"${recipe.title}" saved to library`);
      await refreshRecipes();
    } catch (err) {
      showToast('error', 'Failed to save recipe');
    }
  };

  const handleUseItUp = async (mode) => {
    setActiveTab('generate');
    setEngineMode('ai');
    setGenMode(mode === 'combine' ? 'use_it_up' : 'use_what_i_have');
    setSelectedRecipe(null);
  };

  const handleOpenEngine = () => {
    setActiveTab('generate');
    setEngineMode('match');
    setSelectedRecipe(null);
  };

  const handleImportUrl = async () => {
    if (!importUrl.trim()) return;
    setImportLoading(true);
    setImportError('');
    try {
      const result = await importRecipeFromUrl(importUrl.trim(), false);
      setImportPreview(result.preview);
    } catch (err) {
      setImportError(err.message);
    } finally {
      setImportLoading(false);
    }
  };

  const handleImportPaste = async () => {
    if (!importText.trim()) return;
    setImportLoading(true);
    setImportError('');
    try {
      const result = await importRecipeFromPaste(importText.trim(), false);
      setImportPreview(result.preview);
    } catch (err) {
      setImportError(err.message);
    } finally {
      setImportLoading(false);
    }
  };

  const handleSaveImport = async () => {
    setImportLoading(true);
    setImportError('');
    try {
      if (importMode === 'url') {
        await importRecipeFromUrl(importUrl.trim(), true);
      } else {
        await importRecipeFromPaste(importText.trim(), true);
      }
      showToast('success', `"${importPreview.title}" imported`);
      setImportMode(null);
      setImportUrl('');
      setImportText('');
      setImportPreview(null);
      const freshRecipes = await refreshRecipes();
      if (freshRecipes.length > 0) {
        await handleLibraryPreview(freshRecipes[0]);
      }
    } catch (err) {
      setImportError(err.message);
    } finally {
      setImportLoading(false);
    }
  };

  // Shopping handlers
  const handleAddShoppingItem = async (e) => {
    e.preventDefault();
    const name = shoppingNewName.trim();
    if (!name) return;
    try {
      await addShoppingItem({ name });
      setShoppingNewName('');
      showToast('success', `"${name}" added to shopping list`);
      await refreshShopping();
    } catch (err) {
      showToast('error', 'Failed to add shopping item');
    }
  };

  const handleToggleShoppingItem = async (id, currentChecked) => {
    try {
      await updateShoppingItem(id, { checked: !currentChecked });
      await refreshShopping();
    } catch (err) {
      showToast('error', 'Failed to update item');
    }
  };

  const handleMarkBought = async (id) => {
    try {
      await markBought(id);
      showToast('success', 'Marked as bought and added to pantry');
      await Promise.all([refreshShopping(), refreshInventory()]);
    } catch (err) {
      showToast('error', 'Failed to mark as bought');
    }
  };

  const handleDeleteShoppingItem = async (id) => {
    try {
      await deleteShoppingItem(id);
      await refreshShopping();
    } catch (err) {
      showToast('error', 'Failed to remove item');
    }
  };

  const handleClearChecked = async () => {
    try {
      await clearCheckedItems();
      showToast('success', 'Checked items cleared');
      await refreshShopping();
    } catch (err) {
      showToast('error', 'Failed to clear items');
    }
  };

  const handleAddFromRecipe = async (recipeId) => {
    try {
      const result = await addShoppingFromRecipe(recipeId);
      showToast('success', `${result.added_count} missing ingredients added to shopping list`);
      await refreshShopping();
    } catch (err) {
      showToast('error', 'Failed to generate shopping list');
    }
  };

  // Preference handlers
  const handleMoreLikeThis = async (recipeId, recipeName) => {
    try {
      await addPreference({ preference_type: 'like_recipe', target_id: recipeId, target_name: recipeName });
      showToast('success', `Noted: more like "${recipeName}"`);
      await refreshPreferences();
    } catch (err) {
      showToast('error', 'Failed to save preference');
    }
  };

  const handleNeverSuggest = async (recipeId, recipeName) => {
    try {
      await addPreference({ preference_type: 'dislike_recipe', target_id: recipeId, target_name: recipeName });
      showToast('success', `Won't suggest "${recipeName}" again`);
      await refreshPreferences();
    } catch (err) {
      showToast('error', 'Failed to save preference');
    }
  };

  const handleRemovePreference = async (id) => {
    try {
      await deletePreference(id);
      await refreshPreferences();
    } catch (err) {
      showToast('error', 'Failed to remove preference');
    }
  };

  const handleLibrarySearch = async (query) => {
    setLibrarySearch(query);
    await refreshRecipes(query);
  };

  const handleFinishCook = () => {
    setCookMode(false);
    showToast('success', 'Recipe complete!');
    setCookedDialogOpen(true);
  };

  // --- Computed ---

  const filteredInventory = useMemo(() => {
    let items = inventory;
    if (pantryLocation !== 'All') {
      items = items.filter(i => i.location?.toLowerCase() === pantryLocation.toLowerCase());
    }
    if (pantrySearch.trim()) {
      const q = pantrySearch.toLowerCase();
      items = items.filter(i => i.food_item_name?.toLowerCase().includes(q));
    }
    return items;
  }, [inventory, pantryLocation, pantrySearch]);

  const visibleCookableRecipes = useMemo(() => {
    if (!onlyPantryReady) return cookableRecipes;
    return cookableRecipes.filter((r) => (r.missing_ingredients?.length || 0) === 0);
  }, [cookableRecipes, onlyPantryReady]);

  const visibleExternalRecipes = useMemo(() => {
    if (!onlyPantryReady) return externalRecipes;
    return externalRecipes.filter((r) => (r.missing_ingredients?.length || 0) === 0);
  }, [externalRecipes, onlyPantryReady]);

  const filteredRecipes = useMemo(() => {
    if (libraryFilter === 'favorites') return recipes.filter(r => r.is_favorite);
    if (libraryFilter === 'ai') return recipes.filter(r => r.ai_generated);
    return recipes;
  }, [recipes, libraryFilter]);

  const dashboardStats = useMemo(() => {
    const expCount = inventory.filter(i => {
      if (!i.expiry_date) return false;
      return getDaysUntil(i.expiry_date) <= 5;
    }).length;
    const low = inventory.filter(i => i.quantity <= 1 || i.state === 'opened').length;
    const ready = cookableRecipes.filter(i => (i.missing_ingredients?.length || 0) === 0).length;
    return { expiringSoon: expCount, total: inventory.length, low, ready };
  }, [inventory, cookableRecipes]);

  const pantryLocationOptions = useMemo(() => {
    const base = [
      { label: 'All', count: inventory.length },
      { label: 'Fridge', count: inventory.filter(item => item.location?.toLowerCase() === 'fridge').length },
      { label: 'Pantry', count: inventory.filter(item => item.location?.toLowerCase() === 'pantry').length },
      { label: 'Freezer', count: inventory.filter(item => item.location?.toLowerCase() === 'freezer').length }
    ];
    return base;
  }, [activeTab]);

  const pantryWatchlist = useMemo(() => {
    return inventory
      .filter(item => item.quantity <= 1 || item.state === 'opened' || (item.expiry_date && getDaysUntil(item.expiry_date) <= 5))
      .slice(0, 6);
  }, [inventory]);

  const expiryQueue = useMemo(() => {
    const source = expiringSoon.length
      ? expiringSoon
      : inventory.filter(item => item.expiry_date);

    return [...source]
      .map(item => ({
        ...item,
        expiryDays: item.expiry_days ?? getDaysUntil(item.expiry_date)
      }))
      .sort((a, b) => {
        const aDays = a.expiryDays ?? Number.MAX_SAFE_INTEGER;
        const bDays = b.expiryDays ?? Number.MAX_SAFE_INTEGER;
        return aDays - bDays;
      })
      .slice(0, 6);
  }, [expiringSoon, inventory]);

  const activeNavLabel = useMemo(() => {
    if (activeTab === 'home') return 'Kitchen Health';
    if (activeTab === 'pantry') return 'Pantry Desk';
    if (activeTab === 'generate') return 'Kitchen Engine';
    if (activeTab === 'library') return 'Recipe Library';
    if (activeTab === 'plan') return 'Weekly Plan';
    if (activeTab === 'shopping') return 'Shopping List';
    if (activeTab === 'settings') return 'Settings';
    return 'PantryChef';
  }, [activeTab]);

  useEffect(() => {
    if (selectedRecipe || activeTab !== 'library') return;

    if (filteredRecipes.length === 0) {
      setLibraryPreviewId(null);
      setLibraryPreview(null);
      return;
    }

    const hasCurrentPreview = filteredRecipes.some(recipe => recipe.id === libraryPreviewId);
    if (!hasCurrentPreview) {
      handleLibraryPreview(filteredRecipes[0]);
    }
  }, [activeTab, filteredRecipes, libraryPreviewId, selectedRecipe, handleLibraryPreview]);

  const quickAddForm = (
    <QuickAddForm
      inputRef={quickAddInputRef}
      name={quickAddName}
      onNameChange={setQuickAddName}
      location={quickAddLocation}
      onLocationChange={setQuickAddLocation}
      expiry={quickAddExpiry}
      onExpiryChange={setQuickAddExpiry}
      onSubmit={handleQuickAdd}
      onClose={() => setQuickAddOpen(false)}
    />
  );

  // ============================
  // MAIN RENDER
  // ============================

  if (loading && !inventory.length) {
    return <div className="flex min-h-screen items-center justify-center text-slate-400 font-bold">Loading kitchen health...</div>;
  }

  return (
    <div className="min-h-screen overflow-x-hidden text-slate-700 selection:bg-teal-100/70">
      {cookMode && (
        <CookMode
          recipe={selectedRecipe}
          onClose={() => setCookMode(false)}
          onFinish={handleFinishCook}
        />
      )}

      {nutritionEditIngredient?.food_item_id && (
        <NutritionEditor
          foodItemId={nutritionEditIngredient.food_item_id}
          ingredientLabel={nutritionEditIngredient.food_item_name || nutritionEditIngredient.raw_text}
          onClose={() => setNutritionEditIngredient(null)}
          onSaved={async () => {
            // Macros changed for every recipe using this item: refresh the open
            // recipe's strip and the Cookable Now protein chips.
            if (selectedRecipe) await handleRecipeSelect(selectedRecipe);
            fetchCookableNow(6, cookableSort).then(setCookableRecipes).catch(() => {});
            showToast('success', 'Nutrition saved');
          }}
        />
      )}

      {cookedDialogOpen && selectedRecipe && (
        <CookedDialog
          recipe={selectedRecipe}
          onClose={() => setCookedDialogOpen(false)}
          onLogged={refreshInventory}
        />
      )}

      {scannerOpen && (
        <PhotoScanner
          onClose={() => setScannerOpen(false)}
          onAdded={async () => { await refreshInventory(); refreshShopping(); }}
          showToast={showToast}
        />
      )}

      {toast && (
        <div className={`fixed right-4 top-4 z-50 rounded-2xl border px-4 py-3 text-sm font-bold shadow-lg ${
          toast.kind === 'success' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-rose-200 bg-rose-50 text-rose-700'
        }`}>
          {toast.message}
        </div>
      )}

      <nav className="nav-surface fixed inset-y-4 left-4 z-20 hidden w-72 flex-col rounded-[32px] p-5 lg:flex">
        <div className="flex items-center gap-3 px-2 pb-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-600 text-white shadow-lg shadow-teal-950/10">
            <Icons.Vault size={24} />
          </div>
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">PantryChef</p>
            <p className="text-lg font-black text-slate-900">Kitchen workspace</p>
          </div>
        </div>

        <div className="mt-2 flex-1 space-y-2">
          {navItems.map(item => (
            <SidebarItem
              key={item.key}
              icon={item.icon}
              label={item.label}
              active={activeTab === item.key}
              onClick={() => handleNavigate(item.key)}
            />
          ))}
        </div>

        <div className="mt-6 rounded-[28px] bg-slate-50/90 p-4">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Local sync</p>
          <div className="mt-3 flex items-center gap-3">
            <div className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            <span className="text-sm font-bold text-slate-600">SQLite database active</span>
          </div>
        </div>
      </nav>

      {!selectedRecipe && (
        <div className="sticky top-0 z-20 px-4 pt-[calc(1rem+env(safe-area-inset-top))] lg:hidden">
          <div className="nav-surface rounded-[28px] px-4 py-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">PantryChef</p>
                <h1 className="truncate text-2xl font-black text-slate-900">{activeNavLabel}</h1>
              </div>
              <div className="flex shrink-0 gap-2">
                <button
                  onClick={() => setScannerOpen(true)}
                  className="flex h-11 w-11 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-700"
                  title="Scan pantry or receipt"
                  aria-label="Scan pantry or receipt"
                >
                  <Icons.Camera size={18} />
                </button>
                <button
                  onClick={() => {
                    if (activeTab !== 'home' && activeTab !== 'pantry') setActiveTab('pantry');
                    setQuickAddOpen(v => !v);
                  }}
                  className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-white"
                  title="Quick add"
                  aria-label="Quick add"
                >
                  <Icons.Plus size={18} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <main className="w-full px-4 pb-32 pt-4 md:px-6 lg:pl-[21rem] lg:pr-10 lg:pb-12 lg:pt-8">
        <div className="mx-auto max-w-[1500px]">
          {selectedRecipe ? (
            <RecipeDetail
              recipe={selectedRecipe}
              onBack={() => setSelectedRecipe(null)}
              onToggleFavorite={handleToggleFavorite}
              onDeleteRecipe={handleDeleteRecipe}
              onAddFromRecipe={handleAddFromRecipe}
              onMoreLikeThis={handleMoreLikeThis}
              onNeverSuggest={handleNeverSuggest}
              onStartCook={() => setCookMode(true)}
              onCooked={() => setCookedDialogOpen(true)}
              onEditNutrition={(ingredient) => setNutritionEditIngredient(ingredient)}
              onRecipeUpdated={async (updated) => {
                // Linking changed cookability/macros: reload the full recipe (with cookability)
                // and refresh the lists that depend on links.
                if (updated?.id) await handleRecipeSelect({ id: updated.id });
                refreshRecipes().catch(() => {});
              }}
            />
          ) : (
            <>
              {activeTab === 'home' && (
                <HomeScreen
                  dashboardStats={dashboardStats}
                  expiryQueue={expiryQueue}
                  cookableRecipes={cookableRecipes}
                  macroHistory={macroHistory}
                  pantryWatchlist={pantryWatchlist}
                  quickAddOpen={quickAddOpen}
                  quickAddForm={quickAddForm}
                  onOpenQuickAdd={() => setQuickAddOpen(true)}
                  onOpenEngine={handleOpenEngine}
                  onRecipeSelect={handleRecipeSelect}
                  onUseItUp={handleUseItUp}
                />
              )}
              {activeTab === 'pantry' && (
                <PantryScreen
                  pantryLocationOptions={pantryLocationOptions}
                  pantryLocation={pantryLocation}
                  setPantryLocation={setPantryLocation}
                  pantrySearch={pantrySearch}
                  setPantrySearch={setPantrySearch}
                  filteredInventory={filteredInventory}
                  editingBatch={editingBatch}
                  setEditingBatch={setEditingBatch}
                  onUpdateBatch={handleUpdateBatch}
                  onDeleteItem={handleDeleteItem}
                  quickAddOpen={quickAddOpen}
                  onToggleQuickAdd={() => setQuickAddOpen(v => !v)}
                  quickAddForm={quickAddForm}
                  onOpenScanner={() => setScannerOpen(true)}
                />
              )}
              {activeTab === 'generate' && (
                <EngineScreen
                  engineMode={engineMode}
                  setEngineMode={setEngineMode}
                  onlyPantryReady={onlyPantryReady}
                  setOnlyPantryReady={setOnlyPantryReady}
                  cookableSort={cookableSort}
                  setCookableSort={setCookableSort}
                  genMode={genMode}
                  setGenMode={setGenMode}
                  genHero={genHero}
                  setGenHero={setGenHero}
                  genServings={genServings}
                  setGenServings={setGenServings}
                  genDietary={genDietary}
                  setGenDietary={setGenDietary}
                  genDifficulty={genDifficulty}
                  setGenDifficulty={setGenDifficulty}
                  genExcludes={genExcludes}
                  setGenExcludes={setGenExcludes}
                  genLoading={genLoading}
                  genResults={genResults}
                  genError={genError}
                  onGenerate={handleGenerate}
                  onSaveDraft={handleSaveDraft}
                  dashboardStats={dashboardStats}
                  expiryQueue={expiryQueue}
                  visibleCookableRecipes={visibleCookableRecipes}
                  visibleExternalRecipes={visibleExternalRecipes}
                  onRecipeSelect={handleRecipeSelect}
                />
              )}
              {activeTab === 'library' && (
                <LibraryScreen
                  librarySearch={librarySearch}
                  onLibrarySearch={handleLibrarySearch}
                  libraryFilter={libraryFilter}
                  setLibraryFilter={setLibraryFilter}
                  filteredRecipes={filteredRecipes}
                  importMode={importMode}
                  setImportMode={setImportMode}
                  importUrl={importUrl}
                  setImportUrl={setImportUrl}
                  importText={importText}
                  setImportText={setImportText}
                  importPreview={importPreview}
                  setImportPreview={setImportPreview}
                  importError={importError}
                  setImportError={setImportError}
                  importLoading={importLoading}
                  onImportUrl={handleImportUrl}
                  onImportPaste={handleImportPaste}
                  onSaveImport={handleSaveImport}
                  libraryPreview={libraryPreview}
                  libraryPreviewId={libraryPreviewId}
                  libraryPreviewLoading={libraryPreviewLoading}
                  onPreview={handleLibraryPreview}
                  onRecipeSelect={handleRecipeSelect}
                  onToggleFavorite={handleToggleFavorite}
                  onDeleteRecipe={handleDeleteRecipe}
                />
              )}
              {activeTab === 'shopping' && (
                <ShoppingScreen
                  shoppingItems={shoppingItems}
                  shoppingGrouped={shoppingGrouped}
                  shoppingNewName={shoppingNewName}
                  setShoppingNewName={setShoppingNewName}
                  onAddItem={handleAddShoppingItem}
                  onToggleItem={handleToggleShoppingItem}
                  onMarkBought={handleMarkBought}
                  onDeleteItem={handleDeleteShoppingItem}
                  onClearChecked={handleClearChecked}
                />
              )}
              {activeTab === 'plan' && (
                <PlanScreen
                  recipes={recipes}
                  onRecipeSelect={handleRecipeSelect}
                  onShoppingChanged={refreshShopping}
                  onCooked={refreshInventory}
                  showToast={showToast}
                />
              )}
              {activeTab === 'settings' && (
                <SettingsScreen
                  showToast={showToast}
                  onRestored={async () => {
                    // The database file was swapped: reload everything from it.
                    setSelectedRecipe(null);
                    await Promise.all([refreshInventory(), refreshRecipes(), refreshShopping(), refreshPreferences()]);
                  }}
                />
              )}
            </>
          )}
        </div>
      </main>

      {!selectedRecipe && (
        <div className="fixed bottom-3 left-3 right-3 z-20 pb-[env(safe-area-inset-bottom)] lg:hidden">
          <div className="nav-surface flex gap-1 rounded-[28px] p-1.5">
            {navItems.map(item => (
              <BottomNavItem
                key={item.key}
                icon={item.icon}
                label={item.short || item.label}
                active={activeTab === item.key}
                onClick={() => handleNavigate(item.key)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
