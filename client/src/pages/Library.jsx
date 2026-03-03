import { useEffect, useState } from 'react';

export default function Library() {
  const [recipes, setRecipes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const [urlInput, setUrlInput] = useState('');
  const [pasteInput, setPasteInput] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewSource, setPreviewSource] = useState('');
  const [warnings, setWarnings] = useState([]);
  const [importing, setImporting] = useState(false);

  async function loadRecipes(query = '') {
    setLoading(true);
    setError('');
    try {
      const endpoint = query
        ? `/api/recipes/search?q=${encodeURIComponent(query)}`
        : '/api/recipes/search';
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error('Failed to load recipes');
      const data = await res.json();
      setRecipes(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRecipes();
  }, []);

  async function runSearch(e) {
    e.preventDefault();
    await loadRecipes(search);
  }

  async function previewFromUrl() {
    setImporting(true);
    setError('');
    setWarnings([]);
    try {
      const res = await fetch('/api/recipes/import/url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: urlInput, save: false })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'URL import failed');
      setPreview(body.preview);
      setWarnings(body.warnings || []);
      setPreviewSource('url');
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  async function previewFromPaste() {
    setImporting(true);
    setError('');
    setWarnings([]);
    try {
      const res = await fetch('/api/recipes/import/paste', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: pasteInput, save: false })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Paste import failed');
      setPreview(body.preview);
      setWarnings(body.warnings || []);
      setPreviewSource('paste');
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  async function savePreview() {
    if (!preview) return;
    setImporting(true);
    setError('');
    try {
      if (previewSource === 'url') {
        const res = await fetch('/api/recipes/import/url', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: urlInput, save: true })
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Failed to save URL import');
      } else {
        const res = await fetch('/api/recipes/import/paste', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: pasteInput, save: true })
        });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Failed to save paste import');
      }

      setPreview(null);
      setWarnings([]);
      await loadRecipes(search);
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  }

  if (loading) return <p>Loading library...</p>;

  return (
    <div className="page-library">
      <h1>Recipe Library</h1>
      <p>Search, import, and review cookability against your pantry.</p>

      <section className="card">
        <h2>Search</h2>
        <form className="search-form" onSubmit={runSearch}>
          <input
            placeholder="Search title, ingredients, notes..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button type="submit">Search</button>
        </form>
      </section>

      <section className="card import-grid">
        <div>
          <h2>Import from URL</h2>
          <div className="inline-actions">
            <input
              placeholder="https://example.com/recipe"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
            <button type="button" disabled={importing || !urlInput} onClick={previewFromUrl}>
              Preview
            </button>
          </div>
        </div>
        <div>
          <h2>Paste Recipe</h2>
          <textarea
            rows={5}
            placeholder="Paste recipe text..."
            value={pasteInput}
            onChange={(e) => setPasteInput(e.target.value)}
          />
          <button type="button" disabled={importing || !pasteInput} onClick={previewFromPaste}>
            Preview
          </button>
        </div>
      </section>

      {error ? <p className="error">{error}</p> : null}

      {preview ? (
        <section className="card">
          <h2>Import Preview</h2>
          <p><strong>{preview.title}</strong></p>
          <p>{preview.ingredients?.length || 0} ingredients, {preview.steps?.length || 0} steps</p>
          {warnings.length ? (
            <ul className="warning-list">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          ) : null}
          <button type="button" disabled={importing} onClick={savePreview}>Save to Library</button>
        </section>
      ) : null}

      {recipes.length === 0 ? (
        <p className="empty">No recipes yet. Import one from URL or paste text.</p>
      ) : (
        <div className="recipe-grid">
          {recipes.map((recipe) => (
            <div key={recipe.id} className="recipe-card">
              <h3>{recipe.title}</h3>
              <p>{recipe.description || 'No description'}</p>
              <div className="badge-row">
                <span>{recipe.estimated_minutes ? `${recipe.estimated_minutes} min` : 'time n/a'}</span>
                <span>{recipe.difficulty || 'medium'}</span>
              </div>
              <div className="cookability">
                <div className="cookability-track">
                  <div
                    className="cookability-fill"
                    style={{ width: `${recipe.coverage_percent ?? 0}%` }}
                  />
                </div>
                <small>{recipe.coverage_percent ?? 0}% in pantry</small>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
