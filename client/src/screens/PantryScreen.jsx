import React from 'react';
import { Icons } from '../components/icons';
import { Surface, StatusBadge, getExpiryMeta } from '../components/ui';

// ============================
// SCREEN: Pantry Desk
// ============================
const PantryScreen = ({
  pantryLocationOptions,
  pantryLocation,
  setPantryLocation,
  pantrySearch,
  setPantrySearch,
  filteredInventory,
  editingBatch,
  setEditingBatch,
  onUpdateBatch,
  onDeleteItem,
  quickAddOpen,
  onToggleQuickAdd,
  quickAddForm,
  onOpenScanner
}) => (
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
        <div className="grid grid-cols-2 gap-2 sm:flex">
          <button
            onClick={onOpenScanner}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-600 transition-colors hover:border-teal-300 hover:text-teal-700"
          >
            <Icons.Camera size={16} className="mr-1.5 inline" /> Scan
          </button>
          <button
            onClick={onToggleQuickAdd}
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

    {quickAddOpen && quickAddForm}

    {/* Phone layout: one card per batch. The table below is for md+ screens. */}
    <div className="space-y-2 md:hidden">
      {filteredInventory.map(item => {
        const expiryMeta = getExpiryMeta(item.expiry_date);
        const itemStateTone = item.state === 'opened'
          ? 'bg-amber-50 text-amber-700 border-amber-200'
          : 'bg-slate-100 text-slate-600 border-slate-200';
        const unitLabel = item.unit_ucum !== '{count}' ? item.unit_ucum : 'count';

        return (
          <Surface key={item.id} className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate font-black text-slate-900">{item.food_item_name}</div>
                <div className="mt-1 text-[11px] font-medium uppercase tracking-[0.16em] text-slate-400">
                  {item.location || 'Kitchen'} · {item.tier}
                </div>
              </div>
              <button
                onClick={() => onDeleteItem(item.food_item_id ?? item.id, item.food_item_name)}
                className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-300 transition-colors hover:bg-rose-50 hover:text-rose-600"
                title="Remove item"
                aria-label={`Remove ${item.food_item_name}`}
              >
                <Icons.Trash size={16} />
              </button>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {editingBatch === item.id ? (
                <input
                  type="number"
                  min="0"
                  inputMode="decimal"
                  defaultValue={item.quantity}
                  autoFocus
                  className="field-shell w-28 px-3 py-2"
                  onBlur={e => {
                    const newQty = Number(e.target.value);
                    if (newQty !== item.quantity) onUpdateBatch(item.id, { quantity: newQty });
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
                  {item.quantity} {unitLabel}
                </button>
              )}
              <StatusBadge expiry={item.expiry_date} />
              <span className="text-xs font-medium text-slate-500">{expiryMeta.short}</span>
              <span className={`inline-flex rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-[0.16em] ${itemStateTone}`}>
                {item.state || 'Tracked'}
              </span>
            </div>
          </Surface>
        );
      })}

      {filteredInventory.length === 0 && (
        <Surface className="px-6 py-14 text-center">
          <p className="text-lg font-black text-slate-900">
            {pantrySearch ? 'No items match this search.' : 'No items in this location yet.'}
          </p>
          <p className="mt-2 text-sm text-slate-500">Add something quickly and it will appear here with its batch status.</p>
        </Surface>
      )}
    </div>

    <Surface className="hidden overflow-hidden md:block">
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
                          if (newQty !== item.quantity) onUpdateBatch(item.id, { quantity: newQty });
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
                      onClick={() => onDeleteItem(item.food_item_id ?? item.id, item.food_item_name)}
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

export default PantryScreen;
