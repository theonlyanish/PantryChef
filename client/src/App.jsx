import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  fetchPantryBatches,
  fetchRecipes,
  fetchRecipeDetails,
  quickAdd,
  fetchExternalPantryRecipes,
  fetchCookableNow,
  deleteItem,
  updateBatch,
  generateDraftRecipes,
  importRecipeFromUrl,
  importRecipeFromPaste,
  saveRecipe,
  updateRecipe,
  deleteRecipe,
  fetchExpiringSoon,
  fetchSuggestions,
  fetchShoppingList,
  addShoppingItem,
  addShoppingFromRecipe,
  updateShoppingItem,
  markBought,
  deleteShoppingItem,
  clearCheckedItems,
  addPreference,
  deletePreference,
  fetchPreferences,
  scanPhoto,
  scanAndAddPhoto
} from './lib/api';

// --- Inline SVG Icons ---
const Icon = ({ path, size = 24, className = "" }) => (
  <svg width={size} height={size} viewBox="0 0 256 256" fill="currentColor" className={className} xmlns="http://www.w3.org/2000/svg">
    {path}
  </svg>
);

const Icons = {
  Dashboard: (props) => <Icon {...props} path={<path d="M216,40H40A16,16,0,0,0,24,56V200a16,16,0,0,0,16,16H216a16,16,0,0,0,16-16V56A16,16,0,0,0,216,40Zm0,16V104H136V56Zm-96,0V104H40V56Zm-80,64H120v80H40Zm176,80H136V120H216v80Z"/>} />,
  Inventory: (props) => <Icon {...props} path={<path d="M224,80H32A16,16,0,0,0,16,96V208a16,16,0,0,0,16,16H224a16,16,0,0,0,16-16V96A16,16,0,0,0,224,80Zm0,128H32V96H224V208ZM176,48a8,8,0,0,1-8,8H88a8,8,0,0,1,0-16h80A8,8,0,0,1,176,48Z"/>} />,
  Engine: (props) => <Icon {...props} path={<path d="M104,40V216a8,8,0,0,1-16,0V40a8,8,0,0,1,16,0Zm64,0V216a8,8,0,0,0,16,0V40a8,8,0,0,0-16,0ZM48,88H208a8,8,0,0,0,0-16H48a8,8,0,0,0,0,16Zm0,96H208a8,8,0,0,0,0-16H48a8,8,0,0,0,0,16Z"/>} />,
  Vault: (props) => <Icon {...props} path={<path d="M208,32H48A16,16,0,0,0,32,48V208a16,16,0,0,0,16,16H208a16,16,0,0,0,16-16V48A16,16,0,0,0,208,32Zm0,176H48V48H208V208ZM184,80a8,8,0,0,1-8,8H80a8,8,0,0,1,0-16h96A8,8,0,0,1,184,80Zm0,32a8,8,0,0,1-8,8H80a8,8,0,0,1,0-16h96A8,8,0,0,1,184,112Zm0,32a8,8,0,0,1-8,8H80a8,8,0,0,1,0-16h96A8,8,0,0,1,184,144Z"/>} />,
  Clock: (props) => <Icon {...props} path={<path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm64-88a8,8,0,0,1-8,8H128a8,8,0,0,1-8-8V72a8,8,0,0,1,16,0v48h48A8,8,0,0,1,192,128Z"/>} />,
  Back: (props) => <Icon {...props} path={<path d="M224,128a8,8,0,0,1-8,8H59.31l58.35,58.34a8,8,0,0,1-11.32,11.32l-72-72a8,8,0,0,1,0-11.32l72-72a8,8,0,0,1,11.32,11.32L59.31,120H216A8,8,0,0,1,224,128Z"/>} />,
  Plus: (props) => <Icon {...props} path={<path d="M208,120H136V48a8,8,0,0,0-16,0v72H48a8,8,0,0,0,0,16h72v72a8,8,0,0,0,16,0V136h72a8,8,0,0,0,0-16Z"/>} />,
  Flame: (props) => <Icon {...props} path={<path d="M183.1,82.5a73.89,73.89,0,0,0-25.7-33.1,8,8,0,0,0-11.4,1.8,59.3,59.3,0,0,1-47,25.6,8,8,0,0,0-7.3,11.6c6.2,12,14.3,21.5,14.3,39.6a44,44,0,1,1-88,0c0-26,11.7-47.3,20-59.5a8,8,0,0,0-12.8-9.6C12.4,94,8,114.7,8,128a120,120,0,0,0,240,0C248,110,230,86,183.1,82.5Z"/>} />,
  Star: (props) => <Icon {...props} path={<path d="M234.5,114.38l-45.1,39.36,13.51,58.6a16,16,0,0,1-23.84,17.34l-51.11-31-51.07,31a16,16,0,0,1-23.84-17.34l13.49-58.54L21.5,114.38a16,16,0,0,1,9.11-28.06l59.46-5.15,23.21-55.36a15.95,15.95,0,0,1,29.44,0h0L166,81.17l59.44,5.15a16,16,0,0,1,9.11,28.06Z"/>} />,
  Trash: (props) => <Icon {...props} path={<path d="M216,48H176V40a24,24,0,0,0-24-24H104A24,24,0,0,0,80,40v8H40a8,8,0,0,0,0,16h8V208a16,16,0,0,0,16,16H192a16,16,0,0,0,16-16V64h8a8,8,0,0,0,0-16ZM96,40a8,8,0,0,1,8-8h48a8,8,0,0,1,8,8v8H96Zm96,168H64V64H192ZM112,104v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Zm48,0v64a8,8,0,0,1-16,0V104a8,8,0,0,1,16,0Z"/>} />,
  Search: (props) => <Icon {...props} path={<path d="M229.66,218.34l-50.07-50.06a88.11,88.11,0,1,0-11.31,11.31l50.06,50.07a8,8,0,0,0,11.32-11.32ZM40,112a72,72,0,1,1,72,72A72.08,72.08,0,0,1,40,112Z"/>} />,
  Heart: (props) => <Icon {...props} path={<path d="M240,102c0,70-103.79,126.66-108.21,129a8,8,0,0,1-7.58,0C119.79,228.66,16,172,16,102A62.07,62.07,0,0,1,78,40c20.65,0,38.73,8.88,50,23.89C139.27,48.88,157.35,40,178,40A62.07,62.07,0,0,1,240,102Z"/>} />,
  Close: (props) => <Icon {...props} path={<path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/>} />,
  Import: (props) => <Icon {...props} path={<path d="M228,144v64a12,12,0,0,1-12,12H40a12,12,0,0,1-12-12V144a12,12,0,0,1,24,0v52H204V144a12,12,0,0,1,24,0Zm-108.49,4.49a12,12,0,0,0,17,0l40-40a12,12,0,0,0-17-17L140,111V32a12,12,0,0,0-24,0v79L96.49,91.51a12,12,0,0,0-17,17Z"/>} />,
  Check: (props) => <Icon {...props} path={<path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z"/>} />,
};

Icons.Cart = (props) => <Icon {...props} path={<path d="M222.14,58.87A8,8,0,0,0,216,56H54.68L49.79,29.14A16,16,0,0,0,34.05,16H16a8,8,0,0,0,0,16H34.05l36.16,193.14A24,24,0,0,0,80,248a24,24,0,1,0,0-48H187.17a24,24,0,1,0,22.58-16H95.35L88.86,152H196.1a16,16,0,0,0,15.74-13.14l18.31-73.14A8,8,0,0,0,222.14,58.87Z"/>} />;
Icons.Camera = (props) => <Icon {...props} path={<path d="M208,56H180.28L166.65,35.56A8,8,0,0,0,160,32H96a8,8,0,0,0-6.65,3.56L75.72,56H48A24,24,0,0,0,24,80V192a24,24,0,0,0,24,24H208a24,24,0,0,0,24-24V80A24,24,0,0,0,208,56Zm-80,120a44,44,0,1,1,44-44A44.05,44.05,0,0,1,128,176Z"/>} />;
Icons.ThumbUp = (props) => <Icon {...props} path={<path d="M234,80.12A24,24,0,0,0,216,72H160V56a40,40,0,0,0-40-40,8,8,0,0,0-7.16,4.42L75.06,96H32a16,16,0,0,0-16,16v88a16,16,0,0,0,16,16H204a24,24,0,0,0,23.82-21.12l12-96A24,24,0,0,0,234,80.12Z"/>} />;
Icons.ThumbDown = (props) => <Icon {...props} path={<path d="M239.82,157.12l-12-96A24,24,0,0,0,204,40H32A16,16,0,0,0,16,56v88a16,16,0,0,0,16,16H75.06l37.78,75.58A8,8,0,0,0,120,240a40,40,0,0,0,40-40V184h56a24,24,0,0,0,23.82-26.88Z"/>} />;

const AutosuggestInput = ({ value, onChange, onSelect, placeholder, className = '', inputRef }) => {
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const debounceRef = useRef(null);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleChange = (e) => {
    const val = e.target.value;
    onChange(val);
    setSelectedIndex(-1);

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(async () => {
      const trimmed = val.trim();
      if (trimmed.length >= 1) {
        const results = await fetchSuggestions(trimmed);
        setSuggestions(results);
        setShowSuggestions(results.length > 0);
      } else {
        setSuggestions([]);
        setShowSuggestions(false);
      }
    }, 200);
  };

  const handleSelect = (item) => {
    onChange(item.name);
    if (onSelect) onSelect(item);
    setShowSuggestions(false);
    setSuggestions([]);
  };

  const handleKeyDown = (e) => {
    if (!showSuggestions || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(i => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(i => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && selectedIndex >= 0) {
      e.preventDefault();
      handleSelect(suggestions[selectedIndex]);
    } else if (e.key === 'Escape') {
      setShowSuggestions(false);
    }
  };

  return (
    <div ref={wrapperRef} className="relative">
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onFocus={() => { if (suggestions.length > 0) setShowSuggestions(true); }}
        placeholder={placeholder}
        className={className}
        autoComplete="off"
      />
      {showSuggestions && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-48 overflow-auto rounded-2xl border border-slate-200 bg-white shadow-lg">
          {suggestions.map((item, idx) => (
            <button
              key={item.id}
              onClick={() => handleSelect(item)}
              className={`w-full px-4 py-2.5 text-left text-sm transition-colors ${
                idx === selectedIndex ? 'bg-teal-50 text-teal-800' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              <span className="font-bold">{item.name}</span>
              <span className="ml-2 text-[10px] font-black uppercase tracking-wider text-slate-400">{item.tier}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const getDaysUntil = (expiry) => {
  if (!expiry) return null;
  return Math.ceil((new Date(expiry) - new Date()) / (1000 * 60 * 60 * 24));
};

const getExpiryMeta = (expiry) => {
  const days = getDaysUntil(expiry);

  if (days == null) {
    return {
      days: null,
      label: 'No date',
      tone: 'bg-slate-100 text-slate-500 border-slate-200',
      short: 'No expiry'
    };
  }

  if (days < 0) {
    return {
      days,
      label: 'Overdue',
      tone: 'bg-rose-50 text-rose-700 border-rose-200',
      short: `${Math.abs(days)}d late`
    };
  }

  if (days <= 2) {
    return {
      days,
      label: 'Urgent',
      tone: 'bg-rose-50 text-rose-700 border-rose-200',
      short: `${days}d left`
    };
  }

  if (days <= 5) {
    return {
      days,
      label: 'Soon',
      tone: 'bg-amber-50 text-amber-700 border-amber-200',
      short: `${days}d left`
    };
  }

  return {
    days,
    label: 'Fresh',
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    short: `${days}d left`
  };
};

const formatMissingIngredients = (items = []) =>
  items
    .slice(0, 3)
    .map((item) => (typeof item === 'string' ? item : item.ingredient || item.food_item_name || item.name))
    .filter(Boolean)
    .join(', ');

const StatusBadge = ({ expiry }) => {
  const meta = getExpiryMeta(expiry);
  return (
    <span className={`px-2.5 py-1 text-[10px] font-black uppercase rounded-full border ${meta.tone}`}>
      {meta.label}
    </span>
  );
};

const SidebarItem = ({ icon: IconComp, label, active, onClick }) => (
  <button
    onClick={onClick}
    className={`w-full flex items-center space-x-3 px-4 py-3 rounded-xl transition-all ${
      active
        ? 'bg-teal-600 text-white shadow-lg shadow-teal-100'
        : 'text-slate-400 hover:bg-slate-50 hover:text-slate-900'
    }`}
  >
    <IconComp size={20} />
    <span className="font-bold text-sm tracking-tight">{label}</span>
  </button>
);

const BottomNavItem = ({ icon: IconComp, label, active, onClick }) => (
  <button
    onClick={onClick}
    className={`flex min-w-0 flex-1 flex-col items-center gap-1 rounded-2xl px-2 py-2 transition-all ${
      active ? 'bg-teal-600 text-white shadow-lg shadow-teal-950/10' : 'text-slate-500'
    }`}
  >
    <IconComp size={18} />
    <span className="truncate text-[10px] font-black uppercase tracking-[0.22em]">{label}</span>
  </button>
);

const Surface = ({ children, className = '', tone = 'default' }) => (
  <section className={`${tone === 'soft' ? 'workspace-panel-soft' : 'workspace-panel'} ${className}`}>
    {children}
  </section>
);

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [selectedRecipe, setSelectedRecipe] = useState(null);
  const [cookMode, setCookMode] = useState(false);
  const [cookStep, setCookStep] = useState(0);

  // Data
  const [inventory, setInventory] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [cookableRecipes, setCookableRecipes] = useState([]);
  const [externalRecipes, setExternalRecipes] = useState([]);
  const [expiringSoon, setExpiringSoon] = useState([]);
  const [loading, setLoading] = useState(true);

  // Pantry filters
  const [pantryLocation, setPantryLocation] = useState('All');
  const [pantrySearch, setPantrySearch] = useState('');

  // Engine state
  const [engineMode, setEngineMode] = useState('match');
  const [onlyPantryReady, setOnlyPantryReady] = useState(false);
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
  const [scannerLocation, setScannerLocation] = useState('fridge');
  const [scanResults, setScanResults] = useState(null);
  const [scanLoading, setScanLoading] = useState(false);
  const fileInputRef = useRef(null);

  const navItems = [
    { key: 'home', label: 'Dashboard', icon: Icons.Dashboard },
    { key: 'pantry', label: 'Pantry', icon: Icons.Inventory },
    { key: 'generate', label: 'Engine', icon: Icons.Engine },
    { key: 'library', label: 'Library', icon: Icons.Vault },
    { key: 'shopping', label: 'Shop', icon: Icons.Cart }
  ];

  const showToast = useCallback((kind, message) => {
    setToast({ kind, message });
  }, []);

  const refreshInventory = useCallback(async () => {
    const [batchesData, cookableData, externalData, expiringData] = await Promise.all([
      fetchPantryBatches(),
      fetchCookableNow(6),
      fetchExternalPantryRecipes(8),
      fetchExpiringSoon(7)
    ]);
    setInventory(batchesData);
    setCookableRecipes(cookableData);
    setExternalRecipes(externalData);
    setExpiringSoon(expiringData);
    return batchesData;
  }, []);

  const refreshRecipes = useCallback(async (search = '') => {
    const [recipesData, cookableData] = await Promise.all([
      fetchRecipes(search),
      fetchCookableNow(6)
    ]);
    setRecipes(recipesData);
    setCookableRecipes(cookableData);
    return recipesData;
  }, []);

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
        const [batchesData, recipesData, cookableData, externalData, expiringData] = await Promise.all([
          fetchPantryBatches(),
          fetchRecipes(),
          fetchCookableNow(6),
          fetchExternalPantryRecipes(8),
          fetchExpiringSoon(7)
        ]);
        setInventory(batchesData);
        setRecipes(recipesData);
        setCookableRecipes(cookableData);
        setExternalRecipes(externalData);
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
      setCookStep(0);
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

  const handleExcludeIngredient = async (ingredientName) => {
    try {
      await addPreference({ preference_type: 'exclude_ingredient', target_name: ingredientName });
      showToast('success', `"${ingredientName}" excluded from suggestions`);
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

  // Photo scanner
  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setScanLoading(true);
    setScanResults(null);

    try {
      const reader = new FileReader();
      reader.onload = async () => {
        const base64 = reader.result.split(',')[1];
        const mediaType = file.type || 'image/jpeg';
        try {
          const results = await scanPhoto(base64, mediaType, scannerLocation);
          setScanResults(results);
        } catch (err) {
          showToast('error', err.message);
        } finally {
          setScanLoading(false);
        }
      };
      reader.readAsDataURL(file);
    } catch (err) {
      showToast('error', 'Failed to read image file');
      setScanLoading(false);
    }
  };

  const handleAddScannedItems = async () => {
    if (!scanResults?.detected_items?.length) return;
    setScanLoading(true);
    try {
      let addedCount = 0;
      for (const item of scanResults.detected_items) {
        if (item.confidence >= 0.5) {
          await quickAdd(item.name, item.tier || 'staple', scanResults.location || scannerLocation, null);
          addedCount++;
        }
      }
      showToast('success', `${addedCount} items added to pantry`);
      setScanResults(null);
      setScannerOpen(false);
      await refreshInventory();
    } catch (err) {
      showToast('error', 'Failed to add scanned items');
    } finally {
      setScanLoading(false);
    }
  };

  const handleLibrarySearch = async (query) => {
    setLibrarySearch(query);
    await refreshRecipes(query);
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
    if (activeTab === 'shopping') return 'Shopping List';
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

  // ============================
  // RENDER: Dashboard
  // ============================
  const renderHome = () => (
    <div className="space-y-6 animate-in fade-in duration-500">
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.45fr)_360px]">
        <section className="workspace-panel-strong relative overflow-hidden p-8 md:p-10">
          <div className="absolute inset-y-0 right-0 hidden w-1/3 bg-[radial-gradient(circle_at_top,rgba(255,255,255,0.16),transparent_58%)] lg:block" />
          <div className="relative z-10 max-w-2xl space-y-6">
            <div className="space-y-3">
              <p className="text-[11px] font-black uppercase tracking-[0.32em] text-white/60">
                {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} / Local-first
              </p>
              <h1 className="text-4xl font-black leading-[0.95] text-white md:text-5xl">Cook from what is already in the kitchen.</h1>
              <p className="max-w-xl text-sm leading-6 text-white/78 md:text-base">
                {dashboardStats.total} items tracked, {dashboardStats.expiringSoon} needing attention, and {dashboardStats.ready} recipes fully ready right now.
              </p>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                onClick={() => setQuickAddOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-black text-slate-900 transition-transform hover:-translate-y-0.5"
              >
                <Icons.Plus size={16} /> Quick add ingredient
              </button>
              <button
                onClick={() => { setActiveTab('generate'); setEngineMode('match'); setSelectedRecipe(null); }}
                className="inline-flex items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-white/16"
              >
                <Icons.Flame size={16} /> Review cookable tonight
              </button>
            </div>

            <div className="grid gap-3 pt-4 sm:grid-cols-3">
              <div className="rounded-3xl border border-white/12 bg-white/8 px-4 py-4">
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-white/55">Expiring</p>
                <p className="mt-2 text-3xl font-black text-white">{dashboardStats.expiringSoon}</p>
                <p className="mt-1 text-xs font-bold text-white/68">Ingredients needing a plan this week</p>
              </div>
              <div className="rounded-3xl border border-white/12 bg-white/8 px-4 py-4">
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-white/55">Running low</p>
                <p className="mt-2 text-3xl font-black text-white">{dashboardStats.low}</p>
                <p className="mt-1 text-xs font-bold text-white/68">Restock before the next shop</p>
              </div>
              <div className="rounded-3xl border border-white/12 bg-white/8 px-4 py-4">
                <p className="text-[10px] font-black uppercase tracking-[0.22em] text-white/55">Ready now</p>
                <p className="mt-2 text-3xl font-black text-white">{dashboardStats.ready}</p>
                <p className="mt-1 text-xs font-bold text-white/68">Recipes with nothing missing</p>
              </div>
            </div>
          </div>
        </section>

        <Surface className="p-6 md:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="section-kicker">Expiry queue</p>
              <h2 className="mt-3 text-3xl font-black text-slate-900">Use next</h2>
              <p className="mt-2 text-sm text-slate-500">The shortest path to less waste is a visible queue.</p>
            </div>
            <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-amber-700">
              {expiryQueue.length} live
            </span>
          </div>

          {expiryQueue.length === 0 ? (
            <div className="mt-8 rounded-3xl bg-slate-50 px-5 py-8 text-sm font-medium text-slate-500">
              Nothing urgent in the next week. The pantry is in a good place.
            </div>
          ) : (
            <div className="mt-6 divide-y divide-slate-100">
              {expiryQueue.map(item => (
                <div key={`${item.id ?? item.food_item_id ?? item.food_item_name}-${item.expiry_date ?? ''}`} className="flex items-center justify-between gap-4 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-slate-900">{item.food_item_name}</p>
                    <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">{item.location || 'Kitchen'}</p>
                  </div>
                  <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase ${getExpiryMeta(item.expiry_date).tone}`}>
                    {item.expiryDays < 0 ? 'Overdue' : `${item.expiryDays}d`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {quickAddOpen && renderQuickAddForm()}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_360px]">
        <Surface className="p-6 md:p-7">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="section-kicker">Cook tonight</p>
              <h2 className="mt-3 text-3xl font-black text-slate-900">Deterministic shortlist</h2>
              <p className="mt-2 text-sm text-slate-500">Ranked directly from pantry coverage before any AI drafting.</p>
            </div>
            <button
              onClick={() => { setActiveTab('generate'); setEngineMode('match'); setSelectedRecipe(null); }}
              className="rounded-2xl border border-slate-200 px-4 py-2 text-xs font-black uppercase tracking-[0.2em] text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-900"
            >
              Open engine
            </button>
          </div>

          <div className="mt-4 divide-y divide-slate-100">
            {cookableRecipes.slice(0, 4).map(recipe => (
              <button
                key={recipe.recipe_id}
                onClick={() => handleRecipeSelect(recipe)}
                className="group flex w-full flex-col gap-3 py-4 text-left transition-colors hover:bg-slate-50/70"
              >
                <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-black text-slate-900 transition-colors group-hover:text-teal-700">{recipe.recipe_title}</h3>
                    <p className="mt-1 text-sm text-slate-500">
                      {recipe.coverage_percent}% in pantry / {recipe.missing_ingredients?.length || 0} missing / {recipe.estimated_minutes || '?'} min
                    </p>
                  </div>
                  <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-emerald-700">
                    Score {recipe.final_score}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, recipe.final_score || 0)}%` }} />
                </div>
              </button>
            ))}

            {cookableRecipes.length === 0 && (
              <div className="py-8 text-sm font-medium text-slate-500">
                No deterministic matches yet. Import recipes into the library to light this up.
              </div>
            )}
          </div>
        </Surface>

        <Surface tone="soft" className="p-6 md:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="section-kicker">Pantry watchlist</p>
              <h2 className="mt-3 text-3xl font-black text-slate-900">Small actions</h2>
            </div>
            <button
              onClick={() => handleUseItUp('combine')}
              className="rounded-2xl bg-teal-600 px-4 py-2 text-xs font-black uppercase tracking-[0.18em] text-white transition-colors hover:bg-teal-700"
            >
              Use it up
            </button>
          </div>

          <div className="mt-6 space-y-3">
            {pantryWatchlist.length === 0 ? (
              <div className="rounded-3xl bg-white px-5 py-8 text-sm font-medium text-slate-500">
                Nothing looks urgent. This is a good time to browse the library instead.
              </div>
            ) : (
              pantryWatchlist.map(item => {
                const expiry = getExpiryMeta(item.expiry_date);
                const note = item.expiry_date && expiry.days != null && expiry.days <= 5
                  ? expiry.short
                  : item.quantity <= 1
                    ? 'Low quantity'
                    : item.state === 'opened'
                      ? 'Opened'
                      : item.location || 'Kitchen';

                return (
                  <div key={item.id} className="rounded-3xl border border-slate-200/70 bg-white px-4 py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-black text-slate-900">{item.food_item_name}</p>
                        <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                          {item.location || 'Kitchen'} / {item.quantity} {item.unit_ucum !== '{count}' ? item.unit_ucum : 'count'}
                        </p>
                      </div>
                      <span className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase ${expiry.tone}`}>
                        {note}
                      </span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Surface>
      </div>
    </div>
  );

  // ============================
  // Quick Add Form (reusable)
  // ============================
  const renderQuickAddForm = () => (
    <form onSubmit={handleQuickAdd} className="workspace-panel animate-in slide-in-from-top-2 p-4 md:p-5">
      <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="section-kicker">Quick add</p>
          <h2 className="mt-3 text-3xl font-black text-slate-900">Capture before you forget</h2>
        </div>
        <button
          type="button"
          onClick={() => setQuickAddOpen(false)}
          className="text-xs font-black uppercase tracking-[0.18em] text-slate-400 transition-colors hover:text-slate-700"
        >
          Close
        </button>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.6fr)_210px_210px_150px]">
        <AutosuggestInput
          inputRef={quickAddInputRef}
          value={quickAddName}
          onChange={setQuickAddName}
          placeholder="Add ingredient, staple, or opened item"
          className="field-shell w-full"
        />
        <select
          value={quickAddLocation}
          onChange={e => setQuickAddLocation(e.target.value)}
          className="field-shell w-full"
        >
          <option value="">Auto location</option>
          <option value="fridge">Fridge</option>
          <option value="pantry">Pantry</option>
          <option value="freezer">Freezer</option>
        </select>
        <input
          type="date"
          value={quickAddExpiry}
          onChange={e => setQuickAddExpiry(e.target.value)}
          className="field-shell w-full"
        />
        <button type="submit" className="rounded-2xl bg-slate-900 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-black">
          Add item
        </button>
      </div>
    </form>
  );

  // ============================
  // RENDER: Pantry Desk
  // ============================
  const renderInventory = () => (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="section-kicker">Pantry Desk</p>
          <h2 className="mt-3 text-4xl font-black text-slate-900">Operational inventory</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Search quickly, stay batch-aware, and keep urgency visible without leaving the main table.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {pantryLocationOptions.map(option => (
            <div key={option.label} className="rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-black uppercase tracking-[0.16em] text-slate-500">
              {option.label} {option.count}
            </div>
          ))}
        </div>
      </div>

      <Surface className="p-4 md:p-5">
        <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative">
            <Icons.Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={pantrySearch}
              onChange={e => setPantrySearch(e.target.value)}
              placeholder="Search pantry items, locations, or opened ingredients"
              className="field-shell w-full pl-11"
            />
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setScannerOpen(true)}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-600 transition-colors hover:border-teal-300 hover:text-teal-700"
            >
              <Icons.Camera size={16} className="mr-1.5 inline" /> Scan
            </button>
            <button
              onClick={() => setQuickAddOpen(v => !v)}
              className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-black"
            >
              <Icons.Plus size={16} className="mr-2 inline" />
              {quickAddOpen ? 'Hide quick add' : 'Add item'}
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {pantryLocationOptions.map(option => (
            <button
              key={option.label}
              onClick={() => setPantryLocation(option.label)}
              className={`rounded-full px-4 py-2 text-xs font-black uppercase tracking-[0.18em] transition-all ${
                pantryLocation === option.label
                  ? 'bg-teal-600 text-white shadow-lg shadow-teal-950/10'
                  : 'border border-slate-200 bg-white text-slate-500 hover:border-slate-300 hover:text-slate-900'
              }`}
            >
              {option.label} {option.count}
            </button>
          ))}
        </div>
      </Surface>

      {quickAddOpen && renderQuickAddForm()}

      <Surface className="overflow-hidden">
        <div className="max-h-[72vh] overflow-auto">
          <table className="min-w-full text-left">
            <thead>
              <tr className="sticky top-0 bg-white/95 text-[10px] font-black uppercase tracking-[0.22em] text-slate-400 backdrop-blur">
                <th className="px-6 py-4">Ingredient</th>
                <th className="px-6 py-4">Qty</th>
                <th className="px-6 py-4">Tier</th>
                <th className="px-6 py-4">Expiry</th>
                <th className="px-6 py-4">State</th>
                <th className="px-6 py-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredInventory.map(item => {
                const expiryMeta = getExpiryMeta(item.expiry_date);
                const itemStateTone = item.state === 'opened'
                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200';

                return (
                  <tr key={item.id} className="transition-colors hover:bg-slate-50/70">
                    <td className="px-6 py-5">
                      <div className="min-w-[220px]">
                        <div className="font-black text-slate-900">{item.food_item_name}</div>
                        <div className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                          {item.location || 'Kitchen'}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      {editingBatch === item.id ? (
                        <input
                          type="number"
                          min="0"
                          defaultValue={item.quantity}
                          autoFocus
                          className="field-shell w-24 px-3 py-2"
                          onBlur={e => {
                            const newQty = Number(e.target.value);
                            if (newQty !== item.quantity) handleUpdateBatch(item.id, { quantity: newQty });
                            else setEditingBatch(null);
                          }}
                          onKeyDown={e => {
                            if (e.key === 'Enter') e.target.blur();
                            if (e.key === 'Escape') setEditingBatch(null);
                          }}
                        />
                      ) : (
                        <button
                          onClick={() => setEditingBatch(item.id)}
                          className="rounded-full border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-600 transition-colors hover:border-teal-300 hover:text-teal-700"
                          title="Edit quantity"
                        >
                          {item.quantity} {item.unit_ucum !== '{count}' ? item.unit_ucum : 'count'}
                        </button>
                      )}
                    </td>
                    <td className="px-6 py-5">
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-600">
                        {item.tier}
                      </span>
                    </td>
                    <td className="px-6 py-5">
                      <div className="space-y-1">
                        <StatusBadge expiry={item.expiry_date} />
                        <div className="text-xs font-medium text-slate-500">{expiryMeta.short}</div>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <span className={`inline-flex rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] ${itemStateTone}`}>
                        {item.state || 'Tracked'}
                      </span>
                    </td>
                    <td className="px-6 py-5 text-right">
                      <button
                        onClick={() => handleDeleteItem(item.food_item_id ?? item.id, item.food_item_name)}
                        className="rounded-full p-2 text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-600"
                        title="Remove item"
                      >
                        <Icons.Trash size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredInventory.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-16 text-center">
                    <p className="text-lg font-black text-slate-900">
                      {pantrySearch ? 'No items match this search.' : 'No items in this location yet.'}
                    </p>
                    <p className="mt-2 text-sm text-slate-500">Add something quickly and it will appear here with its batch status.</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Surface>
    </div>
  );

  // ============================
  // RENDER: Kitchen Engine
  // ============================
  const renderEngine = () => (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="section-kicker">Kitchen Engine</p>
          <h2 className="mt-3 text-4xl font-black text-slate-900">Deterministic first, AI when it helps</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Keep the practical path in front: pantry coverage and missing ingredients first, editable AI drafts second.
          </p>
        </div>
        <div className="nav-surface inline-flex rounded-[24px] p-1">
          <button
            onClick={() => setEngineMode('match')}
            className={`rounded-[20px] px-5 py-3 text-xs font-black uppercase tracking-[0.2em] transition-all ${engineMode === 'match' ? 'bg-slate-900 text-white' : 'text-slate-500'}`}
          >
            Cookable now
          </button>
          <button
            onClick={() => setEngineMode('ai')}
            className={`rounded-[20px] px-5 py-3 text-xs font-black uppercase tracking-[0.2em] transition-all ${engineMode === 'ai' ? 'bg-slate-900 text-white' : 'text-slate-500'}`}
          >
            AI drafts
          </button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
        <Surface tone="soft" className="self-start p-6 xl:sticky xl:top-6">
          {engineMode === 'match' ? (
            <>
              <p className="section-kicker">Filters</p>
              <h3 className="mt-3 text-3xl font-black text-slate-900">Pantry-ready control</h3>
              <p className="mt-2 text-sm text-slate-500">
                Hide anything missing ingredients when you only want what can be cooked immediately.
              </p>

              <button
                onClick={() => setOnlyPantryReady(v => !v)}
                className={`mt-5 w-full rounded-2xl border px-4 py-3 text-left text-sm font-black transition-all ${
                  onlyPantryReady ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600'
                }`}
              >
                {onlyPantryReady ? 'Only have ingredients / On' : 'Only have ingredients / Off'}
              </button>

              <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <div className="rounded-3xl border border-slate-200/70 bg-white px-4 py-4">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Ready now</p>
                  <p className="mt-2 text-3xl font-black text-slate-900">{dashboardStats.ready}</p>
                </div>
                <div className="rounded-3xl border border-slate-200/70 bg-white px-4 py-4">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Expiring soon</p>
                  <p className="mt-2 text-3xl font-black text-slate-900">{dashboardStats.expiringSoon}</p>
                </div>
              </div>

              <div className="mt-6">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Use next</p>
                <div className="mt-3 space-y-2">
                  {expiryQueue.slice(0, 4).map(item => (
                    <div key={`${item.id ?? item.food_item_id ?? item.food_item_name}-${item.expiry_date ?? ''}`} className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3">
                      <p className="text-sm font-black text-slate-900">{item.food_item_name}</p>
                      <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                        {item.location || 'Kitchen'} / {getExpiryMeta(item.expiry_date).short}
                      </p>
                    </div>
                  ))}
                  {expiryQueue.length === 0 && (
                    <div className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3 text-sm font-medium text-slate-500">
                      No urgent expiry pressure right now.
                    </div>
                  )}
                </div>
              </div>

              <button
                onClick={() => setEngineMode('ai')}
                className="mt-6 w-full rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700"
              >
                Need ideas instead
              </button>
            </>
          ) : (
            <>
              <p className="section-kicker">Draft controls</p>
              <h3 className="mt-3 text-3xl font-black text-slate-900">Assistive generation</h3>
              <p className="mt-2 text-sm text-slate-500">
                Draft from your pantry context, then edit and save only what looks useful.
              </p>

              <div className="mt-5 space-y-4">
                <div className="grid gap-2">
                  {[
                    { key: 'use_what_i_have', label: 'Use what I have' },
                    { key: 'feature_ingredient', label: 'Feature ingredient' },
                    { key: 'quick_easy', label: 'Quick and easy' },
                    { key: 'use_it_up', label: 'Use it up' },
                    { key: 'surprise_me', label: 'Surprise me' }
                  ].map(mode => (
                    <button
                      key={mode.key}
                      onClick={() => setGenMode(mode.key)}
                      className={`rounded-2xl border px-4 py-3 text-left text-sm font-black transition-all ${
                        genMode === mode.key ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>

                {genMode === 'feature_ingredient' && (
                  <div>
                    <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Hero ingredient</label>
                    <input
                      type="text"
                      value={genHero}
                      onChange={e => setGenHero(e.target.value)}
                      placeholder="e.g. chicken thighs"
                      className="field-shell mt-2 w-full"
                    />
                  </div>
                )}

                <div>
                  <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Servings</label>
                  <input
                    type="number"
                    min="1"
                    max="8"
                    value={genServings}
                    onChange={e => setGenServings(e.target.value)}
                    className="field-shell mt-2 w-full"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Difficulty</label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {['', 'easy', 'medium', 'hard'].map(difficulty => (
                      <button
                        key={difficulty || 'any'}
                        onClick={() => setGenDifficulty(difficulty)}
                        className={`rounded-full border px-3 py-2 text-xs font-black uppercase tracking-[0.16em] transition-all ${
                          genDifficulty === difficulty ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-500'
                        }`}
                      >
                        {difficulty || 'Any'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Dietary filters</label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {['vegetarian', 'vegan', 'gluten-free', 'dairy-free', 'low-carb'].map(tag => (
                      <button
                        key={tag}
                        onClick={() => setGenDietary(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag])}
                        className={`rounded-full border px-3 py-2 text-xs font-black uppercase tracking-[0.16em] transition-all ${
                          genDietary.includes(tag) ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-500'
                        }`}
                      >
                        {tag}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Exclude ingredients</label>
                  <input
                    type="text"
                    value={genExcludes}
                    onChange={e => setGenExcludes(e.target.value)}
                    placeholder="e.g. nuts, shellfish"
                    className="field-shell mt-2 w-full"
                  />
                </div>
              </div>

              <button
                onClick={handleGenerate}
                disabled={genLoading}
                className="mt-6 w-full rounded-2xl bg-slate-900 px-4 py-4 text-sm font-black uppercase tracking-[0.18em] text-white transition-colors hover:bg-black disabled:bg-slate-400"
              >
                {genLoading ? 'Generating drafts' : 'Generate drafts'}
              </button>
            </>
          )}
        </Surface>

        <div className="space-y-6">
          {engineMode === 'match' ? (
            <>
              <Surface className="p-6 md:p-7">
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 md:flex-row md:items-end md:justify-between">
                  <div>
                    <p className="section-kicker">Ranked results</p>
                    <h3 className="mt-3 text-3xl font-black text-slate-900">Cookable now</h3>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">
                    {visibleCookableRecipes.length} recipes
                  </span>
                </div>

                {visibleCookableRecipes.length === 0 ? (
                  <div className="py-14 text-center">
                    <p className="text-lg font-black text-slate-900">No matches in the current filter.</p>
                    <p className="mt-2 text-sm text-slate-500">Turn off the pantry-ready filter or import more recipes into the library.</p>
                  </div>
                ) : (
                  <div className="mt-4 divide-y divide-slate-100">
                    {visibleCookableRecipes.map(recipe => (
                      <button
                        key={recipe.recipe_id}
                        onClick={() => handleRecipeSelect(recipe)}
                        className="group w-full py-5 text-left transition-colors hover:bg-slate-50/70"
                      >
                        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-3">
                              <h4 className="text-xl font-black text-slate-900 transition-colors group-hover:text-teal-700">{recipe.recipe_title}</h4>
                              <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-emerald-700">
                                {recipe.final_score}%
                              </span>
                            </div>
                            <p className="mt-2 text-sm text-slate-500">
                              {recipe.coverage_percent}% in pantry / {recipe.estimated_minutes || '?'} min / {recipe.difficulty || 'medium'}
                            </p>
                            {recipe.missing_ingredients?.length > 0 && (
                              <p className="mt-2 text-sm font-medium text-amber-700">
                                Missing: {formatMissingIngredients(recipe.missing_ingredients)}
                              </p>
                            )}
                          </div>
                          <div className="w-full max-w-[220px]">
                            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, recipe.final_score || 0)}%` }} />
                            </div>
                            <p className="mt-2 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                              {recipe.missing_ingredients?.length || 0} missing ingredients
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </Surface>

              <Surface className="p-6 md:p-7">
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 md:flex-row md:items-end md:justify-between">
                  <div>
                    <p className="section-kicker">External ideas</p>
                    <h3 className="mt-3 text-3xl font-black text-slate-900">Pantry API suggestions</h3>
                    <p className="mt-2 text-sm text-slate-500">Useful inspiration when your own library is still growing.</p>
                  </div>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">
                    TheMealDB
                  </span>
                </div>

                {visibleExternalRecipes.length === 0 ? (
                  <div className="py-10 text-sm font-medium text-slate-500">No external suggestions available right now.</div>
                ) : (
                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    {visibleExternalRecipes.map(recipe => (
                      <div key={recipe.external_id} className="rounded-3xl border border-slate-200/70 bg-slate-50/70 p-4">
                        <div className="flex gap-4">
                          {recipe.thumbnail && (
                            <img src={recipe.thumbnail} alt={recipe.title} className="h-20 w-20 rounded-2xl object-cover" />
                          )}
                          <div className="min-w-0 flex-1">
                            <h4 className="truncate text-lg font-black text-slate-900">{recipe.title}</h4>
                            <p className="mt-1 text-sm text-slate-500">Pantry match: {recipe.match_count} ingredient(s)</p>
                            <p className="mt-2 text-sm font-medium text-slate-500">
                              Missing: {Array.isArray(recipe.missing_ingredients) && recipe.missing_ingredients.length > 0 ? recipe.missing_ingredients.slice(0, 3).join(', ') : 'none'}
                            </p>
                            <a href={recipe.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-black text-teal-700 transition-colors hover:text-teal-800">
                              Open external recipe
                            </a>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Surface>
            </>
          ) : (
            <>
              {genError && (
                <div className="rounded-3xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-bold text-rose-700">
                  {genError}
                </div>
              )}

              {genLoading && (
                <Surface className="px-6 py-12 text-center">
                  <p className="text-lg font-black text-slate-900">Drafting recipes</p>
                  <p className="mt-2 text-sm text-slate-500">Working from your pantry settings and current constraints.</p>
                </Surface>
              )}

              {!genLoading && genResults.length === 0 && (
                <Surface className="px-6 py-14 text-center">
                  <p className="text-lg font-black text-slate-900">No AI drafts yet.</p>
                  <p className="mt-2 text-sm text-slate-500">Choose a mode on the left and generate a few options to review.</p>
                </Surface>
              )}

              {genResults.length > 0 && (
                <div className="grid gap-6 lg:grid-cols-2">
                  {genResults.map((recipe, idx) => (
                    <Surface key={`${recipe.title}-${idx}`} className="p-6 md:p-7">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="section-kicker">AI draft</p>
                          <h3 className="mt-3 text-2xl font-black text-slate-900">{recipe.title}</h3>
                        </div>
                        <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-amber-700">
                          editable
                        </span>
                      </div>

                      <p className="mt-4 text-sm leading-6 text-slate-500">{recipe.notes || 'AI-generated draft recipe'}</p>

                      <div className="mt-5 flex flex-wrap gap-2">
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                          {recipe.total_time_seconds ? `${Math.round(recipe.total_time_seconds / 60)} min` : 'Time n/a'}
                        </span>
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                          {recipe.difficulty || 'medium'}
                        </span>
                        <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                          {recipe.servings || 2} servings
                        </span>
                      </div>

                      {recipe.ingredients && (
                        <div className="mt-6 space-y-2">
                          {recipe.ingredients.slice(0, 5).map((ingredient, ingredientIndex) => (
                            <div key={ingredientIndex} className="rounded-2xl border border-slate-200/70 bg-slate-50/70 px-4 py-3 text-sm font-medium text-slate-600">
                              {ingredient.raw_text || `${ingredient.quantity || ''} ${ingredient.unit_ucum || ''} ${ingredient.food_item_name || ''}`.trim()}
                            </div>
                          ))}
                        </div>
                      )}

                      <button
                        onClick={() => handleSaveDraft(recipe)}
                        className="mt-6 w-full rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700"
                      >
                        Save to library
                      </button>
                    </Surface>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  // ============================
  // RENDER: Library
  // ============================
  const renderLibrary = () => (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="section-kicker">Recipe Library</p>
          <h2 className="mt-3 text-4xl font-black text-slate-900">Searchable, previewable, usable</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            The library works best as a decision surface, not a wall of anonymous cards.
          </p>
        </div>
        <button
          onClick={() => { setImportMode(importMode ? null : 'url'); setImportPreview(null); setImportError(''); }}
          className={`rounded-2xl border px-5 py-3 text-sm font-black transition-all ${
            importMode ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          <Icons.Import size={16} className="mr-2 inline" />
          {importMode ? 'Hide import' : 'Import recipe'}
        </button>
      </div>

      {importMode && (
        <Surface className="p-5 md:p-6">
          <div className="grid gap-6 xl:grid-cols-2">
            <div>
              <p className="section-kicker">Import</p>
              <h3 className="mt-3 text-3xl font-black text-slate-900">Bring in a recipe</h3>
              <div className="mt-5 inline-flex rounded-[20px] bg-slate-100 p-1">
                <button
                  onClick={() => { setImportMode('url'); setImportPreview(null); setImportError(''); }}
                  className={`rounded-[16px] px-4 py-2 text-xs font-black uppercase tracking-[0.18em] ${importMode === 'url' ? 'bg-white text-slate-900' : 'text-slate-500'}`}
                >
                  From URL
                </button>
                <button
                  onClick={() => { setImportMode('paste'); setImportPreview(null); setImportError(''); }}
                  className={`rounded-[16px] px-4 py-2 text-xs font-black uppercase tracking-[0.18em] ${importMode === 'paste' ? 'bg-white text-slate-900' : 'text-slate-500'}`}
                >
                  Paste text
                </button>
              </div>

              {importMode === 'url' ? (
                <div className="mt-5 space-y-3">
                  <input
                    type="url"
                    value={importUrl}
                    onChange={e => setImportUrl(e.target.value)}
                    placeholder="https://example.com/recipe"
                    className="field-shell w-full"
                  />
                  <button
                    onClick={handleImportUrl}
                    disabled={importLoading || !importUrl.trim()}
                    className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-black disabled:bg-slate-300"
                  >
                    {importLoading ? 'Fetching preview' : 'Preview import'}
                  </button>
                </div>
              ) : (
                <div className="mt-5 space-y-3">
                  <textarea
                    value={importText}
                    onChange={e => setImportText(e.target.value)}
                    placeholder="Paste the recipe text here"
                    className="field-shell min-h-[180px] w-full resize-none"
                  />
                  <button
                    onClick={handleImportPaste}
                    disabled={importLoading || !importText.trim()}
                    className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-black disabled:bg-slate-300"
                  >
                    {importLoading ? 'Parsing preview' : 'Preview import'}
                  </button>
                </div>
              )}
            </div>

            <div className="rounded-[28px] border border-slate-200/70 bg-slate-50/70 p-5">
              <p className="section-kicker">Preview</p>
              {importError && <p className="mt-4 text-sm font-bold text-rose-700">{importError}</p>}

              {!importPreview ? (
                <div className="mt-8 text-sm text-slate-500">Preview content appears here after you fetch or paste a recipe.</div>
              ) : (
                <div className="mt-5 space-y-4">
                  <div>
                    <h4 className="text-2xl font-black text-slate-900">{importPreview.title}</h4>
                    <p className="mt-2 text-sm text-slate-500">{importPreview.notes || importPreview.description || 'No notes provided.'}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <span className="rounded-full bg-white px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                      {importPreview.ingredients?.length || 0} ingredients
                    </span>
                    <span className="rounded-full bg-white px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                      {importPreview.steps?.length || 0} steps
                    </span>
                    {importPreview.total_time_seconds && (
                      <span className="rounded-full bg-white px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                        {Math.round(importPreview.total_time_seconds / 60)} min
                      </span>
                    )}
                  </div>
                  <button
                    onClick={handleSaveImport}
                    disabled={importLoading}
                    className="rounded-2xl bg-teal-600 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
                  >
                    {importLoading ? 'Saving recipe' : 'Save to library'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </Surface>
      )}

      <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Surface className="self-start p-5 xl:sticky xl:top-6">
          <p className="section-kicker">Browse</p>
          <div className="relative mt-4">
            <Icons.Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={librarySearch}
              onChange={e => handleLibrarySearch(e.target.value)}
              placeholder="Search recipes, notes, ingredients"
              className="field-shell w-full pl-11"
            />
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            {[
              { key: 'all', label: 'All' },
              { key: 'favorites', label: 'Favorites' },
              { key: 'ai', label: 'AI' }
            ].map(filter => (
              <button
                key={filter.key}
                onClick={() => setLibraryFilter(filter.key)}
                className={`rounded-full px-4 py-2 text-xs font-black uppercase tracking-[0.18em] transition-all ${
                  libraryFilter === filter.key
                    ? 'bg-teal-600 text-white shadow-lg shadow-teal-950/10'
                    : 'border border-slate-200 bg-white text-slate-500'
                }`}
              >
                {filter.label}
              </button>
            ))}
          </div>

          <div className="mt-5 max-h-[65vh] space-y-2 overflow-auto pr-1">
            {filteredRecipes.length === 0 ? (
              <div className="rounded-3xl bg-slate-50 px-4 py-8 text-center">
                <p className="text-lg font-black text-slate-900">
                  {librarySearch ? 'No recipes match this search.' : 'The library is empty.'}
                </p>
                <p className="mt-2 text-sm text-slate-500">Import a recipe or save a draft from the engine.</p>
              </div>
            ) : (
              filteredRecipes.map(recipe => (
                <button
                  key={recipe.id}
                  onClick={() => handleLibraryPreview(recipe)}
                  className={`w-full rounded-3xl border px-4 py-4 text-left transition-all ${
                    libraryPreviewId === recipe.id
                      ? 'border-teal-200 bg-teal-50 shadow-lg shadow-teal-950/5'
                      : 'border-slate-200/70 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-black text-slate-900">{recipe.title}</p>
                      <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                        {recipe.estimated_minutes || '?'} min / {recipe.difficulty || 'medium'}
                      </p>
                    </div>
                    {recipe.is_favorite && <Icons.Heart size={16} className="text-amber-500" />}
                  </div>
                  {recipe.final_score != null && (
                    <div className="mt-3 flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, recipe.final_score)}%` }} />
                      </div>
                      <span className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">{recipe.final_score}%</span>
                    </div>
                  )}
                </button>
              ))
            )}
          </div>
        </Surface>

        {libraryPreviewLoading ? (
          <Surface className="px-6 py-16 text-center">
            <p className="text-lg font-black text-slate-900">Loading recipe preview</p>
            <p className="mt-2 text-sm text-slate-500">Pulling full recipe details from the local library.</p>
          </Surface>
        ) : !libraryPreview ? (
          <Surface className="px-6 py-16 text-center">
            <p className="text-lg font-black text-slate-900">Pick a recipe to preview.</p>
            <p className="mt-2 text-sm text-slate-500">The right side becomes a detail surface instead of another card wall.</p>
          </Surface>
        ) : (
          <Surface className="overflow-hidden">
            <div className="relative h-56 bg-gradient-to-br from-teal-700 via-teal-600 to-slate-900">
              {libraryPreview.image && (
                <img src={libraryPreview.image} alt={libraryPreview.title} className="h-full w-full object-cover" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/10 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6">
                <div className="flex flex-wrap gap-2">
                  {libraryPreview.ai_generated && (
                    <span className="rounded-full bg-amber-500 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">AI draft</span>
                  )}
                  {libraryPreview.is_favorite && (
                    <span className="rounded-full bg-white/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">Favorite</span>
                  )}
                  <span className="rounded-full bg-white/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">
                    {libraryPreview.difficulty || 'medium'}
                  </span>
                </div>
                <h3 className="mt-4 text-4xl font-black text-white">{libraryPreview.title}</h3>
                <p className="mt-2 max-w-2xl text-sm text-white/74">
                  {libraryPreview.notes || libraryPreview.description || 'Open the full recipe for step-by-step cooking.'}
                </p>
              </div>
            </div>

            <div className="grid gap-6 p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div>
                <div className="flex flex-wrap gap-3">
                  <button
                    onClick={() => handleRecipeSelect(libraryPreview)}
                    className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-black"
                  >
                    Open full recipe
                  </button>
                  <button
                    onClick={() => handleToggleFavorite(libraryPreview.id, libraryPreview.is_favorite)}
                    className={`rounded-2xl border px-5 py-3 text-sm font-black transition-all ${
                      libraryPreview.is_favorite ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {libraryPreview.is_favorite ? 'Favorited' : 'Add favorite'}
                  </button>
                  <button
                    onClick={() => handleDeleteRecipe(libraryPreview.id)}
                    className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-black text-rose-700 transition-colors hover:bg-rose-100"
                  >
                    Delete recipe
                  </button>
                </div>

                <div className="mt-6 grid gap-3 md:grid-cols-3">
                  <div className="rounded-3xl border border-slate-200/70 bg-slate-50/70 px-4 py-4">
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Time</p>
                    <p className="mt-2 text-2xl font-black text-slate-900">
                      {libraryPreview.estimated_minutes || (libraryPreview.total_time_seconds ? Math.round(libraryPreview.total_time_seconds / 60) : '?')}
                    </p>
                  </div>
                  <div className="rounded-3xl border border-slate-200/70 bg-slate-50/70 px-4 py-4">
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Steps</p>
                    <p className="mt-2 text-2xl font-black text-slate-900">{libraryPreview.steps?.length || 0}</p>
                  </div>
                  <div className="rounded-3xl border border-slate-200/70 bg-slate-50/70 px-4 py-4">
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Coverage</p>
                    <p className="mt-2 text-2xl font-black text-slate-900">{libraryPreview.final_score ?? libraryPreview.coverage_percent ?? '?'}%</p>
                  </div>
                </div>

                <div className="mt-6 rounded-[28px] border border-slate-200/70 bg-slate-50/70 p-5">
                  <p className="section-kicker">Step preview</p>
                  <div className="mt-4 space-y-4">
                    {libraryPreview.steps?.length > 0 ? (
                      libraryPreview.steps.slice(0, 4).map((step, index) => (
                        <div key={index} className="flex gap-4">
                          <span className="pt-1 text-2xl font-black text-slate-200">{String(index + 1).padStart(2, '0')}</span>
                          <div>
                            <p className="text-sm font-medium leading-6 text-slate-700">{step.text}</p>
                            {step.timer_seconds && (
                              <p className="mt-1 text-xs font-black uppercase tracking-[0.16em] text-teal-700">
                                {Math.round(step.timer_seconds / 60)} min
                              </p>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-sm text-slate-500">No step preview available for this recipe.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-5">
                <div className="rounded-[28px] border border-slate-200/70 bg-slate-50/70 p-5">
                  <p className="section-kicker">Pantry match</p>
                  <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500"
                      style={{ width: `${Math.min(100, libraryPreview.final_score ?? libraryPreview.coverage_percent ?? 0)}%` }}
                    />
                  </div>
                  <p className="mt-3 text-sm font-medium text-slate-500">
                    Coverage score: {libraryPreview.final_score ?? libraryPreview.coverage_percent ?? 0}%
                  </p>
                  {libraryPreview.missing_ingredients?.length > 0 && (
                    <p className="mt-2 text-sm font-medium text-amber-700">
                      Missing: {formatMissingIngredients(libraryPreview.missing_ingredients)}
                    </p>
                  )}
                </div>

                <div className="rounded-[28px] border border-slate-200/70 bg-slate-50/70 p-5">
                  <p className="section-kicker">Ingredients</p>
                  <div className="mt-4 space-y-2">
                    {libraryPreview.ingredients?.length > 0 ? (
                      libraryPreview.ingredients.slice(0, 10).map((ingredient, index) => {
                        const isMissing = libraryPreview.missing_ingredients?.some(item => (
                          item.ingredient === ingredient.food_item_name || item.ingredient === ingredient.name
                        ));

                        return (
                          <div key={index} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3">
                            <span className="text-sm font-medium text-slate-700">
                              {ingredient.raw_text || ingredient.food_item_name || ingredient.name}
                            </span>
                            {isMissing && (
                              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-700">
                                Need
                              </span>
                            )}
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-sm text-slate-500">No ingredient preview available.</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </Surface>
        )}
      </div>
    </div>
  );

  // ============================
  // RENDER: Shopping List
  // ============================
  const SECTION_LABELS = {
    produce: 'Produce',
    dairy: 'Dairy & Eggs',
    meat: 'Meat & Seafood',
    pantry: 'Pantry',
    frozen: 'Frozen',
    bakery: 'Bakery',
    beverages: 'Beverages',
    other: 'Other'
  };
  const SECTION_ORDER = ['produce', 'dairy', 'meat', 'pantry', 'frozen', 'bakery', 'beverages', 'other'];

  const renderShopping = () => (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="section-kicker">Grocery Run</p>
          <h2 className="mt-3 text-4xl font-black text-slate-900">Shopping List</h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">
            Grouped by store section. Tap bought to update your pantry in one step.
          </p>
        </div>
        <div className="flex gap-2">
          {shoppingItems.some(i => i.checked) && (
            <button
              onClick={handleClearChecked}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-900"
            >
              Clear bought
            </button>
          )}
        </div>
      </div>

      <Surface className="p-4 md:p-5">
        <form onSubmit={handleAddShoppingItem} className="flex gap-3">
          <AutosuggestInput
            value={shoppingNewName}
            onChange={setShoppingNewName}
            placeholder="Add item to shopping list"
            className="field-shell w-full"
          />
          <button type="submit" className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-black">
            Add
          </button>
        </form>
      </Surface>

      {shoppingItems.length === 0 ? (
        <Surface className="px-6 py-14 text-center">
          <p className="text-lg font-black text-slate-900">Shopping list is empty</p>
          <p className="mt-2 text-sm text-slate-500">Add items manually or generate a list from a recipe's missing ingredients.</p>
        </Surface>
      ) : (
        <div className="space-y-4">
          {SECTION_ORDER.filter(s => shoppingGrouped[s]?.length > 0).map(section => (
            <Surface key={section} className="overflow-hidden">
              <div className="border-b border-slate-100 px-6 py-4">
                <h3 className="text-lg font-black text-slate-900">{SECTION_LABELS[section]}</h3>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {shoppingGrouped[section].filter(i => !i.checked).length} remaining
                </p>
              </div>
              <div className="divide-y divide-slate-100">
                {shoppingGrouped[section].map(item => (
                  <div key={item.id} className={`flex items-center gap-4 px-6 py-4 transition-colors ${item.checked ? 'bg-slate-50/70 opacity-60' : ''}`}>
                    <button
                      onClick={() => handleToggleShoppingItem(item.id, item.checked)}
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition-all ${
                        item.checked ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 hover:border-teal-500'
                      }`}
                    >
                      {item.checked && <Icons.Check size={14} />}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-bold ${item.checked ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                        {item.name}
                      </p>
                      {item.quantity && (
                        <p className="text-xs text-slate-400">{item.quantity} {item.unit_ucum !== '{count}' ? item.unit_ucum : ''}</p>
                      )}
                    </div>
                    {!item.checked && (
                      <button
                        onClick={() => handleMarkBought(item.id)}
                        className="rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-black uppercase tracking-wider text-emerald-700 transition-colors hover:bg-emerald-100"
                      >
                        Bought
                      </button>
                    )}
                    <button
                      onClick={() => handleDeleteShoppingItem(item.id)}
                      className="rounded-full p-2 text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Icons.Trash size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </Surface>
          ))}
        </div>
      )}
    </div>
  );

  // ============================
  // RENDER: Photo Scanner Modal
  // ============================
  const renderPhotoScanner = () => scannerOpen && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg workspace-panel p-6 space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="section-kicker">Pantry Scanner</p>
            <h3 className="mt-2 text-2xl font-black text-slate-900">Photo your fridge or pantry</h3>
            <p className="mt-1 text-sm text-slate-500">Claude Vision will identify items and add them to inventory.</p>
          </div>
          <button onClick={() => { setScannerOpen(false); setScanResults(null); }} className="rounded-full p-2 text-slate-400 hover:text-slate-700">
            <Icons.Close size={20} />
          </button>
        </div>

        <div className="flex gap-2">
          {['fridge', 'pantry', 'freezer'].map(loc => (
            <button
              key={loc}
              onClick={() => setScannerLocation(loc)}
              className={`rounded-full px-4 py-2 text-xs font-black uppercase tracking-wider transition-all ${
                scannerLocation === loc ? 'bg-teal-600 text-white' : 'border border-slate-200 bg-white text-slate-500'
              }`}
            >
              {loc}
            </button>
          ))}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handlePhotoUpload}
          className="hidden"
        />

        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={scanLoading}
          className="w-full rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-10 text-center transition-colors hover:border-teal-400 hover:bg-teal-50 disabled:opacity-50"
        >
          <Icons.Camera size={32} className="mx-auto text-slate-400" />
          <p className="mt-3 text-sm font-black text-slate-700">
            {scanLoading ? 'Analyzing photo...' : 'Take or upload a photo'}
          </p>
          <p className="mt-1 text-xs text-slate-400">JPEG, PNG, or WebP</p>
        </button>

        {scanResults && (
          <div className="space-y-3">
            <p className="text-sm font-black text-slate-900">
              Found {scanResults.detected_items?.length || 0} items
            </p>
            <div className="max-h-48 space-y-2 overflow-auto">
              {(scanResults.detected_items || []).map((item, idx) => (
                <div key={idx} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-3">
                  <div>
                    <span className="text-sm font-bold text-slate-700">{item.name}</span>
                    <span className="ml-2 text-xs text-slate-400">×{item.quantity || 1}</span>
                  </div>
                  <span className={`rounded-full px-2 py-1 text-[10px] font-black uppercase ${
                    item.confidence >= 0.8 ? 'bg-emerald-50 text-emerald-700' : item.confidence >= 0.5 ? 'bg-amber-50 text-amber-700' : 'bg-rose-50 text-rose-700'
                  }`}>
                    {Math.round((item.confidence || 0) * 100)}%
                  </span>
                </div>
              ))}
            </div>
            <button
              onClick={handleAddScannedItems}
              disabled={scanLoading}
              className="w-full rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
            >
              {scanLoading ? 'Adding items...' : 'Add all to pantry'}
            </button>
          </div>
        )}
      </div>
    </div>
  );

  // ============================
  // RENDER: Cook Mode
  // ============================
  const renderCookMode = () => {
    if (!selectedRecipe?.steps?.length) return null;
    const step = selectedRecipe.steps[cookStep];
    const total = selectedRecipe.steps.length;

    return (
      <div className="fixed inset-0 bg-slate-900 text-white z-50 flex flex-col">
        <div className="flex justify-between items-center p-6 border-b border-slate-700">
          <div>
            <h2 className="text-lg font-black">{selectedRecipe.title}</h2>
            <p className="text-slate-400 text-sm">Step {cookStep + 1} of {total}</p>
          </div>
          <button
            onClick={() => setCookMode(false)}
            className="p-3 bg-slate-800 rounded-xl hover:bg-slate-700 transition-colors"
          >
            <Icons.Close size={20} />
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center p-12">
          <div className="max-w-2xl text-center space-y-8">
            <span className="text-8xl font-black text-slate-700">{String(cookStep + 1).padStart(2, '0')}</span>
            <p className="text-2xl font-medium leading-relaxed">{step.text}</p>
            {step.timer_seconds && (
              <div className="inline-flex items-center gap-2 bg-slate-800 px-6 py-3 rounded-xl">
                <Icons.Clock size={18} />
                <span className="font-bold">{Math.round(step.timer_seconds / 60)} min</span>
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-between items-center p-6 border-t border-slate-700">
          <button
            onClick={() => setCookStep(s => Math.max(0, s - 1))}
            disabled={cookStep === 0}
            className="px-8 py-4 bg-slate-800 disabled:bg-slate-800/50 disabled:text-slate-600 rounded-2xl font-bold text-sm uppercase tracking-widest hover:bg-slate-700 transition-colors"
          >
            Previous
          </button>
          <div className="flex gap-1">
            {selectedRecipe.steps.map((_, i) => (
              <div
                key={i}
                className={`w-2 h-2 rounded-full transition-colors ${i === cookStep ? 'bg-teal-500' : i < cookStep ? 'bg-emerald-500' : 'bg-slate-700'}`}
              />
            ))}
          </div>
          {cookStep < total - 1 ? (
            <button
              onClick={() => setCookStep(s => s + 1)}
              className="px-8 py-4 bg-teal-600 rounded-2xl font-bold text-sm uppercase tracking-widest hover:bg-teal-500 transition-colors"
            >
              Next Step
            </button>
          ) : (
            <button
              onClick={() => { setCookMode(false); showToast('success', 'Recipe complete!'); }}
              className="px-8 py-4 bg-emerald-600 rounded-2xl font-bold text-sm uppercase tracking-widest hover:bg-emerald-500 transition-colors"
            >
              Finish
            </button>
          )}
        </div>
      </div>
    );
  };

  // ============================
  // RENDER: Recipe Detail
  // ============================
  const renderRecipeDetail = () => (
    <div className="space-y-6 pb-20 animate-in fade-in duration-300">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <button
          onClick={() => setSelectedRecipe(null)}
          className="inline-flex items-center gap-2 text-sm font-black uppercase tracking-[0.18em] text-slate-500 transition-colors hover:text-slate-900"
        >
          <Icons.Back size={18} /> Back
        </button>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleToggleFavorite(selectedRecipe.id, selectedRecipe.is_favorite)}
            className={`rounded-2xl border px-4 py-3 text-sm font-black transition-all ${
              selectedRecipe.is_favorite ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            {selectedRecipe.is_favorite ? 'Favorited' : 'Add favorite'}
          </button>
          <button
            onClick={() => handleDeleteRecipe(selectedRecipe.id)}
            className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-black text-rose-700 transition-colors hover:bg-rose-100"
          >
            Delete recipe
          </button>
          <button
            onClick={() => handleAddFromRecipe(selectedRecipe.id)}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-600 transition-colors hover:border-teal-300 hover:text-teal-700"
          >
            <Icons.Cart size={14} className="mr-1.5 inline" /> Shop missing
          </button>
          <button
            onClick={() => handleMoreLikeThis(selectedRecipe.id, selectedRecipe.title)}
            className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-black text-emerald-700 transition-colors hover:bg-emerald-100"
          >
            <Icons.ThumbUp size={14} className="mr-1 inline" /> More like this
          </button>
          <button
            onClick={() => handleNeverSuggest(selectedRecipe.id, selectedRecipe.title)}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-500 transition-colors hover:bg-slate-50"
          >
            <Icons.ThumbDown size={14} className="mr-1 inline" /> Never suggest
          </button>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-[40px] bg-gradient-to-br from-teal-700 via-teal-600 to-slate-900">
        {selectedRecipe.image && (
          <img src={selectedRecipe.image} alt={selectedRecipe.title} className="h-[320px] w-full object-cover" />
        )}
        {!selectedRecipe.image && <div className="h-[320px]" />}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/10 to-transparent" />
        <div className="absolute bottom-0 left-0 right-0 p-6 md:p-8">
          <div className="flex flex-wrap gap-2">
            {selectedRecipe.ai_generated && (
              <span className="rounded-full bg-amber-500 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">AI draft</span>
            )}
            {selectedRecipe.is_favorite && (
              <span className="rounded-full bg-white/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">Favorite</span>
            )}
            <span className="rounded-full bg-white/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">
              {selectedRecipe.difficulty || 'medium'}
            </span>
          </div>
          <h1 className="mt-4 text-4xl font-black text-white md:text-5xl">{selectedRecipe.title}</h1>
          <p className="mt-3 max-w-2xl text-sm text-white/76">
            {selectedRecipe.notes || 'Cook with the pantry-aware ingredient list and use cook mode when you are ready.'}
          </p>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Surface tone="soft" className="self-start p-6 xl:sticky xl:top-6">
          <p className="section-kicker">Ingredients</p>
          <div className="mt-4 space-y-2">
            {(selectedRecipe.ingredients || []).map(ingredient => {
              const isMissing = selectedRecipe.missing_ingredients?.some(item => (
                item.ingredient === ingredient.food_item_name || item.ingredient === ingredient.name
              ));

              return (
                <div key={ingredient.id || ingredient.name || ingredient.raw_text} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3">
                  <span className="text-sm font-medium text-slate-700">
                    {ingredient.raw_text || ingredient.food_item_name || ingredient.name}
                  </span>
                  {isMissing && (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-700">
                      Need
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          <button
            onClick={() => { setCookMode(true); setCookStep(0); }}
            disabled={!selectedRecipe.steps?.length}
            className="mt-6 w-full rounded-2xl bg-teal-600 px-4 py-4 text-sm font-black uppercase tracking-[0.18em] text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
          >
            Start cook mode
          </button>
        </Surface>

        <div className="space-y-6">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-3xl border border-slate-200/70 bg-white/80 px-4 py-4">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Time</p>
              <p className="mt-2 text-2xl font-black text-slate-900">
                {selectedRecipe.estimated_minutes || (selectedRecipe.total_time_seconds ? Math.round(selectedRecipe.total_time_seconds / 60) : '?')}
              </p>
            </div>
            <div className="rounded-3xl border border-slate-200/70 bg-white/80 px-4 py-4">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Steps</p>
              <p className="mt-2 text-2xl font-black text-slate-900">{selectedRecipe.steps?.length || 0}</p>
            </div>
            <div className="rounded-3xl border border-slate-200/70 bg-white/80 px-4 py-4">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Missing</p>
              <p className="mt-2 text-2xl font-black text-slate-900">{selectedRecipe.missing_ingredients?.length || 0}</p>
            </div>
          </div>

          <Surface className="p-6 md:p-8">
            <p className="section-kicker">Steps</p>
            <div className="mt-6 space-y-8">
              {selectedRecipe.steps?.length > 0 ? (
                selectedRecipe.steps.map((step, index) => (
                  <div key={index} className="flex gap-5">
                    <span className="pt-1 text-4xl font-black text-slate-200">{String(index + 1).padStart(2, '0')}</span>
                    <div>
                      <p className="text-base font-medium leading-7 text-slate-700 md:text-lg">{step.text}</p>
                      {step.timer_seconds && (
                        <p className="mt-2 text-xs font-black uppercase tracking-[0.16em] text-teal-700">
                          {Math.round(step.timer_seconds / 60)} min
                        </p>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-500">No steps available for this recipe.</p>
              )}
            </div>
          </Surface>
        </div>
      </div>
    </div>
  );

  // ============================
  // MAIN RENDER
  // ============================

  if (loading && !inventory.length) {
    return <div className="flex min-h-screen items-center justify-center text-slate-400 font-bold">Loading kitchen health...</div>;
  }

  return (
    <div className="min-h-screen overflow-x-hidden text-slate-700 selection:bg-teal-100/70">
      {cookMode && renderCookMode()}
      {renderPhotoScanner()}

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
        <div className="sticky top-0 z-20 px-4 pt-4 lg:hidden">
          <div className="nav-surface rounded-[28px] px-4 py-4">
            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="truncate text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">PantryChef</p>
                <h1 className="truncate text-2xl font-black text-slate-900">{activeNavLabel}</h1>
              </div>
              <button
                onClick={() => setQuickAddOpen(v => !v)}
                className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-white"
                title="Quick add"
              >
                <Icons.Plus size={18} />
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="w-full px-4 pb-32 pt-4 md:px-6 lg:pl-[21rem] lg:pr-10 lg:pb-12 lg:pt-8">
        <div className="mx-auto max-w-[1500px]">
          {selectedRecipe ? renderRecipeDetail() : (
            <>
              {activeTab === 'home' && renderHome()}
              {activeTab === 'pantry' && renderInventory()}
              {activeTab === 'generate' && renderEngine()}
              {activeTab === 'library' && renderLibrary()}
              {activeTab === 'shopping' && renderShopping()}
            </>
          )}
        </div>
      </main>

      {!selectedRecipe && (
        <div className="fixed bottom-3 left-3 right-3 z-20 lg:hidden">
          <div className="nav-surface flex gap-2 rounded-[28px] p-2">
            {navItems.map(item => (
              <BottomNavItem
                key={item.key}
                icon={item.icon}
                label={item.label}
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
