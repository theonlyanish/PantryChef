import React, { useEffect, useMemo, useState } from 'react';
import { Icons } from '../components/icons';
import { Surface } from '../components/ui';
import {
  fetchPlanWeek,
  addPlanEntry,
  updatePlanEntry,
  deletePlanEntry,
  fetchPlanShortfall,
  addPlanShortfallToShopping,
  markPlanEntryCooked,
  unmarkPlanEntryCooked
} from '../lib/api';

const SLOTS = ['breakfast', 'lunch', 'dinner', 'snack'];
const SLOT_LABEL = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };

const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return [dt.getFullYear(), String(dt.getMonth() + 1).padStart(2, '0'), String(dt.getDate()).padStart(2, '0')].join('-');
};
const dayName = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' });
const dayNum = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
const rangeLabel = (start, end) => `${dayNum(start)} to ${dayNum(end)}`;

// ============================
// SCREEN: Weekly plan
// ============================
const PlanScreen = ({ recipes = [], onRecipeSelect, onShoppingChanged, onCooked, showToast }) => {
  const [start, setStart] = useState(null); // null = this week (server default)
  const [week, setWeek] = useState(null);
  const [shortfall, setShortfall] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [picker, setPicker] = useState(null); // { date, slot, query, recipeId?, servings }

  const load = async (s = start) => {
    setLoading(true);
    try {
      const [w, sf] = await Promise.all([fetchPlanWeek(s), fetchPlanShortfall(s)]);
      setWeek(w);
      setShortfall(sf);
      if (!s) setStart(w.start);
    } catch (e) {
      showToast('error', e.message || 'Failed to load plan');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(start); }, [start]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyWeek = (w) => {
    setWeek(w);
    fetchPlanShortfall(w.start).then(setShortfall).catch(() => {});
  };

  const handleAdd = async () => {
    if (!picker?.recipeId) return;
    setBusy('add');
    try {
      const w = await addPlanEntry({ plan_date: picker.date, slot: picker.slot, recipe_id: picker.recipeId, servings: picker.servings || null });
      applyWeek(w);
      setPicker(null);
    } catch (e) {
      showToast('error', e.message);
    } finally {
      setBusy('');
    }
  };

  const handleRemove = async (entry) => {
    setBusy(entry.id);
    try {
      applyWeek(await deletePlanEntry(entry.id));
    } catch (e) {
      showToast('error', e.message);
    } finally {
      setBusy('');
    }
  };

  const handleMove = async (entry, delta) => {
    setBusy(entry.id);
    try {
      applyWeek(await updatePlanEntry(entry.id, { plan_date: addDays(entry.plan_date, delta) }));
    } catch (e) {
      showToast('error', e.message);
    } finally {
      setBusy('');
    }
  };

  const handleServings = async (entry, value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return;
    try {
      applyWeek(await updatePlanEntry(entry.id, { servings: n }));
    } catch (e) {
      showToast('error', e.message);
    }
  };

  const handlePlanHint = async (hint, recipe) => {
    setBusy(`hint-${hint.food_item_id}`);
    try {
      const w = await addPlanEntry({ plan_date: hint.suggested_date, slot: 'dinner', recipe_id: recipe.id });
      applyWeek(w);
      showToast('success', `${recipe.title} planned for ${dayName(hint.suggested_date)}`);
    } catch (e) {
      showToast('error', e.message);
    } finally {
      setBusy('');
    }
  };

  const handleCooked = async (entry) => {
    setBusy(entry.id);
    try {
      if (entry.cooked_log_id) {
        applyWeek(await unmarkPlanEntryCooked(entry.id));
        showToast('success', 'Unmarked. The pantry deduction and cook log are kept.');
      } else {
        const r = await markPlanEntryCooked(entry.id);
        applyWeek(r.week);
        const n = r.decremented?.length || 0;
        showToast('success', n ? `Logged. ${n} pantry item(s) deducted.` : 'Logged. Nothing in the pantry to deduct.');
        if (onCooked) onCooked();
      }
    } catch (e) {
      showToast('error', e.message);
    } finally {
      setBusy('');
    }
  };

  const handleShop = async () => {
    setBusy('shop');
    try {
      const r = await addPlanShortfallToShopping(week.start);
      showToast('success', r.added_count ? `${r.added_count} item(s) added to the shopping list` : 'Everything short is already on the list');
      if (onShoppingChanged) onShoppingChanged();
    } catch (e) {
      showToast('error', e.message);
    } finally {
      setBusy('');
    }
  };

  const pickerResults = useMemo(() => {
    if (!picker) return [];
    const q = (picker.query || '').trim().toLowerCase();
    const list = q ? recipes.filter(r => r.title.toLowerCase().includes(q)) : recipes;
    return list.slice(0, 8);
  }, [picker, recipes]);

  if (loading && !week) {
    return <div className="py-20 text-center text-sm font-bold text-slate-400">Loading plan...</div>;
  }
  if (!week) return null;

  const isThisWeek = week.start === weekStartOf(week.today);
  const summary = week.summary || {};

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="section-kicker">Weekly plan</p>
          <h2 className="mt-3 text-4xl font-black text-slate-900">{rangeLabel(week.start, week.end)}</h2>
          <p className="mt-2 text-sm text-slate-500">
            {summary.meals_planned
              ? `${summary.meals_planned} meals over ${summary.days_planned} days. ${summary.meals_missing_ingredients} still need ingredients.`
              : 'Nothing planned yet. Add a meal to any day, or take a hint from what is expiring.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setStart(addDays(week.start, -7))} className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-black text-slate-600 hover:bg-slate-50">Prev</button>
          <button onClick={() => setStart(null)} disabled={isThisWeek} className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-black text-slate-600 hover:bg-slate-50 disabled:text-slate-300">This week</button>
          <button onClick={() => setStart(addDays(week.start, 7))} className="rounded-2xl border border-slate-200 bg-white px-4 py-2 text-sm font-black text-slate-600 hover:bg-slate-50">Next</button>
        </div>
      </div>

      {summary.meals_planned > 0 && (
        <div className="grid gap-3 sm:grid-cols-4">
          <Stat label="Protein / day" value={`${Math.round(summary.avg_per_day?.protein_g ?? 0)}g`} tone="teal" />
          <Stat label="Calories / day" value={Math.round(summary.avg_per_day?.kcal ?? 0)} />
          <Stat label="Meals planned" value={summary.meals_planned} />
          <Stat label="Need shopping" value={shortfall?.items?.length ?? 0} tone={shortfall?.items?.length ? 'amber' : 'default'} />
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
        {week.days.map(day => {
          const isToday = day.date === week.today;
          const isPast = day.date < week.today;
          return (
            <Surface key={day.date} tone={isToday ? 'default' : 'soft'} className={`flex min-h-[180px] flex-col p-4 ${isToday ? 'ring-2 ring-teal-500/40' : ''} ${isPast ? 'opacity-70' : ''}`}>
              <div className="flex items-start justify-between">
                <div>
                  <p className={`text-[10px] font-black uppercase tracking-[0.18em] ${isToday ? 'text-teal-700' : 'text-slate-400'}`}>{dayName(day.date)}{isToday ? ' / today' : ''}</p>
                  <p className="text-lg font-black text-slate-900">{dayNum(day.date)}</p>
                </div>
                <button
                  onClick={() => setPicker({ date: day.date, slot: 'dinner', query: '', recipeId: null, servings: '' })}
                  className="rounded-full bg-white p-1.5 text-slate-400 shadow-sm transition-colors hover:text-teal-700"
                  title="Add a meal"
                >
                  <Icons.Plus size={16} />
                </button>
              </div>

              <div className="mt-3 flex-1 space-y-2">
                {day.entries.map(entry => (
                  <div key={entry.id} className={`rounded-2xl border px-3 py-2.5 ${entry.cooked_log_id ? 'border-emerald-200 bg-emerald-50/60' : 'border-slate-200/70 bg-white'}`}>
                    <div className="flex items-center justify-between">
                      <p className="text-[9px] font-black uppercase tracking-[0.18em] text-slate-400">{SLOT_LABEL[entry.slot]}</p>
                      {entry.cooked_log_id && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-emerald-700">Cooked</span>
                      )}
                    </div>
                    <button onClick={() => onRecipeSelect({ id: entry.recipe_id })} className="mt-0.5 block w-full text-left text-sm font-black leading-tight text-slate-900 hover:text-teal-700">
                      {entry.recipe_title}
                    </button>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {entry.nutrition && (
                        <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-teal-700">
                          {Math.round(entry.nutrition.protein_g)}g P
                        </span>
                      )}
                      {entry.cookability && entry.cookability.missing_count > 0 ? (
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-amber-700" title={entry.cookability.missing.join(', ')}>
                          {entry.cookability.missing_count} missing
                        </span>
                      ) : entry.cookability ? (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-emerald-700">Ready</span>
                      ) : null}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-1">
                      <label className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
                        <input
                          type="number" min="0.5" step="0.5"
                          defaultValue={entry.servings ?? ''}
                          onBlur={(e) => e.target.value !== String(entry.servings ?? '') && handleServings(entry, e.target.value)}
                          className="w-12 rounded-lg border border-slate-200 px-1.5 py-0.5 text-xs font-black text-slate-700"
                        />
                        serves
                      </label>
                      <span className="flex items-center gap-0.5">
                        <IconBtn
                          title={entry.cooked_log_id ? 'Unmark cooked' : 'Mark as cooked (logs it and deducts the pantry)'}
                          onClick={() => handleCooked(entry)}
                          disabled={busy === entry.id}
                          active={!!entry.cooked_log_id}
                        >
                          <Icons.Check size={12} />
                        </IconBtn>
                        <IconBtn title="Earlier" onClick={() => handleMove(entry, -1)} disabled={busy === entry.id || day.date === week.start}>‹</IconBtn>
                        <IconBtn title="Later" onClick={() => handleMove(entry, 1)} disabled={busy === entry.id || day.date === week.end}>›</IconBtn>
                        <IconBtn title="Remove" onClick={() => handleRemove(entry)} disabled={busy === entry.id} danger>×</IconBtn>
                      </span>
                    </div>
                  </div>
                ))}
                {day.entries.length === 0 && (
                  <button onClick={() => setPicker({ date: day.date, slot: 'dinner', query: '', recipeId: null, servings: '' })} className="w-full rounded-2xl border border-dashed border-slate-200 px-3 py-4 text-xs font-bold text-slate-400 transition-colors hover:border-teal-300 hover:text-teal-700">
                    Add a meal
                  </button>
                )}
              </div>

              {day.counted_meals > 0 && (
                <p className="mt-3 border-t border-slate-100 pt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
                  {Math.round(day.totals.kcal)} kcal / <span className="text-teal-700">{Math.round(day.totals.protein_g)}g protein</span>
                </p>
              )}
            </Surface>
          );
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Surface className="p-6 md:p-7">
          <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="section-kicker">Shopping for this week</p>
              <h3 className="mt-3 text-2xl font-black text-slate-900">What the plan needs</h3>
              <p className="mt-2 text-sm text-slate-500">Planned meals minus what the pantry already holds, scaled by servings.</p>
            </div>
            <button
              onClick={handleShop}
              disabled={busy === 'shop' || !shortfall?.items?.length}
              className="rounded-2xl bg-teal-600 px-4 py-2.5 text-xs font-black uppercase tracking-[0.18em] text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
            >
              {busy === 'shop' ? 'Adding...' : 'Add all to shopping list'}
            </button>
          </div>
          {!shortfall?.items?.length ? (
            <p className="py-8 text-center text-sm font-bold text-slate-400">
              {summary.meals_planned ? 'The pantry covers everything planned.' : 'Plan some meals to see what to buy.'}
            </p>
          ) : (
            <div className="mt-3 divide-y divide-slate-100">
              {shortfall.items.map(item => (
                <div key={item.name} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-black text-slate-800">{item.name}</p>
                    <p className="truncate text-xs text-slate-400">{item.recipes.join(', ')}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-700">
                    {item.short != null ? `${formatQty(item.short)} ${unitLabel(item.unit_ucum)}` : 'some'}
                    {item.have > 0 ? ` more` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Surface>

        <Surface tone="soft" className="p-6 md:p-7">
          <p className="section-kicker">Use it before it goes</p>
          <h3 className="mt-3 text-2xl font-black text-slate-900">Expiry hints</h3>
          <p className="mt-2 text-sm text-slate-500">Pantry items expiring this week and recipes that use them, with a suggested day.</p>
          {!week.hints?.length ? (
            <p className="py-8 text-center text-sm font-bold text-slate-400">Nothing expiring that has a matching recipe.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {week.hints.map(hint => (
                <div key={hint.food_item_id} className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-black text-slate-900">{hint.name}</p>
                    <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-700">expires {dayNum(hint.expiry_date)}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {hint.recipes.map(r => (
                      <button
                        key={r.id}
                        onClick={() => handlePlanHint(hint, r)}
                        disabled={busy === `hint-${hint.food_item_id}`}
                        className="rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-black text-teal-700 transition-colors hover:bg-teal-100 disabled:opacity-50"
                        title={`Plan for ${dayName(hint.suggested_date)} ${dayNum(hint.suggested_date)}`}
                      >
                        {r.title} → {dayName(hint.suggested_date)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Surface>
      </div>

      {picker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="workspace-panel w-full max-w-lg space-y-4 p-6">
            <div className="flex items-start justify-between">
              <div>
                <p className="section-kicker">Add a meal</p>
                <h3 className="mt-2 text-2xl font-black text-slate-900">{dayName(picker.date)} {dayNum(picker.date)}</h3>
              </div>
              <button onClick={() => setPicker(null)} className="rounded-full p-2 text-slate-400 hover:text-slate-700" aria-label="Close"><Icons.Close size={20} /></button>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {SLOTS.map(s => (
                <button key={s} onClick={() => setPicker(p => ({ ...p, slot: s }))} className={`rounded-2xl border px-2 py-2 text-xs font-black transition-all ${picker.slot === s ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                  {SLOT_LABEL[s]}
                </button>
              ))}
            </div>
            <input
              autoFocus
              value={picker.query}
              onChange={(e) => setPicker(p => ({ ...p, query: e.target.value, recipeId: null }))}
              placeholder="Search your recipes"
              className="field-shell w-full"
            />
            <div className="max-h-56 space-y-1 overflow-auto">
              {pickerResults.map(r => (
                <button
                  key={r.id}
                  onClick={() => setPicker(p => ({ ...p, recipeId: r.id, query: r.title, servings: p.servings || r.servings || '' }))}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-bold transition-colors ${picker.recipeId === r.id ? 'bg-teal-50 text-teal-700' : 'text-slate-700 hover:bg-slate-50'}`}
                >
                  <span className="truncate">{r.title}</span>
                  {r.servings ? <span className="text-xs text-slate-400">serves {r.servings}</span> : null}
                </button>
              ))}
              {pickerResults.length === 0 && <p className="px-3 py-4 text-xs font-bold text-slate-400">No recipes match. Import or save one in the Library first.</p>}
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
                Servings
                <input type="number" min="0.5" step="0.5" value={picker.servings} onChange={(e) => setPicker(p => ({ ...p, servings: e.target.value }))} className="field-shell w-20" />
              </label>
              <button onClick={handleAdd} disabled={!picker.recipeId || busy === 'add'} className="ml-auto rounded-2xl bg-teal-600 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300">
                {busy === 'add' ? 'Adding...' : 'Add to plan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const weekStartOf = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return addDays(iso, -((dt.getDay() + 6) % 7));
};

const formatQty = (n) => (Number.isInteger(n) ? n : Math.round(n * 10) / 10);
const unitLabel = (u) => (u === '{count}' ? '' : u);

const Stat = ({ label, value, tone = 'default' }) => (
  <div className={`rounded-3xl px-4 py-4 ${tone === 'teal' ? 'bg-teal-50' : tone === 'amber' ? 'bg-amber-50' : 'border border-slate-200/70 bg-white/80'}`}>
    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{label}</p>
    <p className={`mt-2 text-2xl font-black ${tone === 'teal' ? 'text-teal-700' : tone === 'amber' ? 'text-amber-700' : 'text-slate-900'}`}>{value}</p>
  </div>
);

const IconBtn = ({ children, onClick, title, disabled, danger, active }) => (
  <button
    type="button" onClick={onClick} title={title} disabled={disabled}
    className={`flex h-6 w-6 items-center justify-center rounded-lg text-sm font-black leading-none transition-colors disabled:opacity-30 ${
      active ? 'bg-emerald-100 text-emerald-700 hover:bg-emerald-200'
        : danger ? 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
          : 'text-slate-400 hover:bg-slate-100 hover:text-slate-800'
    }`}
  >
    {children}
  </button>
);

export default PlanScreen;
