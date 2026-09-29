import React, { useEffect, useState } from 'react';
import { Icons } from './icons';
import { Surface } from './ui';
import { fetchLinkSuggestions, autolinkIngredients, linkIngredient } from '../lib/api';

// ============================
// Unlinked ingredient linking
// ============================

/**
 * Ingredient rows with no food item are skipped by cookability, macros,
 * shopping and cook deductions. This banner links what can be resolved
 * deterministically in one click; the per-row LinkButton handles the rest.
 */
function UnlinkedBanner({ recipe, onRecipeUpdated }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const unlinked = (recipe.ingredients || []).filter(i => !i.food_item_id);
  if (unlinked.length === 0 && !result) return null;

  const handleAuto = async () => {
    setBusy(true);
    try {
      const r = await autolinkIngredients(recipe.id);
      setResult({ linked: r.linked.length, unresolved: r.unresolved.length });
      if (onRecipeUpdated) onRecipeUpdated(r.recipe);
    } catch (e) {
      setResult({ error: e.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
      {unlinked.length > 0 ? (
        <>
          <p className="text-sm font-black text-amber-800">
            {unlinked.length} ingredient{unlinked.length > 1 ? 's are' : ' is'} not linked to a pantry item
          </p>
          <p className="mt-1 text-xs text-amber-700">
            Unlinked ingredients are ignored by cookability, macros, shopping and cook deductions. Link them automatically or one at a time.
          </p>
          <button
            type="button"
            onClick={handleAuto}
            disabled={busy}
            className="mt-2 rounded-2xl bg-amber-600 px-3 py-2 text-xs font-black uppercase tracking-[0.16em] text-white transition-colors hover:bg-amber-700 disabled:bg-slate-300"
          >
            {busy ? 'Linking...' : 'Link automatically'}
          </button>
          {result?.error && <p className="mt-2 text-xs font-bold text-rose-700">{result.error}</p>}
          {result && !result.error && result.unresolved > 0 && (
            <p className="mt-2 text-xs text-amber-700">Linked {result.linked}. {result.unresolved} could not be matched, use Link on those rows.</p>
          )}
        </>
      ) : (
        <p className="text-sm font-black text-emerald-700">All ingredients linked ({result.linked} just now).</p>
      )}
    </div>
  );
}

/** Inline "Link" control for one unlinked ingredient row. */
function LinkButton({ recipe, ingredient, onRecipeUpdated }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const t = setTimeout(() => {
      fetchLinkSuggestions(query).then(s => { if (!cancelled) setSuggestions(s); });
    }, 150);
    return () => { cancelled = true; clearTimeout(t); };
  }, [open, query]);

  const commit = async (name) => {
    if (!name.trim()) return;
    setBusy(true);
    setError('');
    try {
      const r = await linkIngredient(recipe.id, ingredient.id, name.trim());
      if (onRecipeUpdated) onRecipeUpdated(r.recipe);
      setOpen(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => { setOpen(true); setQuery(''); }}
        className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-700 transition-colors hover:bg-amber-100"
        title="Link this ingredient to a pantry item"
      >
        Link
      </button>
    );
  }

  return (
    <div className="w-full">
      <div className="flex items-center gap-2">
        <input
          autoFocus
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') commit(query); if (e.key === 'Escape') setOpen(false); }}
          placeholder="Pantry item name"
          className="field-shell w-full text-sm"
        />
        <button type="button" onClick={() => commit(query)} disabled={busy || !query.trim()} className="rounded-xl bg-teal-600 px-3 py-2 text-xs font-black text-white disabled:bg-slate-300">Save</button>
        <button type="button" onClick={() => setOpen(false)} className="rounded-xl px-2 py-2 text-xs font-black text-slate-400 hover:text-slate-700">Cancel</button>
      </div>
      {suggestions.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {suggestions.slice(0, 6).map(s => (
            <button
              key={`${s.source}-${s.name}`}
              type="button"
              onClick={() => commit(s.name)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-black ${s.source === 'food_item' ? 'bg-teal-50 text-teal-700 hover:bg-teal-100' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              title={s.source === 'food_item' ? 'Already in your pantry' : 'Nutrition reference name'}
            >
              {s.name}
            </button>
          ))}
        </div>
      )}
      {error && <p className="mt-1 text-xs font-bold text-rose-700">{error}</p>}
    </div>
  );
}

const MACROS = [
  { key: 'kcal', label: 'Calories', unit: '' },
  { key: 'protein_g', label: 'Protein', unit: 'g' },
  { key: 'carbs_g', label: 'Carbs', unit: 'g' },
  { key: 'fat_g', label: 'Fat', unit: 'g' },
  { key: 'fibre_g', label: 'Fibre', unit: 'g' }
];

/**
 * Per-serving macro strip. Values are computed server-side from ingredient
 * reference data, so this only renders what it is given and is honest about
 * how much of the recipe was actually counted.
 */
function NutritionStrip({ nutrition }) {
  if (!nutrition || nutrition.confidence === 'none') return null;
  const per = nutrition.per_serving || {};
  const partial = nutrition.counted_count < nutrition.total_count;
  const lowConfidence = nutrition.confidence === 'low';

  return (
    <div className="rounded-3xl border border-slate-200/70 bg-white/80 px-5 py-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="section-kicker">Per serving</p>
        <div className="flex flex-wrap items-center gap-2">
          {(partial || lowConfidence) && (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-700">
              Estimate
            </span>
          )}
          <span className="text-[11px] font-semibold text-slate-400">
            Based on {nutrition.counted_count} of {nutrition.total_count} ingredients
          </span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        {MACROS.map(m => (
          <div key={m.key} className={`rounded-2xl px-3 py-3 ${m.key === 'protein_g' ? 'bg-teal-50' : 'bg-slate-50'}`}>
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{m.label}</p>
            <p className={`mt-1 text-xl font-black ${m.key === 'protein_g' ? 'text-teal-700' : 'text-slate-900'}`}>
              {Math.round(per[m.key] ?? 0)}<span className="ml-0.5 text-xs font-bold text-slate-400">{m.unit}</span>
            </p>
          </div>
        ))}
      </div>
      {partial && nutrition.uncounted?.length > 0 && (
        <p className="mt-3 text-xs text-slate-400">
          Not counted: {nutrition.uncounted.slice(0, 4).map(u => u.ingredient).join(', ')}
          {nutrition.uncounted.length > 4 ? ` +${nutrition.uncounted.length - 4} more` : ''}
        </p>
      )}
    </div>
  );
}

// ============================
// Recipe Detail view
// ============================
const RecipeDetail = ({
  recipe,
  onBack,
  onToggleFavorite,
  onDeleteRecipe,
  onAddFromRecipe,
  onMoreLikeThis,
  onNeverSuggest,
  onStartCook,
  onCooked,
  onEditNutrition,
  onRecipeUpdated
}) => (
  <div className="space-y-6 pb-20 animate-in fade-in duration-300">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <button
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-black uppercase tracking-[0.18em] text-slate-500 transition-colors hover:text-slate-900"
      >
        <Icons.Back size={18} /> Back
      </button>

      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => onToggleFavorite(recipe.id, recipe.is_favorite)}
          className={`rounded-2xl border px-4 py-3 text-sm font-black transition-all ${
            recipe.is_favorite ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-600'
          }`}
        >
          {recipe.is_favorite ? 'Favorited' : 'Add favorite'}
        </button>
        <button
          onClick={() => onDeleteRecipe(recipe.id)}
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-black text-rose-700 transition-colors hover:bg-rose-100"
        >
          Delete recipe
        </button>
        <button
          onClick={() => onAddFromRecipe(recipe.id)}
          className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-600 transition-colors hover:border-teal-300 hover:text-teal-700"
        >
          <Icons.Cart size={14} className="mr-1.5 inline" /> Shop missing
        </button>
        <button
          onClick={onCooked}
          className="rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-emerald-700"
        >
          <Icons.Check size={14} className="mr-1.5 inline" /> I cooked this
        </button>
        <button
          onClick={() => onMoreLikeThis(recipe.id, recipe.title)}
          className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-black text-emerald-700 transition-colors hover:bg-emerald-100"
        >
          <Icons.ThumbUp size={14} className="mr-1 inline" /> More like this
        </button>
        <button
          onClick={() => onNeverSuggest(recipe.id, recipe.title)}
          className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-500 transition-colors hover:bg-slate-50"
        >
          <Icons.ThumbDown size={14} className="mr-1 inline" /> Never suggest
        </button>
      </div>
    </div>

    <div className="relative overflow-hidden rounded-[40px] bg-gradient-to-br from-teal-700 via-teal-600 to-slate-900">
      {recipe.image && (
        <img src={recipe.image} alt={recipe.title} className="h-[320px] w-full object-cover" />
      )}
      {!recipe.image && <div className="h-[320px]" />}
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/10 to-transparent" />
      <div className="absolute bottom-0 left-0 right-0 p-6 md:p-8">
        <div className="flex flex-wrap gap-2">
          {recipe.ai_generated && (
            <span className="rounded-full bg-amber-500 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">AI draft</span>
          )}
          {recipe.is_favorite && (
            <span className="rounded-full bg-white/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">Favorite</span>
          )}
          <span className="rounded-full bg-white/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">
            {recipe.difficulty || 'medium'}
          </span>
        </div>
        <h1 className="mt-4 text-4xl font-black text-white md:text-5xl">{recipe.title}</h1>
        <p className="mt-3 max-w-2xl text-sm text-white/76">
          {recipe.notes || 'Cook with the pantry-aware ingredient list and use cook mode when you are ready.'}
        </p>
      </div>
    </div>

    <div className="grid gap-6 xl:grid-cols-[320px_minmax(0,1fr)]">
      <Surface tone="soft" className="self-start p-6 xl:sticky xl:top-6">
        <p className="section-kicker">Ingredients</p>
        <div className="mt-4">
          <UnlinkedBanner recipe={recipe} onRecipeUpdated={onRecipeUpdated} />
        </div>
        <div className="space-y-2">
          {(recipe.ingredients || []).map(ingredient => {
            const isMissing = recipe.missing_ingredients?.some(item => (
              item.ingredient === ingredient.food_item_name || item.ingredient === ingredient.name
            ));
            const unlinked = !ingredient.food_item_id && !!ingredient.id;

            return (
              <div key={ingredient.id || ingredient.name || ingredient.raw_text} className={`group flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 ${unlinked ? 'border-amber-200/80 bg-amber-50/30' : 'border-slate-200/70 bg-white'}`}>
                <span className="text-sm font-medium text-slate-700">
                  {ingredient.raw_text || ingredient.food_item_name || ingredient.name}
                </span>
                <span className="flex items-center gap-2">
                  {unlinked && onRecipeUpdated && (
                    <LinkButton recipe={recipe} ingredient={ingredient} onRecipeUpdated={onRecipeUpdated} />
                  )}
                  {isMissing && (
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-700">
                      Need
                    </span>
                  )}
                  {onEditNutrition && ingredient.food_item_id && (
                    <button
                      type="button"
                      onClick={() => onEditNutrition(ingredient)}
                      title="Edit nutrition for this ingredient"
                      className="rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-300 transition-colors hover:bg-teal-50 hover:text-teal-700 group-hover:text-slate-500"
                    >
                      Macros
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </div>

        <button
          onClick={onStartCook}
          disabled={!recipe.steps?.length}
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
              {recipe.estimated_minutes || (recipe.total_time_seconds ? Math.round(recipe.total_time_seconds / 60) : '?')}
            </p>
          </div>
          <div className="rounded-3xl border border-slate-200/70 bg-white/80 px-4 py-4">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Steps</p>
            <p className="mt-2 text-2xl font-black text-slate-900">{recipe.steps?.length || 0}</p>
          </div>
          <div className="rounded-3xl border border-slate-200/70 bg-white/80 px-4 py-4">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Missing</p>
            <p className="mt-2 text-2xl font-black text-slate-900">{recipe.missing_ingredients?.length || 0}</p>
          </div>
        </div>

        <NutritionStrip nutrition={recipe.nutrition} />

        <Surface className="p-6 md:p-8">
          <p className="section-kicker">Steps</p>
          <div className="mt-6 space-y-8">
            {recipe.steps?.length > 0 ? (
              recipe.steps.map((step, index) => (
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

export default RecipeDetail;
