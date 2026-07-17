import React, { useState } from 'react';
import { Icons } from './icons';
import { cookedRecipe } from '../lib/api';

// "I cooked this" dialog: logs a cook, shows what was deducted from the pantry.
const CookedDialog = ({ recipe, onClose, onLogged }) => {
  const [multiplier, setMultiplier] = useState(1);
  const [rating, setRating] = useState(0);
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  if (!recipe) return null;

  const handleSubmit = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await cookedRecipe(recipe.id, {
        servings_multiplier: Number(multiplier) || 1,
        rating: rating || null,
        notes: notes.trim() || null
      });
      setResult(data);
      if (onLogged) await onLogged(data);
    } catch (err) {
      setError(err.message || 'Failed to log cook');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg workspace-panel p-6 space-y-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="section-kicker">I cooked this</p>
            <h3 className="mt-2 text-2xl font-black text-slate-900">{recipe.title}</h3>
            <p className="mt-1 text-sm text-slate-500">
              {result ? 'Pantry updated from this cook.' : 'Log the cook to deduct used ingredients from your pantry.'}
            </p>
          </div>
          <button onClick={onClose} className="rounded-full p-2 text-slate-400 hover:text-slate-700">
            <Icons.Close size={20} />
          </button>
        </div>

        {!result ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Servings multiplier</label>
                <input
                  type="number"
                  min="0.25"
                  step="0.25"
                  value={multiplier}
                  onChange={e => setMultiplier(e.target.value)}
                  className="field-shell mt-2 w-full"
                />
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Rating (optional)</label>
                <div className="mt-2 flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(r => (r === star ? 0 : star))}
                      className={`rounded-lg p-1.5 transition-colors ${star <= rating ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}
                      title={`${star} star${star > 1 ? 's' : ''}`}
                    >
                      <Icons.Star size={20} />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Notes (optional)</label>
              <textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Any tweaks or thoughts for next time"
                className="field-shell mt-2 min-h-[80px] w-full resize-none"
              />
            </div>

            {error && <p className="text-sm font-bold text-rose-700">{error}</p>}

            <button
              onClick={handleSubmit}
              disabled={loading}
              className="w-full rounded-2xl bg-emerald-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-emerald-700 disabled:bg-slate-300"
            >
              {loading ? 'Logging cook...' : 'Log cook and update pantry'}
            </button>
          </>
        ) : (
          <>
            <div className="space-y-3">
              <div>
                <p className="text-sm font-black text-slate-900">
                  Deducted from pantry ({result.decremented?.length || 0})
                </p>
                <div className="mt-2 max-h-40 space-y-2 overflow-auto">
                  {(result.decremented || []).length === 0 ? (
                    <p className="text-sm text-slate-500">Nothing was deducted.</p>
                  ) : (
                    result.decremented.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5">
                        <span className="text-sm font-bold text-slate-700">{item.ingredient}</span>
                        <span className="text-xs font-black text-emerald-700">-{item.amount} {item.unit}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {(result.skipped || []).length > 0 && (
                <div>
                  <p className="text-sm font-black text-slate-900">Skipped ({result.skipped.length})</p>
                  <div className="mt-2 max-h-32 space-y-2 overflow-auto">
                    {result.skipped.map((item, idx) => (
                      <div key={idx} className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5">
                        <span className="text-sm font-bold text-slate-700">{item.ingredient}</span>
                        <span className="text-xs font-medium text-amber-700">{item.reason}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={onClose}
              className="w-full rounded-2xl bg-slate-900 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-black"
            >
              Done
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default CookedDialog;
