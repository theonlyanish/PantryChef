import React from 'react';
import { Icons } from '../components/icons';
import { Surface, getExpiryMeta } from '../components/ui';

// ============================
// SCREEN: Dashboard
// ============================
const HomeScreen = ({
  dashboardStats,
  expiryQueue,
  cookableRecipes,
  pantryWatchlist,
  quickAddOpen,
  quickAddForm,
  onOpenQuickAdd,
  onOpenEngine,
  onRecipeSelect,
  onUseItUp
}) => (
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
              onClick={onOpenQuickAdd}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-black text-slate-900 transition-transform hover:-translate-y-0.5"
            >
              <Icons.Plus size={16} /> Quick add ingredient
            </button>
            <button
              onClick={onOpenEngine}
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

    {quickAddOpen && quickAddForm}

    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_360px]">
      <Surface className="p-6 md:p-7">
        <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="section-kicker">Cook tonight</p>
            <h2 className="mt-3 text-3xl font-black text-slate-900">Deterministic shortlist</h2>
            <p className="mt-2 text-sm text-slate-500">Ranked directly from pantry coverage before any AI drafting.</p>
          </div>
          <button
            onClick={onOpenEngine}
            className="rounded-2xl border border-slate-200 px-4 py-2 text-xs font-black uppercase tracking-[0.2em] text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-900"
          >
            Open engine
          </button>
        </div>

        <div className="mt-4 divide-y divide-slate-100">
          {cookableRecipes.slice(0, 4).map(recipe => (
            <button
              key={recipe.recipe_id}
              onClick={() => onRecipeSelect(recipe)}
              className="group flex w-full flex-col gap-3 py-4 text-left transition-colors hover:bg-slate-50/70"
            >
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <h3 className="truncate text-lg font-black text-slate-900 transition-colors group-hover:text-teal-700">{recipe.recipe_title}</h3>
                  <p className="mt-1 text-sm text-slate-500">
                    {recipe.coverage_percent}% in pantry / {recipe.missing_ingredients?.length || 0} missing / {recipe.estimated_minutes || '?'} min
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {recipe.nutrition && (
                    <span className="inline-flex rounded-full bg-teal-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-teal-700">
                      {Math.round(recipe.nutrition.protein_g)}g protein
                    </span>
                  )}
                  <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-emerald-700">
                    Score {recipe.final_score}%
                  </span>
                </div>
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
            onClick={() => onUseItUp('combine')}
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

export default HomeScreen;
