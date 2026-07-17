import React, { useState } from 'react';
import { Surface } from '../components/ui';

const TOKEN_KEY = 'pantry_api_token';

// ============================
// SCREEN: Settings
// ============================
const SettingsScreen = ({ showToast }) => {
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
    </div>
  );
};

export default SettingsScreen;
