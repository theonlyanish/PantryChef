import React from 'react';
import { Icons } from '../components/icons';
import { Surface, getExpiryMeta } from '../components/ui';

// ============================
// Macro trend from the cook log
// ============================
const PROTEIN_TARGET_G = 25; // common per-meal guide for adults; drawn as a reference line

const weekLabel = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
};

/**
 * One series (average protein per logged meal, by week) as thin teal bars with
 * a dashed target line. Single series, so no legend; hover shows the week's
 * figures; the recent-cooks list below is the table view.
 */
const MacroTrend = ({ history, onRecipeSelect }) => {
  if (!history) return null;
  const { weeks = [], summary = {}, recent_cooks: recent = [] } = history;
  const hasData = summary.meals_with_nutrition > 0;

  const W = 560; const H = 150;
  const padL = 34; const padR = 10; const padT = 14; const padB = 26;
  const plotW = W - padL - padR; const plotH = H - padT - padB;
  const maxVal = Math.max(PROTEIN_TARGET_G * 1.4, ...weeks.map(w => w.avg_per_meal?.protein_g || 0));
  const y = (v) => padT + plotH - (v / maxVal) * plotH;
  const slot = plotW / Math.max(1, weeks.length);
  const barW = Math.min(28, slot * 0.55);

  const share = summary.energy_share_pct || {};
  const trend = summary.protein_trend_pct;

  return (
    <Surface className="p-6 md:p-7">
      <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="section-kicker">Cook history</p>
          <h2 className="mt-3 text-3xl font-black text-slate-900">Protein per meal</h2>
          <p className="mt-2 text-sm text-slate-500">
            Average protein in one serving of what you logged with "I cooked this", by week. Deterministic, from ingredient data.
          </p>
        </div>
        {hasData && (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">
            {summary.meals_with_nutrition} of {summary.cooks_logged} cooks counted
          </span>
        )}
      </div>

      {!hasData ? (
        <div className="py-10 text-center">
          <p className="text-lg font-black text-slate-900">No cooks logged yet.</p>
          <p className="mt-2 text-sm text-slate-500">Finish a recipe and tap "I cooked this" to start the trend.</p>
        </div>
      ) : (
        <>
          <div className="mt-5 grid gap-3 sm:grid-cols-4">
            <div className="rounded-3xl bg-teal-50 px-4 py-4">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Protein / meal</p>
              <p className="mt-2 text-2xl font-black text-teal-700">{Math.round(summary.avg_per_meal?.protein_g ?? 0)}<span className="ml-0.5 text-xs font-bold text-slate-400">g</span></p>
            </div>
            <div className="rounded-3xl border border-slate-200/70 bg-white/80 px-4 py-4">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Calories / meal</p>
              <p className="mt-2 text-2xl font-black text-slate-900">{Math.round(summary.avg_per_meal?.kcal ?? 0)}</p>
            </div>
            <div className="rounded-3xl border border-slate-200/70 bg-white/80 px-4 py-4">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Energy split</p>
              <p className="mt-2 text-sm font-black text-slate-900">
                P {share.protein ?? 0}% / C {share.carbs ?? 0}% / F {share.fat ?? 0}%
              </p>
            </div>
            <div className="rounded-3xl border border-slate-200/70 bg-white/80 px-4 py-4">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Hit {PROTEIN_TARGET_G}g+</p>
              <p className="mt-2 text-2xl font-black text-slate-900">
                {summary.meals_hitting_protein_target}<span className="text-sm font-bold text-slate-400"> / {summary.meals_with_nutrition}</span>
              </p>
            </div>
          </div>

          <div className="mt-5">
            <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Average protein per meal by week">
              {[0, 0.5, 1].map(f => {
                const v = Math.round(maxVal * f);
                return (
                  <g key={f}>
                    <line x1={padL} x2={W - padR} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeWidth="1" />
                    <text x={padL - 6} y={y(v) + 3} textAnchor="end" fontSize="9" fill="#94a3b8">{v}g</text>
                  </g>
                );
              })}
              <line
                x1={padL} x2={W - padR} y1={y(PROTEIN_TARGET_G)} y2={y(PROTEIN_TARGET_G)}
                stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4 4"
              />
              <text x={W - padR} y={y(PROTEIN_TARGET_G) - 4} textAnchor="end" fontSize="9" fontWeight="700" fill="#b45309">
                {PROTEIN_TARGET_G}g guide
              </text>
              {weeks.map((w, i) => {
                const v = w.avg_per_meal?.protein_g;
                const cx = padL + slot * i + slot / 2;
                const isLast = i === weeks.length - 1;
                const title = v == null
                  ? `Week of ${weekLabel(w.week_start)}: ${w.cooks ? `${w.cooks} cook(s), no ingredient data` : 'no cooks'}`
                  : `Week of ${weekLabel(w.week_start)}: ${w.counted_cooks} meal(s), ${v} g protein, ${w.avg_per_meal.kcal} kcal per meal`;
                return (
                  <g key={w.week_start}>
                    <title>{title}</title>
                    <rect x={cx - slot / 2} y={padT} width={slot} height={plotH} fill="transparent" />
                    {v != null ? (
                      <rect
                        x={cx - barW / 2} y={y(v)} width={barW} height={Math.max(2, y(0) - y(v))}
                        rx="4" fill={isLast ? '#0f766e' : '#14b8a6'}
                      />
                    ) : (
                      <rect x={cx - barW / 2} y={y(0) - 2} width={barW} height="2" rx="1" fill="#cbd5e1" />
                    )}
                    {v != null && (isLast || v === Math.max(...weeks.map(x => x.avg_per_meal?.protein_g || 0))) && (
                      <text x={cx} y={y(v) - 5} textAnchor="middle" fontSize="10" fontWeight="800" fill="#0f172a">{Math.round(v)}g</text>
                    )}
                    <text x={cx} y={H - 8} textAnchor="middle" fontSize="9" fill={isLast ? '#0f172a' : '#94a3b8'} fontWeight={isLast ? '800' : '500'}>
                      {weekLabel(w.week_start)}
                    </text>
                  </g>
                );
              })}
            </svg>
            {trend != null && (
              <p className="mt-1 text-xs text-slate-500">
                Recent weeks vs earlier: protein per meal {trend >= 0 ? 'up' : 'down'} {Math.abs(trend)}%.
              </p>
            )}
          </div>

          <div className="mt-5">
            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Recent cooks</p>
            <div className="mt-2 divide-y divide-slate-100">
              {recent.slice(0, 5).map(c => (
                <button
                  key={c.cook_log_id}
                  onClick={() => onRecipeSelect({ id: c.recipe_id })}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-slate-50/70"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-bold text-slate-800">{c.recipe_title}</span>
                    <span className="text-xs text-slate-400">{new Date(c.cooked_at.replace(' ', 'T') + 'Z').toLocaleDateString()}</span>
                  </span>
                  {c.per_serving ? (
                    <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-teal-700">
                      {Math.round(c.per_serving.protein_g)}g protein{c.confidence !== 'high' ? ' ~' : ''}
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">
                      no data
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </Surface>
  );
};

// ============================
// SCREEN: Dashboard
// ============================
const HomeScreen = ({
  dashboardStats,
  expiryQueue,
  macroHistory = null,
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

    <MacroTrend history={macroHistory} onRecipeSelect={onRecipeSelect} />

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
