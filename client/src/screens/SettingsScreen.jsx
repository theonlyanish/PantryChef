import React, { useState, useEffect, useRef } from 'react';
import { Surface } from '../components/ui';
import { fetchBackups, downloadBackup, restoreBackup } from '../lib/api';

const TOKEN_KEY = 'pantry_api_token';

// ============================
// SCREEN: Settings
// ============================
const SettingsScreen = ({ showToast, onRestored }) => {
  const [token, setToken] = useState(() => {
    try {
      return localStorage.getItem(TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });
  const [saved, setSaved] = useState(() => {
    try {
      return Boolean(localStorage.getItem(TOKEN_KEY));
    } catch {
      return false;
    }
  });

  const handleSave = (e) => {
    e.preventDefault();
    try {
      const trimmed = token.trim();
      if (trimmed) {
        localStorage.setItem(TOKEN_KEY, trimmed);
        setSaved(true);
        showToast('success', 'API token saved');
      } else {
        localStorage.removeItem(TOKEN_KEY);
        setSaved(false);
        showToast('success', 'API token cleared');
      }
    } catch {
      showToast('error', 'Failed to save token');
    }
  };

  const handleClear = () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
      setToken('');
      setSaved(false);
      showToast('success', 'API token cleared');
    } catch {
      showToast('error', 'Failed to clear token');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <p className="section-kicker">Settings</p>
        <h2 className="mt-3 text-4xl font-black text-slate-900">Workspace settings</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Local configuration for this browser. Nothing here leaves your machine except the requests you make.
        </p>
      </div>

      <Surface className="max-w-2xl p-6 md:p-7">
        <p className="section-kicker">API access</p>
        <h3 className="mt-3 text-2xl font-black text-slate-900">API token</h3>
        <p className="mt-2 text-sm text-slate-500">
          If the server is protected with an API token, save it here. It is stored in this browser's
          localStorage and sent as an Authorization: Bearer header on every request.
        </p>

        <form onSubmit={handleSave} className="mt-5 flex flex-col gap-3 sm:flex-row">
          <input
            type="password"
            value={token}
            onChange={e => setToken(e.target.value)}
            placeholder="Paste API token"
            autoComplete="off"
            className="field-shell w-full"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-black"
            >
              Save
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-black text-slate-500 transition-colors hover:border-rose-200 hover:text-rose-600"
            >
              Clear
            </button>
          </div>
        </form>

        <p className="mt-4 text-xs font-bold uppercase tracking-[0.16em] text-slate-400">
          {saved ? 'Token saved — requests are authenticated.' : 'No token saved — requests are sent without authentication.'}
        </p>
      </Surface>

      <BackupPanel showToast={showToast} onRestored={onRestored} />
    </div>
  );
};

// ============================
// Backup & restore
// ============================
const formatBytes = (n) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const BackupPanel = ({ showToast, onRestored }) => {
  const [busy, setBusy] = useState('');
  const [snapshots, setSnapshots] = useState(null);
  const [pendingFile, setPendingFile] = useState(null);
  const fileInputRef = useRef(null);

  const loadSnapshots = async () => {
    try {
      const data = await fetchBackups();
      setSnapshots(data.snapshots || []);
    } catch {
      setSnapshots([]);
    }
  };

  useEffect(() => { loadSnapshots(); }, []);

  const handleDownload = async () => {
    setBusy('download');
    try {
      const { filename, bytes } = await downloadBackup();
      showToast('success', `Saved ${filename} (${formatBytes(bytes)})`);
      loadSnapshots();
    } catch (e) {
      showToast('error', e.message || 'Backup failed');
    } finally {
      setBusy('');
    }
  };

  const handleRestore = async () => {
    if (!pendingFile) return;
    setBusy('restore');
    try {
      const result = await restoreBackup(pendingFile);
      const s = result.stats || {};
      showToast('success', `Restored: ${s.recipes ?? 0} recipes, ${s.food_items ?? 0} pantry items`);
      setPendingFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      loadSnapshots();
      if (onRestored) await onRestored();
    } catch (e) {
      showToast('error', e.message || 'Restore failed');
    } finally {
      setBusy('');
    }
  };

  return (
    <Surface className="max-w-2xl p-6 md:p-7">
      <p className="section-kicker">Your data</p>
      <h3 className="mt-3 text-2xl font-black text-slate-900">Backup and restore</h3>
      <p className="mt-2 text-sm text-slate-500">
        Everything lives in one local SQLite file. Download a copy to keep it safe, or restore a copy
        you saved earlier. A safety snapshot of the current data is taken before any restore.
      </p>

      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={handleDownload}
          disabled={busy !== ''}
          className="rounded-2xl bg-teal-600 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
        >
          {busy === 'download' ? 'Preparing...' : 'Download backup'}
        </button>
        <label className="cursor-pointer rounded-2xl border border-slate-200 bg-white px-5 py-3 text-center text-sm font-black text-slate-600 transition-colors hover:bg-slate-50">
          {pendingFile ? `Selected: ${pendingFile.name}` : 'Choose a backup to restore'}
          <input
            ref={fileInputRef}
            type="file"
            accept=".sqlite,.db,.sqlite3,application/vnd.sqlite3,application/octet-stream"
            className="hidden"
            onChange={(e) => setPendingFile(e.target.files?.[0] || null)}
          />
        </label>
      </div>

      {pendingFile && (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-4">
          <p className="text-sm font-bold text-amber-800">
            This replaces your current pantry, recipes and history with the contents of {pendingFile.name}
            {' '}({formatBytes(pendingFile.size)}). The current data is snapshotted first so you can get it back.
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={handleRestore}
              disabled={busy !== ''}
              className="rounded-2xl bg-amber-600 px-4 py-2.5 text-sm font-black text-white transition-colors hover:bg-amber-700 disabled:bg-slate-300"
            >
              {busy === 'restore' ? 'Restoring...' : 'Yes, restore this file'}
            </button>
            <button
              type="button"
              onClick={() => { setPendingFile(null); if (fileInputRef.current) fileInputRef.current.value = ''; }}
              disabled={busy !== ''}
              className="rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-black text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {snapshots && snapshots.length > 0 && (
        <div className="mt-5">
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Snapshots kept on this machine</p>
          <div className="mt-2 space-y-1.5">
            {snapshots.slice(0, 5).map((s) => (
              <div key={s.name} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                <span className="font-bold text-slate-700">{s.name}</span>
                <span className="text-slate-400">{formatBytes(s.bytes)} / {new Date(s.modified_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-400">The 10 most recent snapshots are kept in the data folder next to the database.</p>
        </div>
      )}
    </Surface>
  );
};

export default SettingsScreen;
