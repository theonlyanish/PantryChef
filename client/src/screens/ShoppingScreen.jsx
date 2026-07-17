import React from 'react';
import { Icons } from '../components/icons';
import { Surface } from '../components/ui';
import AutosuggestInput from '../components/AutosuggestInput';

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

// ============================
// SCREEN: Shopping List
// ============================
const ShoppingScreen = ({
  shoppingItems,
  shoppingGrouped,
  shoppingNewName,
  setShoppingNewName,
  onAddItem,
  onToggleItem,
  onMarkBought,
  onDeleteItem,
  onClearChecked
}) => (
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
            onClick={onClearChecked}
            className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-500 transition-colors hover:border-slate-300 hover:text-slate-900"
          >
            Clear bought
          </button>
        )}
      </div>
    </div>

    <Surface className="p-4 md:p-5">
      <form onSubmit={onAddItem} className="flex gap-3">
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
                    onClick={() => onToggleItem(item.id, item.checked)}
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
                      onClick={() => onMarkBought(item.id)}
                      className="rounded-2xl bg-emerald-50 px-3 py-2 text-xs font-black uppercase tracking-wider text-emerald-700 transition-colors hover:bg-emerald-100"
                    >
                      Bought
                    </button>
                  )}
                  <button
                    onClick={() => onDeleteItem(item.id)}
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

export default ShoppingScreen;
