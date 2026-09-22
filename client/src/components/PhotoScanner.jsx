import React, { useState, useRef } from 'react';
import { Icons } from './icons';
import { scanPhoto, scanReceipt, quickAdd } from '../lib/api';

const todayPlusDays = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + (Number(days) || 0));
  return d.toISOString().slice(0, 10);
};

const LOCATIONS = ['pantry', 'fridge', 'freezer'];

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

const PhotoScanner = ({ onClose, onAdded, showToast }) => {
  const [scanMode, setScanMode] = useState('pantry'); // 'pantry' | 'receipt'
  const [scannerLocation, setScannerLocation] = useState('fridge');
  const [scanResults, setScanResults] = useState(null);
  const [scanLoading, setScanLoading] = useState(false);
  const [receiptRows, setReceiptRows] = useState(null);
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
    setScanResults(null);
    setReceiptRows(null);

    try {
      const base64 = await readFileAsBase64(file);
      const mediaType = file.type || 'image/jpeg';

      if (scanMode === 'receipt') {
        const data = await scanReceipt({ image_base64: base64, media_type: mediaType });
        const rows = (data.items || []).map(item => ({
          name: item.name || '',
          quantity: item.quantity ?? 1,
          unit: item.unit || '{count}',
          expiry_date: todayPlusDays(item.estimated_shelf_life_days),
          category_guess: item.category_guess || '',
          location: categoryGuessToLocation(item.category_guess),
          confidence: item.confidence ?? 0,
          checked: (item.confidence ?? 0) >= 0.5
        }));
        setReceiptRows(rows);
      } else {
        const results = await scanPhoto(base64, mediaType, scannerLocation);
        setScanResults(results);
      }
    } catch (err) {
      showToast('error', err.message);
    } finally {
      setScanLoading(false);
    }
  };

  const handleAddScannedItems = async () => {
    if (!scanResults?.detected_items?.length) return;
    setScanLoading(true);
    try {
      let addedCount = 0;
      for (const item of scanResults.detected_items) {
        if (item.confidence >= 0.5) {
          await quickAdd(item.name, item.tier || 'staple', scanResults.location || scannerLocation, null);
          addedCount++;
        }
      }
      showToast('success', `${addedCount} items added to pantry`);
      setScanResults(null);
      onClose();
      await onAdded();
    } catch (err) {
      showToast('error', 'Failed to add scanned items');
    } finally {
      setScanLoading(false);
    }
  };

  const updateReceiptRow = (idx, patch) => {
    setReceiptRows(rows => rows.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const handleConfirmReceipt = async () => {
    const rows = (receiptRows || []).filter(row => row.checked && row.name.trim());
    if (!rows.length) return;
    setScanLoading(true);
    try {
      let addedCount = 0;
      for (const row of rows) {
        await quickAdd(row.name.trim(), 'staple', row.location || null, row.expiry_date || null, {
          quantity: Number(row.quantity) || 1,
          unit_ucum: row.unit || '{count}'
        });
        addedCount++;
      }
      showToast('success', `${addedCount} items added to pantry`);
      setReceiptRows(null);
      onClose();
      await onAdded();
    } catch (err) {
      showToast('error', 'Failed to add receipt items');
    } finally {
      setScanLoading(false);
    }
  };

  const switchMode = (mode) => {
    setScanMode(mode);
    setScanResults(null);
    setReceiptRows(null);
  };

  const checkedCount = (receiptRows || []).filter(row => row.checked).length;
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
                : 'The vision model identifies items and adds them to inventory.'}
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

          {scanMode === 'pantry' && (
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

          {scanMode === 'pantry' && scanResults && (
            <div className="space-y-3">
              <p className="text-sm font-black text-slate-900">
                Found {scanResults.detected_items?.length || 0} items
              </p>
              <div className="max-h-56 space-y-2 overflow-auto">
                {(scanResults.detected_items || []).map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3">
                    <div className="min-w-0">
                      <span className="text-sm font-bold text-slate-700">{item.name}</span>
                      <span className="ml-2 text-xs text-slate-400">×{item.quantity || 1}</span>
                    </div>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black uppercase ${confidenceTone(item.confidence || 0)}`}>
                      {Math.round((item.confidence || 0) * 100)}%
                    </span>
                  </div>
                ))}
              </div>
              <button
                onClick={handleAddScannedItems}
                disabled={scanLoading}
                className="w-full rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
              >
                {scanLoading ? 'Adding items...' : 'Add all to pantry'}
              </button>
            </div>
          )}

          {scanMode === 'receipt' && receiptRows && (
            <div className="space-y-3">
              <p className="text-sm font-black text-slate-900">
                Found {receiptRows.length} items — review before adding
              </p>

              {/* Phone layout: one editable card per line item. */}
              {receiptRows.length > 0 && (
                <div className="space-y-2 sm:hidden">
                  {receiptRows.map((row, idx) => (
                    <div key={idx} className={`rounded-2xl border border-slate-200 bg-white p-3 ${row.checked ? '' : 'opacity-60'}`}>
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={e => updateReceiptRow(idx, { checked: e.target.checked })}
                          className="h-5 w-5 shrink-0 accent-teal-600"
                          aria-label={`Include ${row.name || 'item'}`}
                        />
                        <input
                          type="text"
                          value={row.name}
                          onChange={e => updateReceiptRow(idx, { name: e.target.value })}
                          className="field-shell min-w-0 flex-1 px-3 py-2"
                          placeholder="Item name"
                        />
                        <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black uppercase ${confidenceTone(row.confidence || 0)}`}>
                          {Math.round((row.confidence || 0) * 100)}%
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-[4.5rem_minmax(0,1fr)_minmax(0,1fr)] gap-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          inputMode="decimal"
                          value={row.quantity}
                          onChange={e => updateReceiptRow(idx, { quantity: e.target.value })}
                          className="field-shell px-2 py-2"
                          aria-label="Quantity"
                        />
                        <input
                          type="text"
                          value={row.unit}
                          onChange={e => updateReceiptRow(idx, { unit: e.target.value })}
                          className="field-shell min-w-0 px-2 py-2"
                          aria-label="Unit"
                        />
                        <select
                          value={row.location}
                          onChange={e => updateReceiptRow(idx, { location: e.target.value })}
                          className="field-shell min-w-0 px-2 py-2 capitalize"
                          aria-label="Location"
                        >
                          {LOCATIONS.map(loc => (
                            <option key={loc} value={loc}>{loc}</option>
                          ))}
                        </select>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">Expiry</span>
                        <input
                          type="date"
                          value={row.expiry_date}
                          onChange={e => updateReceiptRow(idx, { expiry_date: e.target.value })}
                          className="field-shell min-w-0 flex-1 px-2 py-2"
                          aria-label="Expiry date"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Larger screens: the original review table. */}
              {receiptRows.length > 0 && (
                <div className="hidden max-h-64 overflow-auto rounded-2xl border border-slate-200 sm:block">
                  <table className="min-w-full text-left text-sm">
                    <thead>
                      <tr className="sticky top-0 bg-slate-50 text-[10px] font-black uppercase tracking-[0.16em] text-slate-400">
                        <th className="px-3 py-2.5"></th>
                        <th className="px-3 py-2.5">Item</th>
                        <th className="px-3 py-2.5">Qty</th>
                        <th className="px-3 py-2.5">Unit</th>
                        <th className="px-3 py-2.5">Location</th>
                        <th className="px-3 py-2.5">Expiry</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {receiptRows.map((row, idx) => (
                        <tr key={idx} className={row.checked ? '' : 'opacity-50'}>
                          <td className="px-3 py-2">
                            <input
                              type="checkbox"
                              checked={row.checked}
                              onChange={e => updateReceiptRow(idx, { checked: e.target.checked })}
                              className="h-4 w-4 accent-teal-600"
                              title={`Confidence ${Math.round((row.confidence || 0) * 100)}%`}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={row.name}
                              onChange={e => updateReceiptRow(idx, { name: e.target.value })}
                              className="field-shell w-full min-w-[120px] px-2 py-1.5 text-sm"
                            />
                            {row.confidence < 0.5 && (
                              <span className="mt-1 block text-[10px] font-black uppercase text-rose-600">Low confidence</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.quantity}
                              onChange={e => updateReceiptRow(idx, { quantity: e.target.value })}
                              className="field-shell w-16 px-2 py-1.5 text-sm"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="text"
                              value={row.unit}
                              onChange={e => updateReceiptRow(idx, { unit: e.target.value })}
                              className="field-shell w-20 px-2 py-1.5 text-sm"
                            />
                          </td>
                          <td className="px-3 py-2">
                            <select
                              value={row.location}
                              onChange={e => updateReceiptRow(idx, { location: e.target.value })}
                              className="field-shell px-2 py-1.5 text-sm capitalize"
                            >
                              {LOCATIONS.map(loc => (
                                <option key={loc} value={loc}>{loc}</option>
                              ))}
                            </select>
                          </td>
                          <td className="px-3 py-2">
                            <input
                              type="date"
                              value={row.expiry_date}
                              onChange={e => updateReceiptRow(idx, { expiry_date: e.target.value })}
                              className="field-shell px-2 py-1.5 text-sm"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <button
                onClick={handleConfirmReceipt}
                disabled={scanLoading || checkedCount === 0}
                className="w-full rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
              >
                {scanLoading ? 'Adding items...' : `Add ${checkedCount} checked item${checkedCount === 1 ? '' : 's'} to pantry`}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PhotoScanner;
