import React, { useState, useRef } from 'react';
import { Icons } from './icons';
import { scanPhoto, scanReceipt, quickAddBatch } from '../lib/api';

const todayPlusDays = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + (Number(days) || 0));
  return d.toISOString().slice(0, 10);
};

const LOCATIONS = ['pantry', 'fridge', 'freezer'];
const TIERS = ['staple', 'fridge', 'occasional', 'rare'];

// Map a vision category guess to a storage location the pantry understands.
const categoryGuessToLocation = (guess) => {
  const g = (guess || '').toLowerCase();
  if (/frozen|freezer|ice/.test(g)) return 'freezer';
  if (/dairy|produce|meat|fish|seafood|fridge|refriger|deli|egg|milk|cheese|yogurt/.test(g)) return 'fridge';
  return 'pantry';
};

const confidenceTone = (confidence) =>
  confidence >= 0.8
    ? 'bg-emerald-50 text-emerald-700'
    : confidence >= 0.5
      ? 'bg-amber-50 text-amber-700'
      : 'bg-rose-50 text-rose-700';

// Both scan modes produce the same editable row shape so one review UI serves both.
const receiptItemToRow = (item) => ({
  name: item.name || '',
  quantity: item.quantity ?? 1,
  unit: item.unit || '{count}',
  tier: 'staple',
  location: categoryGuessToLocation(item.category_guess),
  expiry_date: todayPlusDays(item.estimated_shelf_life_days),
  confidence: item.confidence ?? 0,
  checked: (item.confidence ?? 0) >= 0.5
});

const photoItemToRow = (item, location) => ({
  name: item.name || '',
  quantity: item.quantity ?? 1,
  unit: item.unit || '{count}',
  tier: TIERS.includes(item.tier) ? item.tier : 'staple',
  location,
  expiry_date: '',
  confidence: item.confidence ?? 0,
  checked: (item.confidence ?? 0) >= 0.5
});

const PhotoScanner = ({ onClose, onAdded, showToast }) => {
  const [scanMode, setScanMode] = useState('pantry'); // 'pantry' | 'receipt'
  const [scannerLocation, setScannerLocation] = useState('fridge');
  const [scanLoading, setScanLoading] = useState(false);
  const [rows, setRows] = useState(null);
  const cameraInputRef = useRef(null);
  const libraryInputRef = useRef(null);

  const readFileAsBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setScanLoading(true);
    setRows(null);

    try {
      const base64 = await readFileAsBase64(file);
      const mediaType = file.type || 'image/jpeg';

      if (scanMode === 'receipt') {
        const data = await scanReceipt({ image_base64: base64, media_type: mediaType });
        setRows((data.items || []).map(receiptItemToRow));
      } else {
        const data = await scanPhoto(base64, mediaType, scannerLocation);
        const location = data.location || scannerLocation;
        setRows((data.detected_items || []).map(item => photoItemToRow(item, location)));
      }
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setScanLoading(false);
    }
  };

  const updateRow = (idx, patch) => {
    setRows(current => current.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const removeRow = (idx) => {
    setRows(current => current.filter((_, i) => i !== idx));
  };

  const setAllChecked = (checked) => {
    setRows(current => current.map(row => ({ ...row, checked })));
  };

  const handleConfirm = async () => {
    const selected = (rows || []).filter(row => row.checked && row.name.trim());
    if (!selected.length) return;
    setScanLoading(true);
    try {
      const isReceipt = scanMode === 'receipt';
      // One transaction for the whole review table: either everything lands or nothing does.
      // Receipt adds carry today's purchase date and tick matching shopping-list lines.
      const result = await quickAddBatch(
        selected.map(row => ({
          name: row.name.trim(),
          tier: row.tier || 'staple',
          location: row.location || null,
          quantity: Number(row.quantity) || 1,
          unit_ucum: row.unit || '{count}',
          expiry_date: row.expiry_date || null
        })),
        {
          source: isReceipt ? 'receipt_scan' : 'vision_scan',
          purchase_date: isReceipt ? todayPlusDays(0) : null,
          tick_shopping: isReceipt
        }
      );
      const addedCount = result.added_count || 0;
      const ticked = result.ticked_count || 0;
      showToast('success', `${addedCount} item${addedCount === 1 ? '' : 's'} added to pantry${ticked ? `, ${ticked} ticked off the shopping list` : ''}`);
      setRows(null);
      onClose();
      await onAdded();
    } catch (err) {
      showToast('error', scanMode === 'receipt' ? 'Failed to add receipt items' : 'Failed to add scanned items');
    } finally {
      setScanLoading(false);
    }
  };

  const switchMode = (mode) => {
    setScanMode(mode);
    setRows(null);
  };

  const checkedCount = (rows || []).filter(row => row.checked).length;
  const busyLabel = scanMode === 'receipt' ? 'Reading receipt...' : 'Analyzing photo...';

  return (
    // Bottom sheet on phones, centred dialog from `sm` up.
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pantry scanner"
        onClick={e => e.stopPropagation()}
        className="workspace-panel flex w-full max-h-[94dvh] flex-col !rounded-b-none !rounded-t-[28px] sm:max-w-lg sm:!rounded-[32px]"
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-5 sm:px-6 sm:pt-6">
          <div className="min-w-0">
            <p className="section-kicker">Pantry Scanner</p>
            <h3 className="mt-2 text-xl font-black text-slate-900 sm:text-2xl">
              {scanMode === 'receipt' ? 'Scan a grocery receipt' : 'Photo your fridge or pantry'}
            </h3>
            <p className="mt-1 text-sm text-slate-500">
              {scanMode === 'receipt'
                ? 'The vision model reads the receipt so you can review and add items.'
                : 'The vision model identifies items so you can review and add them.'}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close scanner"
            className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-400 hover:text-slate-700"
          >
            <Icons.Close size={20} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-4 sm:px-6 sm:pb-6">
          <div className="grid grid-cols-2 rounded-[20px] bg-slate-100 p-1">
            <button
              onClick={() => switchMode('pantry')}
              className={`rounded-[16px] px-3 py-2.5 text-xs font-black uppercase tracking-[0.12em] ${scanMode === 'pantry' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              <Icons.Camera size={14} className="mr-1.5 inline" /> Photo
            </button>
            <button
              onClick={() => switchMode('receipt')}
              className={`rounded-[16px] px-3 py-2.5 text-xs font-black uppercase tracking-[0.12em] ${scanMode === 'receipt' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}
            >
              <Icons.Receipt size={14} className="mr-1.5 inline" /> Receipt
            </button>
          </div>

          {scanMode === 'pantry' && !rows && (
            <div className="grid grid-cols-3 gap-2">
              {['fridge', 'pantry', 'freezer'].map(loc => (
                <button
                  key={loc}
                  onClick={() => setScannerLocation(loc)}
                  className={`rounded-full px-3 py-2.5 text-xs font-black uppercase tracking-wider transition-all ${
                    scannerLocation === loc ? 'bg-teal-600 text-white' : 'border border-slate-200 bg-white text-slate-500'
                  }`}
                >
                  {loc}
                </button>
              ))}
            </div>
          )}

          {/* Two inputs: one forces the camera on phones, the other opens the photo library. */}
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoUpload}
            className="hidden"
          />
          <input
            ref={libraryInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoUpload}
            className="hidden"
          />

          {!rows && (
            <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
              <button
                onClick={() => cameraInputRef.current?.click()}
                disabled={scanLoading}
                className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-6 py-8 text-center transition-colors hover:border-teal-400 hover:bg-teal-50 disabled:opacity-50"
              >
                <Icons.Camera size={32} className="mx-auto text-slate-400" />
                <p className="mt-3 text-sm font-black text-slate-700">
                  {scanLoading ? busyLabel : 'Take a photo'}
                </p>
                <p className="mt-1 text-xs text-slate-400">Opens the camera on phones</p>
              </button>
              <button
                onClick={() => libraryInputRef.current?.click()}
                disabled={scanLoading}
                className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-600 transition-colors hover:border-teal-300 hover:text-teal-700 disabled:opacity-50 sm:self-center"
              >
                Choose from library
              </button>
            </div>
          )}

          {rows && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-black text-slate-900">
                  {rows.length === 0
                    ? 'Nothing recognised in that photo'
                    : `Found ${rows.length} item${rows.length === 1 ? '' : 's'} — review before adding`}
                </p>
                {rows.length > 0 && (
                  <div className="flex gap-1 text-[10px] font-black uppercase tracking-[0.14em]">
                    <button onClick={() => setAllChecked(true)} className="rounded-full px-2.5 py-1 text-teal-700 hover:bg-teal-50">All</button>
                    <button onClick={() => setAllChecked(false)} className="rounded-full px-2.5 py-1 text-slate-500 hover:bg-slate-100">None</button>
                  </div>
                )}
              </div>

              {rows.length > 0 && (
                <div className="max-h-[48dvh] space-y-2 overflow-y-auto pr-0.5">
                  {rows.map((row, idx) => (
                    <div key={idx} className={`rounded-2xl border border-slate-200 bg-white p-3 ${row.checked ? '' : 'opacity-60'}`}>
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={e => updateRow(idx, { checked: e.target.checked })}
                          className="h-5 w-5 shrink-0 accent-teal-600"
                          aria-label={`Include ${row.name || 'item'}`}
                        />
                        <input
                          type="text"
                          value={row.name}
                          onChange={e => updateRow(idx, { name: e.target.value })}
                          className="field-shell min-w-0 flex-1 px-3 py-2"
                          placeholder="Item name"
                        />
                        <span
                          className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black uppercase ${confidenceTone(row.confidence || 0)}`}
                          title="Model confidence"
                        >
                          {Math.round((row.confidence || 0) * 100)}%
                        </span>
                        <button
                          onClick={() => removeRow(idx)}
                          aria-label={`Remove ${row.name || 'item'}`}
                          className="-mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-300 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Icons.Trash size={14} />
                        </button>
                      </div>
                      <div className="mt-2 grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)] gap-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={e => updateRow(idx, { quantity: e.target.value })}
                          className="field-shell px-2 py-2"
                          aria-label="Quantity"
                        />
                        <input
                          type="text"
                          value={row.unit}
                          onChange={e => updateRow(idx, { unit: e.target.value })}
                          className="field-shell min-w-0 px-2 py-2"
                          aria-label="Unit"
                        />
                        <select
                          value={row.location}
                          onChange={e => updateRow(idx, { location: e.target.value })}
                          className="field-shell min-w-0 px-2 py-2 capitalize"
                          aria-label="Location"
                        >
                          {LOCATIONS.map(loc => (
                            <option key={loc} value={loc}>{loc}</option>
                          ))}
                        </select>
                      </div>
                      <div className="mt-2 grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                        <label className="block min-w-0">
                          <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">Tier</span>
                          <select
                            value={row.tier}
                            onChange={e => updateRow(idx, { tier: e.target.value })}
                            className="field-shell w-full min-w-0 px-2 py-2 capitalize"
                          >
                            {TIERS.map(tier => (
                              <option key={tier} value={tier}>{tier}</option>
                            ))}
                          </select>
                        </label>
                        <label className="block min-w-0">
                          <span className="mb-1 block text-[10px] font-black uppercase tracking-[0.14em] text-slate-400">Expiry (optional)</span>
                          <input
                            type="date"
                            value={row.expiry_date}
                            onChange={e => updateRow(idx, { expiry_date: e.target.value })}
                            className="field-shell w-full min-w-0 px-2 py-2"
                          />
                        </label>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2">
                <button
                  onClick={() => setRows(null)}
                  disabled={scanLoading}
                  className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-black text-slate-600 transition-colors hover:border-teal-300 hover:text-teal-700 disabled:opacity-50"
                >
                  Rescan
                </button>
                <button
                  onClick={handleConfirm}
                  disabled={scanLoading || checkedCount === 0}
                  className="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
                >
                  {scanLoading ? 'Adding items...' : `Add ${checkedCount} item${checkedCount === 1 ? '' : 's'} to pantry`}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PhotoScanner;
