import React from 'react';
import AutosuggestInput from './AutosuggestInput';

// Quick Add Form (reusable across Home and Pantry screens)
const QuickAddForm = ({
  inputRef,
  name, onNameChange,
  location, onLocationChange,
  expiry, onExpiryChange,
  onSubmit,
  onClose
}) => (
  <form onSubmit={onSubmit} className="workspace-panel animate-in slide-in-from-top-2 p-4 md:p-5">
    <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 md:flex-row md:items-end md:justify-between">
      <div>
        <p className="section-kicker">Quick add</p>
        <h2 className="mt-2 text-2xl font-black text-slate-900 md:mt-3 md:text-3xl">Capture before you forget</h2>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="text-xs font-black uppercase tracking-[0.18em] text-slate-400 transition-colors hover:text-slate-700"
      >
        Close
      </button>
    </div>

    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_210px_210px_150px]">
      <AutosuggestInput
        inputRef={inputRef}
        value={name}
        onChange={onNameChange}
        placeholder="Add ingredient, staple, or opened item"
        className="field-shell w-full sm:col-span-2 lg:col-span-1"
      />
      <select
        value={location}
        onChange={e => onLocationChange(e.target.value)}
        className="field-shell w-full"
      >
        <option value="">Auto location</option>
        <option value="fridge">Fridge</option>
        <option value="pantry">Pantry</option>
        <option value="freezer">Freezer</option>
      </select>
      <input
        type="date"
        value={expiry}
        onChange={e => onExpiryChange(e.target.value)}
        className="field-shell w-full"
      />
      <button type="submit" className="rounded-2xl bg-slate-900 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-black sm:col-span-2 lg:col-span-1">
        Add item
      </button>
    </div>
  </form>
);

export default QuickAddForm;
