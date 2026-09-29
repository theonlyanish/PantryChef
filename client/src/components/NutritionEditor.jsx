import React, { useEffect, useRef, useState } from 'react';
import { Icons } from './icons';
import { fetchFoodItemNutrition, saveFoodItemNutrition, resetFoodItemNutrition, scanNutritionPanel } from '../lib/api';

const readFileAsBase64 = (file) => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result.split(',')[1]);
  reader.onerror = () => reject(new Error('Failed to read image file'));
  reader.readAsDataURL(file);
});

const BASIS_LABEL = {
  per_100g: 'read straight from the per 100 g column',
  per_100ml_with_density: 'per 100 mL, converted using the serving weight',
  per_100ml_assumed_water: 'per 100 mL, assumed 1 g per mL',
  per_serving_scaled: 'scaled up from the per-serving column'
};

const FIELDS = [
  { key: 'kcal', label: 'Calories', unit: 'kcal', step: '1' },
  { key: 'protein_g', label: 'Protein', unit: 'g', step: '0.1' },
  { key: 'carbs_g', label: 'Carbs', unit: 'g', step: '0.1' },
  { key: 'fat_g', label: 'Fat', unit: 'g', step: '0.1' },
  { key: 'fibre_g', label: 'Fibre', unit: 'g', step: '0.1' }
];

const SOURCE_LABEL = {
  seed: 'Reference table',
  user: 'Entered by you',
  label_scan: 'From packet label',
  ai_estimate: 'AI estimate'
};

function toInput(v) {
  return v === null || v === undefined ? '' : String(v);
}

/**
 * Edit per-100 g nutrition for one food item. Values typed here override the
 * reference table for every recipe that uses the item. Blank fields keep the
 * reference value, so you can correct just protein from a packet label.
 */
const NutritionEditor = ({ foodItemId, ingredientLabel, onClose, onSaved }) => {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({});
  const [source, setSource] = useState('user');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState(null);
  const cameraInputRef = useRef(null);
  const libraryInputRef = useRef(null);

  const handleLabelPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setScanning(true);
    setError('');
    setScanNote(null);
    try {
      const base64 = await readFileAsBase64(file);
      const mediaType = file.type && file.type.startsWith('image/') ? file.type : 'image/jpeg';
      const result = await scanNutritionPanel(base64, mediaType);
      const v = result.values || {};
      setForm({
        kcal: toInput(v.kcal),
        protein_g: toInput(v.protein_g),
        carbs_g: toInput(v.carbs_g),
        fat_g: toInput(v.fat_g),
        fibre_g: toInput(v.fibre_g),
        grams_per_count: toInput(v.grams_per_count),
        grams_per_ml: toInput(v.grams_per_ml)
      });
      setSource('label_scan');
      setScanNote({
        product: result.meta?.product_name,
        basis: BASIS_LABEL[result.meta?.basis] || result.meta?.basis,
        confidence: result.meta?.confidence,
        notes: result.meta?.notes
      });
    } catch (err) {
      setError(err.message || 'Label scan failed');
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchFoodItemNutrition(foodItemId)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        const base = d.override || {};
        setForm({
          kcal: toInput(base.kcal),
          protein_g: toInput(base.protein_g),
          carbs_g: toInput(base.carbs_g),
          fat_g: toInput(base.fat_g),
          fibre_g: toInput(base.fibre_g),
          grams_per_count: toInput(base.grams_per_count),
          grams_per_ml: toInput(base.grams_per_ml)
        });
        setSource(d.override?.source === 'label_scan' ? 'label_scan' : 'user');
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [foodItemId]);

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const saved = await saveFoodItemNutrition(foodItemId, { ...form, source });
      setData(saved);
      if (onSaved) await onSaved(saved);
      onClose();
    } catch (e) {
      setError(e.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    setSaving(true);
    setError('');
    try {
      const reset = await resetFoodItemNutrition(foodItemId);
      setData(reset);
      if (onSaved) await onSaved(reset);
      onClose();
    } catch (e) {
      setError(e.message || 'Failed to reset');
    } finally {
      setSaving(false);
    }
  };

  const resolved = data?.resolved;
  const hasOverride = !!data?.override;
  const name = data?.food_item?.name || ingredientLabel || 'ingredient';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
      <div className="workspace-panel w-full max-w-xl space-y-5 p-6">
        <div className="flex items-start justify-between">
          <div>
            <p className="section-kicker">Nutrition per 100 g</p>
            <h3 className="mt-2 text-2xl font-black text-slate-900">{name}</h3>
            <p className="mt-1 text-sm text-slate-500">
              {loading ? 'Loading...' : resolved
                ? <>Currently using <span className="font-bold text-slate-700">{SOURCE_LABEL[resolved.source] || resolved.source}</span>{resolved.matched && resolved.source === 'seed' ? <> (matched "{resolved.matched}")</> : null}. Blank fields keep the reference value.</>
                : 'No reference match. Enter values from the packet or a nutrition database.'}
            </p>
          </div>
          <button onClick={onClose} className="rounded-full p-2 text-slate-400 hover:text-slate-700" aria-label="Close">
            <Icons.Close size={20} />
          </button>
        </div>

        {!loading && (
          <>
            <div className="flex flex-col gap-2 rounded-2xl border border-dashed border-teal-200 bg-teal-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-black text-slate-900">Scan the packet's nutrition panel</p>
                <p className="text-xs text-slate-500">The vision model reads the label and fills the fields below. Check them before saving.</p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  disabled={scanning || saving}
                  className="rounded-2xl bg-teal-600 px-3 py-2 text-xs font-black uppercase tracking-[0.16em] text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
                >
                  {scanning ? 'Reading...' : 'Take photo'}
                </button>
                <button
                  type="button"
                  onClick={() => libraryInputRef.current?.click()}
                  disabled={scanning || saving}
                  className="rounded-2xl border border-teal-200 bg-white px-3 py-2 text-xs font-black uppercase tracking-[0.16em] text-teal-700 transition-colors hover:bg-teal-50 disabled:text-slate-300"
                >
                  Upload
                </button>
                <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleLabelPhoto} />
                <input ref={libraryInputRef} type="file" accept="image/*" className="hidden" onChange={handleLabelPhoto} />
              </div>
            </div>

            {scanNote && (
              <div className="rounded-2xl bg-amber-50 px-4 py-3 text-xs text-amber-800">
                <span className="font-black">Filled from label</span>
                {scanNote.product ? <> for <span className="font-bold">{scanNote.product}</span></> : null}
                {scanNote.basis ? <>, {scanNote.basis}</> : null}
                {scanNote.confidence != null ? <>. Legibility {Math.round(scanNote.confidence * 100)}%</> : null}.
                {scanNote.notes ? <> {scanNote.notes}</> : null}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {FIELDS.map((f) => (
                <div key={f.key} className={`rounded-2xl px-3 py-3 ${f.key === 'protein_g' ? 'bg-teal-50' : 'bg-slate-50'}`}>
                  <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">{f.label}</label>
                  <input
                    type="number"
                    min="0"
                    step={f.step}
                    inputMode="decimal"
                    value={form[f.key] ?? ''}
                    onChange={setField(f.key)}
                    placeholder={resolved ? String(Math.round((resolved[f.key] ?? 0) * 10) / 10) : '0'}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-lg font-black text-slate-900 focus:border-teal-400 focus:outline-none"
                  />
                  <p className="mt-1 text-[10px] font-bold text-slate-400">{f.unit}</p>
                </div>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Weight of one piece</label>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="decimal"
                    value={form.grams_per_count ?? ''}
                    onChange={setField('grams_per_count')}
                    placeholder={resolved?.grams_per_count != null ? String(resolved.grams_per_count) : 'unknown'}
                    className="field-shell w-full"
                  />
                  <span className="text-xs font-bold text-slate-400">g each</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">Used when a recipe says "2 eggs" or "1 onion".</p>
              </div>
              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Density</label>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    inputMode="decimal"
                    value={form.grams_per_ml ?? ''}
                    onChange={setField('grams_per_ml')}
                    placeholder={resolved?.grams_per_ml != null ? String(resolved.grams_per_ml) : '1.0'}
                    className="field-shell w-full"
                  />
                  <span className="text-xs font-bold text-slate-400">g per ml</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">Used for cups and spoons. Water is 1.0, oil 0.92, flour 0.53.</p>
              </div>
            </div>

            <div>
              <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Where did these numbers come from?</label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {[
                  { key: 'label_scan', label: 'Packet label' },
                  { key: 'user', label: 'My own estimate' }
                ].map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setSource(opt.key)}
                    className={`rounded-2xl border px-3 py-2.5 text-sm font-black transition-all ${
                      source === opt.key ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {error && <p className="text-sm font-bold text-rose-700">{error}</p>}

        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            onClick={handleSave}
            disabled={loading || saving}
            className="flex-1 rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
          >
            {saving ? 'Saving...' : 'Save for every recipe using this'}
          </button>
          {hasOverride && (
            <button
              onClick={handleReset}
              disabled={saving}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-600 transition-colors hover:bg-slate-50 disabled:text-slate-300"
            >
              Reset to reference
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default NutritionEditor;
