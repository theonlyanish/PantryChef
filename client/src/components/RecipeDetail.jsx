import React from 'react';
import { Icons } from './icons';
import { Surface } from './ui';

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
  onEditNutrition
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
        <div className="mt-4 space-y-2">
          {(recipe.ingredients || []).map(ingredient => {
            const isMissing = recipe.missing_ingredients?.some(item => (
              item.ingredient === ingredient.food_item_name || item.ingredient === ingredient.name
            ));

            return (
              <div key={ingredient.id || ingredient.name || ingredient.raw_text} className="group flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3">
                <span className="text-sm font-medium text-slate-700">
                  {ingredient.raw_text || ingredient.food_item_name || ingredient.name}
                </span>
                <span className="flex items-center gap-2">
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
