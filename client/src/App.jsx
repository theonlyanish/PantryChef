import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  fetchPantryBatches, 
  fetchPantryItems, 
  fetchRecipes, 
  fetchRecipeDetails, 
  quickAdd,
  fetchExternalPantryRecipes
} from './lib/api';

const UI_LOG_PREFIX = '[PantryUI]';
const uiLog = (event, payload) => console.log(`${UI_LOG_PREFIX} ${event}`, payload ?? '');

// --- Custom Phosphor-style Icons (Inline SVGs) ---
const Icon = ({ path, size = 24, className = "" }) => (
  <svg 
    width={size} 
    height={size} 
    viewBox="0 0 256 256" 
    fill="currentColor" 
    className={className}
    xmlns="http://www.w3.org/2000/svg"
  >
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
  Scan: (props) => <Icon {...props} path={<path d="M224,48V96a8,8,0,0,1-16,0V56H160a8,8,0,0,1,0-16h56A8,8,0,0,1,224,48ZM96,208H56V160a8,8,0,0,0-16,0v56a8,8,0,0,0,8,8H96a8,8,0,0,0,0-16Zm112-48a8,8,0,0,0-8,8v40H160a8,8,0,0,0,0,16h56a8,8,0,0,0,8-8V160A8,8,0,0,0,208,160ZM96,40H40a8,8,0,0,0-8,8V96a8,8,0,0,0,16,0V56H96a8,8,0,0,0,0-16Z"/>} />,
  Flame: (props) => <Icon {...props} path={<path d="M183.1,82.5a73.89,73.89,0,0,0-25.7-33.1,8,8,0,0,0-11.4,1.8,59.3,59.3,0,0,1-47,25.6,8,8,0,0,0-7.3,11.6c6.2,12,14.3,21.5,14.3,39.6a44,44,0,1,1-88,0c0-26,11.7-47.3,20-59.5a8,8,0,0,0-12.8-9.6C12.4,94,8,114.7,8,128a120,120,0,0,0,240,0C248,110,230,86,183.1,82.5Z"/>} />,
};

// --- Helpers ---
const formatDate = (isoString) => {
  if (!isoString) return null;
  return new Date(isoString).toLocaleDateString();
};

const mapStatus = (status) => {
  if (status === 'out_of_stock') return 'Out';
  if (status === 'running_low') return 'Low';
  return 'In Stock';
};

const mapState = (state) => {
  if (state === 'opened') return 'opened';
  if (state === 'unopened') return 'unopened';
  return 'none';
};

const StatusBadge = ({ expiry }) => {
  if (!expiry) return null;
  const days = Math.ceil((new Date(expiry) - new Date()) / (1000 * 60 * 60 * 24));
  
  if (days <= 2) return <span className="px-2 py-0.5 bg-rose-50 text-rose-600 text-[10px] font-black uppercase rounded border border-rose-100">Urgent</span>;
  if (days <= 5) return <span className="px-2 py-0.5 bg-amber-50 text-amber-600 text-[10px] font-black uppercase rounded border border-amber-100">Soon</span>;
  return <span className="px-2 py-0.5 bg-emerald-50 text-emerald-600 text-[10px] font-black uppercase rounded border border-emerald-100">Fresh</span>;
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

export default function App() {
  const [activeTab, setActiveTab] = useState('home');
  const [selectedRecipe, setSelectedRecipe] = useState(null);
  
  // Data State
  const [inventory, setInventory] = useState([]);
  const [recipes, setRecipes] = useState([]); // All recipes
  const [cookableRecipes, setCookableRecipes] = useState([]); // Top cookable
  const [externalRecipes, setExternalRecipes] = useState([]); // External API suggestions
  const [engineMode, setEngineMode] = useState('match'); // 'match' or 'ai'
  const [onlyPantryReady, setOnlyPantryReady] = useState(false);
  const [loading, setLoading] = useState(true);

  // Quick Add State
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddItemName, setQuickAddItemName] = useState("");
  const [toast, setToast] = useState(null);
  const quickAddInputRef = useRef(null);

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        uiLog('LOAD start');
        // Load batches for detailed view
        const batchesData = await fetchPantryBatches();
        setInventory(batchesData);
        uiLog('LOAD inventory', { count: batchesData.length });

        // Load recipes for library
        const recipesData = await fetchRecipes();
        setRecipes(recipesData);
        uiLog('LOAD recipes', { count: recipesData.length });

        // Load cookable for dashboard/engine
        const cookableRes = await fetch('/api/generate/cookable-now?limit=6').then(r => r.json());
        setCookableRecipes(cookableRes.recipes || []);
        uiLog('LOAD cookable', { count: (cookableRes.recipes || []).length });

        // Load external pantry-based suggestions (separate from user's recipes)
        const externalData = await fetchExternalPantryRecipes(8);
        setExternalRecipes(externalData);
        uiLog('LOAD external', { count: externalData.length });
      } catch (err) {
        console.error("Failed to load data", err);
      } finally {
        setLoading(false);
        uiLog('LOAD complete');
      }
    }
    loadData();
  }, []);

  useEffect(() => {
    if (!quickAddOpen) return;
    quickAddInputRef.current?.focus();
  }, [quickAddOpen]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleRecipeSelect = async (recipeSummary) => {
    try {
      uiLog('RECIPE select', recipeSummary);
      // Fetch full details including ingredients
      const fullRecipe = await fetchRecipeDetails(recipeSummary.id || recipeSummary.recipe_id);
      setSelectedRecipe(fullRecipe);
      uiLog('RECIPE loaded', { id: fullRecipe.id, title: fullRecipe.title });
    } catch (err) {
      console.error("Failed to load recipe details", err);
    }
  };

  const handleQuickAdd = async (e) => {
    e.preventDefault();
    const submittedName = quickAddItemName.trim();
    if (!submittedName) return;
    try {
      uiLog('QUICK_ADD submit', { name: submittedName });
      const addResult = await quickAdd(submittedName);
      uiLog('QUICK_ADD success', addResult);
      setQuickAddItemName("");
      setToast({ kind: 'success', message: `"${submittedName}" added` });
      // Refresh inventory
      const batchesData = await fetchPantryBatches();
      setInventory(batchesData);
      uiLog('QUICK_ADD refresh inventory', { count: batchesData.length });
      quickAddInputRef.current?.focus();
    } catch (err) {
      console.error("Quick add failed", err);
      setToast({ kind: 'error', message: 'Quick add failed' });
    }
  };

  const visibleCookableRecipes = useMemo(() => {
    if (!onlyPantryReady) return cookableRecipes;
    return cookableRecipes.filter((recipe) => (recipe.missing_ingredients?.length || 0) === 0);
  }, [cookableRecipes, onlyPantryReady]);

  const visibleExternalRecipes = useMemo(() => {
    if (!onlyPantryReady) return externalRecipes;
    return externalRecipes.filter((recipe) => (recipe.missing_ingredients?.length || 0) === 0);
  }, [externalRecipes, onlyPantryReady]);

  const dashboardStats = useMemo(() => {
    const expiringSoon = inventory.filter(i => {
      if (!i.expiry_date) return false;
      const days = Math.ceil((new Date(i.expiry_date) - new Date()) / (1000 * 60 * 60 * 24));
      return days <= 5;
    }).length;
    // Note: status is not directly on batch in the same way, we can use state or derived status
    // For batch view, we can check if quantity is 0, but archived batches are filtered out.
    // Let's assume 'Out' items might be tracked as 0 quantity batches or filtered out.
    // The previous mock used 'status' field.
    // We'll use 'running_low' state if available or low quantity logic.
    const runningLow = inventory.filter(i => i.quantity <= 1 || i.state === 'opened').length; // Approximation
    
    return { expiringSoon, total: inventory.length, out: 0, low: runningLow };
  }, [inventory]);

  const renderHome = () => (
    <div className="space-y-8 animate-in fade-in duration-500">
      <header className="flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-black text-slate-900 tracking-tight">Kitchen Health</h1>
          <p className="text-slate-500 font-medium">{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })} · Local-first syncing</p>
        </div>
        <div className="flex gap-2">
          <button className="p-3 bg-white border border-slate-200 rounded-2xl text-slate-500 hover:text-teal-600 transition-colors shadow-sm">
            <Icons.Scan size={20} />
          </button>
          <button 
            onClick={() => setQuickAddOpen(true)}
            className="flex items-center gap-2 bg-slate-900 text-white px-5 py-3 rounded-2xl text-sm font-bold shadow-lg"
          >
            <Icons.Plus size={18} /> Quick Add
          </button>
        </div>
      </header>

      {quickAddOpen && (
        <form onSubmit={handleQuickAdd} className="bg-slate-100 p-4 rounded-2xl flex gap-2 animate-in slide-in-from-top-2">
          <input 
            ref={quickAddInputRef}
            autoFocus
            type="text" 
            placeholder="What did you buy? (e.g. Milk)" 
            className="flex-1 px-4 py-2 rounded-xl border border-slate-200"
            value={quickAddItemName}
            onChange={e => setQuickAddItemName(e.target.value)}
          />
          <button type="submit" className="bg-teal-600 text-white px-4 py-2 rounded-xl font-bold">Add</button>
          <button type="button" onClick={() => setQuickAddOpen(false)} className="text-slate-500 px-3 font-bold">Cancel</button>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
            <Icons.Clock size={80} />
          </div>
          <p className="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1">Expiring Soon</p>
          <h3 className="text-4xl font-black text-slate-900">{dashboardStats.expiringSoon}</h3>
          <p className="text-amber-600 text-xs font-bold mt-2">Requires usage within 48h</p>
        </div>
        <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
            <Icons.Inventory size={80} />
          </div>
          <p className="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1">Running Low</p>
          <h3 className="text-4xl font-black text-slate-900">{dashboardStats.low}</h3>
          <p className="text-slate-500 text-xs font-bold mt-2">Staples are stable</p>
        </div>
        <div className="bg-white border border-slate-200 p-6 rounded-3xl shadow-sm relative overflow-hidden group">
          <div className="absolute top-0 right-0 p-4 opacity-5 group-hover:scale-110 transition-transform">
            <Icons.Flame size={80} />
          </div>
          <p className="text-slate-400 text-[10px] font-black uppercase tracking-widest mb-1">Total Items</p>
          <h3 className="text-4xl font-black text-slate-900">{dashboardStats.total}</h3>
          <p className="text-slate-500 text-xs font-bold mt-2">Synced with database</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <section className="bg-slate-50 p-8 rounded-[32px] border border-slate-200 space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-black text-slate-900">Deterministic Match</h2>
            <span className="text-[10px] font-black bg-white px-2 py-1 rounded border border-slate-200 uppercase text-slate-400">Pantry Only</span>
          </div>
          <div className="space-y-4">
            {cookableRecipes.slice(0, 2).map(r => (
              <div key={r.recipe_id} onClick={() => handleRecipeSelect(r)} className="bg-white p-4 rounded-2xl border border-slate-100 hover:border-teal-500/30 transition-all cursor-pointer shadow-sm group">
                <div className="flex justify-between items-center">
                  <div>
                    <h4 className="font-bold text-slate-900 group-hover:text-teal-700 transition-colors">{r.recipe_title}</h4>
                    <p className="text-xs text-slate-400 font-medium">{r.coverage_percent}% coverage · Missing {r.missing_ingredients?.length || 0}</p>
                  </div>
                  <div className="text-emerald-600 font-black text-xs bg-emerald-50 px-3 py-1 rounded-full uppercase">{r.final_score} Score</div>
                </div>
              </div>
            ))}
            {cookableRecipes.length === 0 && <p className="text-sm text-slate-400 italic">No matches found.</p>}
          </div>
          <button onClick={() => setActiveTab('generate')} className="w-full py-4 text-xs font-black uppercase tracking-widest text-slate-400 hover:text-slate-900 transition-colors">See all matchable</button>
        </section>

        <section className="bg-teal-600 p-8 rounded-[32px] text-white space-y-4 shadow-xl shadow-teal-100">
          <h2 className="text-xl font-black">Use It Up Mode</h2>
          <p className="text-teal-50 text-sm leading-relaxed">
            You have items expiring soon. Would you like a suggested meal to combine them?
          </p>
          <div className="pt-4 flex gap-3">
            <button className="flex-1 bg-white text-teal-700 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-teal-50 transition-colors">
              Combine Both
            </button>
            <button className="flex-1 bg-teal-700 text-white border border-teal-500 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-teal-800 transition-colors">
              Individual Ideas
            </button>
          </div>
        </section>
      </div>
    </div>
  );

  const renderInventory = () => (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex justify-between items-center">
        <h2 className="text-3xl font-black text-slate-900 tracking-tight">Pantry Desk</h2>
        <div className="flex gap-2">
          <button
            onClick={() => uiLog('CLICK FTS5 search placeholder')}
            className="px-4 py-2 bg-slate-50 border border-slate-200 text-slate-600 rounded-xl text-xs font-bold"
          >
            FTS5 Search
          </button>
          <button
            onClick={() => uiLog('CLICK Post-Grocery Update placeholder')}
            className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold"
          >
            Post-Grocery Update
          </button>
        </div>
      </div>

      <div className="flex gap-4 border-b border-slate-100 pb-2">
        {['All', 'Fridge', 'Pantry', 'Freezer'].map(loc => (
          <button
            key={loc}
            onClick={() => uiLog('CLICK location filter', { location: loc })}
            className={`px-4 py-2 text-xs font-black uppercase tracking-widest transition-all ${loc === 'All' ? 'text-teal-600 border-b-2 border-teal-600' : 'text-slate-400 hover:text-slate-900'}`}
          >
            {loc}
          </button>
        ))}
      </div>

      <div className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm">
        <table className="w-full text-left">
          <thead>
            <tr className="bg-slate-50/50 text-slate-400 text-[9px] font-black uppercase tracking-[0.2em] border-b border-slate-100">
              <th className="px-8 py-4">Ingredient & State</th>
              <th className="px-8 py-4">Tier</th>
              <th className="px-8 py-4">Urgency</th>
              <th className="px-8 py-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {inventory.map(item => (
              <tr key={item.id} className="hover:bg-slate-50 transition-colors group">
                <td className="px-8 py-5">
                  <div className="font-bold text-slate-900">{item.food_item_name}</div>
                  <div className="text-[10px] uppercase font-black text-slate-300 tracking-tighter">{item.state} · {item.location}</div>
                </td>
                <td className="px-8 py-5">
                  <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-1 rounded">{item.tier}</span>
                </td>
                <td className="px-8 py-5">
                  <StatusBadge expiry={item.expiry_date} />
                </td>
                <td className="px-8 py-5 text-right">
                  <button className="p-2 text-slate-300 hover:text-slate-900">
                    <Icons.Plus size={16} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderEngine = () => (
    <div className="max-w-4xl mx-auto space-y-12 py-10">
      <div className="text-center space-y-3">
        <h2 className="text-4xl font-black text-slate-900">Kitchen Engine</h2>
        <div className="flex justify-center p-1 bg-slate-100 rounded-2xl w-fit mx-auto">
          <button 
            onClick={() => setEngineMode('match')}
            className={`px-8 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${engineMode === 'match' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400'}`}
          >
            Cookable Now
          </button>
          <button 
            onClick={() => setEngineMode('ai')}
            className={`px-8 py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${engineMode === 'ai' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400'}`}
          >
            AI Idea Draft
          </button>
        </div>
      </div>

      {engineMode === 'match' ? (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              onClick={() => setOnlyPantryReady((v) => !v)}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${
                onlyPantryReady
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-white text-slate-500 border-slate-200 hover:text-slate-700'
              }`}
            >
              {onlyPantryReady ? 'Only Have Ingredients: On' : 'Only Have Ingredients: Off'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {visibleCookableRecipes.map(recipe => (
              <div key={recipe.recipe_id} onClick={() => handleRecipeSelect(recipe)} className="group bg-white border border-slate-200 rounded-[32px] p-8 hover:border-teal-500 transition-all cursor-pointer shadow-sm relative overflow-hidden">
                <div className="absolute top-0 right-0 p-6">
                  <div className="w-12 h-12 rounded-full border-4 border-emerald-50 border-t-emerald-500 flex items-center justify-center text-[10px] font-black text-emerald-600">
                    {recipe.final_score}%
                  </div>
                </div>
                <h3 className="text-2xl font-black text-slate-900 mb-2 leading-tight">{recipe.recipe_title}</h3>
                <p className="text-slate-500 text-sm font-medium mb-6">Deterministic match based on current SQLite snapshot.</p>
                <div className="flex gap-4 items-center">
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-slate-400 tracking-widest">
                    <Icons.Clock size={14}/> {recipe.estimated_minutes || '?'} min
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-black uppercase text-slate-400 tracking-widest">
                    <Icons.Plus size={14}/> {recipe.difficulty || 'medium'}
                  </div>
                </div>
              </div>
            ))}
          </div>
          {visibleCookableRecipes.length === 0 && (
            <p className="text-sm text-slate-400 italic">
              No recipes fully matched by your pantry.
            </p>
          )}

          <div className="pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-xl font-black text-slate-900">Pantry API Suggestions</h3>
              <span className="text-[10px] font-black bg-slate-100 px-2 py-1 rounded uppercase text-slate-500">
                External · TheMealDB
              </span>
            </div>
            {visibleExternalRecipes.length === 0 ? (
              <p className="text-sm text-slate-400 italic">
                No external pantry-based suggestions available right now.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleExternalRecipes.map((recipe) => (
                  <div key={recipe.external_id} className="bg-white border border-slate-200 rounded-2xl p-4">
                    <div className="flex items-start gap-3">
                      {recipe.thumbnail ? (
                        <img src={recipe.thumbnail} alt={recipe.title} className="w-16 h-16 rounded-lg object-cover border border-slate-200" />
                      ) : null}
                      <div className="flex-1 min-w-0">
                        <h4 className="font-bold text-slate-900 truncate">{recipe.title}</h4>
                        <p className="text-xs text-slate-500">
                          Pantry match: {recipe.match_count} ingredient(s)
                        </p>
                        <p className="text-xs text-slate-400 truncate">
                          Missing: {(recipe.missing_ingredients || []).slice(0, 3).join(', ') || 'none'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3">
                      <a
                        href={recipe.source_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block text-xs font-bold text-teal-700 hover:text-teal-800"
                      >
                        Open External Recipe
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-[40px] p-12 space-y-10 shadow-2xl shadow-slate-200">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
            <div className="space-y-4">
              <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Generation Mode</label>
              <div className="grid grid-cols-1 gap-2">
                {['Use What I Have', 'Feature Ingredient', 'Cuisine Mood'].map(m => (
                  <button key={m} className={`px-4 py-4 rounded-2xl border text-sm font-bold text-left transition-all ${m === 'Use What I Have' ? 'border-teal-600 bg-teal-50 text-teal-700' : 'border-slate-100 bg-slate-50 text-slate-400 hover:border-slate-200'}`}>
                    {m}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-6">
              <div className="space-y-4">
                <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Strictness</label>
                <input type="range" className="w-full h-2 bg-slate-100 rounded-lg appearance-none cursor-pointer accent-teal-600" />
                <div className="flex justify-between text-[10px] font-bold text-slate-400">
                  <span>PANTRY ONLY</span>
                  <span>+1-2 EXTRAS</span>
                </div>
              </div>
              <div className="pt-4 border-t border-slate-100 flex flex-wrap gap-2">
                {['Vegetarian', 'Gluten Free', 'Dairy Free'].map(tag => (
                  <button key={tag} className="px-3 py-1.5 bg-slate-100 text-slate-500 text-[10px] font-black uppercase rounded-lg border border-slate-200">
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <button className="w-full bg-slate-900 hover:bg-black text-white py-6 rounded-3xl font-black text-sm uppercase tracking-[0.3em] transition-transform active:scale-95 shadow-xl">
            Prompt Claude-Sonnet-4
          </button>
        </div>
      )}
    </div>
  );

  const renderRecipeDetail = () => {
    return (
      <div className="max-w-4xl mx-auto space-y-10 animate-in fade-in duration-500 pb-20">
        <button onClick={() => setSelectedRecipe(null)} className="flex items-center gap-2 text-slate-400 hover:text-slate-900 font-bold">
          <Icons.Back size={20} /> Back to Search
        </button>

        <div className="h-[400px] rounded-[48px] overflow-hidden relative shadow-2xl">
          {selectedRecipe.image ? (
            <img src={selectedRecipe.image} className="w-full h-full object-cover" alt={selectedRecipe.title} />
          ) : (
            <div className="w-full h-full bg-slate-200 flex items-center justify-center text-slate-400 font-bold">No Image</div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900/90 via-transparent to-transparent" />
          <div className="absolute bottom-12 left-12">
            <div className="flex gap-2 mb-4">
              <span className="bg-emerald-500 text-white px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest">Ready Now</span>
              <span className="bg-white/20 backdrop-blur-md text-white px-3 py-1 rounded text-[10px] font-black uppercase tracking-widest">Saved Recipe</span>
            </div>
            <h1 className="text-6xl font-black text-white tracking-tighter">{selectedRecipe.title}</h1>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-16">
          <div className="space-y-8">
            <div className="p-8 bg-slate-50 rounded-[32px] border border-slate-100">
              <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6">Inventory Status</h4>
              <ul className="space-y-4">
                {selectedRecipe.ingredients.map(ing => {
                  // Determine stock status based on missing_ingredients list
                  const isMissing = selectedRecipe.missing_ingredients?.some(m => 
                    m.ingredient === ing.food_item_name || m.ingredient === ing.name
                  );
                  const inStock = !isMissing;
                  
                  return (
                    <li key={ing.id || ing.name} className="flex items-center justify-between text-slate-700 font-bold text-sm">
                      <span className="flex items-center gap-2">
                        <div className={`w-2 h-2 rounded-full ${inStock ? 'bg-emerald-500' : 'bg-slate-300'}`} />
                        {ing.food_item_name || ing.name}
                      </span>
                      {!inStock && <span className="text-[9px] text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">Substitute</span>}
                    </li>
                  );
                })}
              </ul>
            </div>
            <button className="w-full py-5 bg-teal-600 hover:bg-teal-700 text-white rounded-2xl font-black text-sm uppercase tracking-widest shadow-xl shadow-teal-100">
              Start Cook Mode
            </button>
          </div>

          <div className="md:col-span-2 space-y-10">
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Step Process</h4>
            <div className="space-y-10">
              {selectedRecipe.steps.map((step, i) => (
                <div key={i} className="flex gap-10 group">
                  <span className="text-slate-100 font-black text-5xl group-hover:text-teal-100 transition-colors leading-none">{(i + 1).toString().padStart(2, '0')}</span>
                  <p className="text-slate-800 pt-2 text-lg font-medium leading-relaxed">{step.text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  };

  if (loading && !inventory.length) {
    return <div className="min-h-screen flex items-center justify-center text-slate-400 font-bold">Loading Kitchen Health...</div>;
  }

  return (
    <div className="min-h-screen bg-white text-slate-700 flex font-sans selection:bg-teal-100">
      {toast && (
        <div
          className={`fixed top-6 right-6 z-50 px-4 py-3 rounded-xl text-sm font-bold shadow-lg border ${
            toast.kind === 'success'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-rose-50 text-rose-700 border-rose-200'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Sidebar Navigation */}
      <nav className="w-64 border-r border-slate-100 bg-white flex flex-col p-6 fixed h-full z-20">
        <div className="flex items-center gap-3 mb-12 px-2">
          <div className="w-11 h-11 bg-teal-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-teal-100">
            <Icons.Vault size={24} />
          </div>
          <span className="font-black text-xl tracking-tighter text-slate-900">PANTRY<span className="text-teal-600">CHEF</span></span>
        </div>

        <div className="flex-1 space-y-2">
          <SidebarItem icon={Icons.Dashboard} label="Dashboard" active={activeTab === 'home'} onClick={() => {setActiveTab('home'); setSelectedRecipe(null);}} />
          <SidebarItem icon={Icons.Inventory} label="Pantry Desk" active={activeTab === 'pantry'} onClick={() => {setActiveTab('pantry'); setSelectedRecipe(null);}} />
          <SidebarItem icon={Icons.Engine} label="Engine" active={activeTab === 'generate'} onClick={() => {setActiveTab('generate'); setSelectedRecipe(null);}} />
          <SidebarItem icon={Icons.Vault} label="Library" active={activeTab === 'library'} onClick={() => {setActiveTab('library'); setSelectedRecipe(null);}} />
        </div>

        <div className="pt-8 border-t border-slate-100">
          <div className="bg-slate-50 p-4 rounded-2xl mb-4">
            <p className="text-[9px] font-black text-slate-400 uppercase tracking-widest mb-2">Local Sync</p>
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="text-[10px] font-bold text-slate-600">Private VPS Active</span>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="flex-1 ml-64 p-12 max-w-7xl mx-auto w-full">
        {selectedRecipe ? renderRecipeDetail() : (
          <>
            {activeTab === 'home' && renderHome()}
            {activeTab === 'pantry' && renderInventory()}
            {activeTab === 'generate' && renderEngine()}
            {activeTab === 'library' && (
              <div className="space-y-6">
                <h2 className="text-3xl font-black text-slate-900">Library</h2>
                {recipes.length === 0 ? (
                  <div className="text-center py-20 text-slate-400 italic">
                    Recipe Library - Ingest from URL feature coming soon.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {recipes.map(r => (
                      <div key={r.id} onClick={() => handleRecipeSelect(r)} className="bg-white p-4 rounded-2xl border border-slate-100 hover:border-teal-500/30 transition-all cursor-pointer shadow-sm group">
                        <div className="flex justify-between items-center">
                          <div>
                            <h4 className="font-bold text-slate-900 group-hover:text-teal-700 transition-colors">{r.title}</h4>
                            <p className="text-xs text-slate-400 font-medium">{r.estimated_minutes} min · {r.difficulty}</p>
                          </div>
                          <div className="text-emerald-600 font-black text-xs bg-emerald-50 px-3 py-1 rounded-full uppercase">{r.final_score}% Match</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}

