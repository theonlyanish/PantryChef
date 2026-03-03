import { useState } from 'react';

const initialDraftForm = {
  mode: 'use_what_i_have',
  hero_ingredient: '',
  servings: 2,
  excludes: ''
};

export default function Generate() {
  const [tab, setTab] = useState('cookable');
  const [draftForm, setDraftForm] = useState(initialDraftForm);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [cookable, setCookable] = useState([]);
  const [drafts, setDrafts] = useState([]);

  async function loadCookable() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/generate/cookable-now?limit=12');
      if (!res.ok) throw new Error('Failed to load cookable now');
      const body = await res.json();
      setCookable(body.recipes || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function runDraft() {
    setLoading(true);
    setError('');
    try {
      const payload = {
        mode: draftForm.mode,
        hero_ingredient: draftForm.hero_ingredient || null,
        servings: Number(draftForm.servings) || 2,
        excludes: draftForm.excludes
          ? draftForm.excludes.split(',').map((v) => v.trim()).filter(Boolean)
          : []
      };

      const res = await fetch('/api/generate/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Draft generation failed');
      setDrafts(body.recipes || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function saveDraft(recipe) {
    setError('');
    try {
      const res = await fetch('/api/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...recipe,
          ai_generated: true
        })
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Failed to save recipe');
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="page-generate">
      <h1>Generate Recipes</h1>
      <p>Use deterministic cookability or AI drafts.</p>

      <section className="card">
        <div className="tab-row">
          <button
            className={tab === 'cookable' ? 'tab active' : 'tab'}
            onClick={() => setTab('cookable')}
            type="button"
          >
            Cookable Now
          </button>
          <button
            className={tab === 'draft' ? 'tab active' : 'tab'}
            onClick={() => setTab('draft')}
            type="button"
          >
            Draft New Recipe
          </button>
        </div>
      </section>

      {error ? <p className="error">{error}</p> : null}

      {tab === 'cookable' ? (
        <section className="card">
          <div className="inline-actions">
            <h2>Cookable Shortlist</h2>
            <button type="button" disabled={loading} onClick={loadCookable}>
              {loading ? 'Loading...' : 'Refresh'}
            </button>
          </div>
          {cookable.length === 0 ? (
            <p className="empty">No results yet. Run refresh.</p>
          ) : (
            <div className="recipe-grid">
              {cookable.map((row) => (
                <div key={row.recipe_id} className="recipe-card">
                  <h3>{row.recipe_title}</h3>
                  <p>Final score: {row.final_score}</p>
                  <p>Coverage: {row.coverage_percent}%</p>
                  <p>Missing: {row.missing_ingredients.length}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="card">
          <h2>AI Draft Controls</h2>
          <div className="form-grid">
            <label>
              Mode
              <select
                value={draftForm.mode}
                onChange={(e) => setDraftForm((prev) => ({ ...prev, mode: e.target.value }))}
              >
                <option value="use_what_i_have">Use What I Have</option>
                <option value="feature_ingredient">Feature an Ingredient</option>
                <option value="quick_easy">Quick &amp; Easy</option>
                <option value="use_it_up">Use It Up</option>
                <option value="surprise_me">Surprise Me</option>
              </select>
            </label>
            <label>
              Hero ingredient
              <input
                value={draftForm.hero_ingredient}
                onChange={(e) => setDraftForm((prev) => ({ ...prev, hero_ingredient: e.target.value }))}
              />
            </label>
            <label>
              Servings
              <input
                type="number"
                min="1"
                max="6"
                value={draftForm.servings}
                onChange={(e) => setDraftForm((prev) => ({ ...prev, servings: e.target.value }))}
              />
            </label>
            <label>
              Excludes (comma separated)
              <input
                value={draftForm.excludes}
                onChange={(e) => setDraftForm((prev) => ({ ...prev, excludes: e.target.value }))}
              />
            </label>
          </div>
          <button type="button" disabled={loading} onClick={runDraft}>
            {loading ? 'Generating...' : 'Generate Drafts'}
          </button>

          {drafts.length ? (
            <div className="recipe-grid">
              {drafts.map((recipe, idx) => (
                <div className="recipe-card" key={`${recipe.title}-${idx}`}>
                  <h3>{recipe.title}</h3>
                  <p>{recipe.notes || 'AI draft'}</p>
                  <p>{recipe.total_time_seconds ? `${Math.round(recipe.total_time_seconds / 60)} min` : 'time n/a'}</p>
                  <button type="button" onClick={() => saveDraft(recipe)}>Save to Library</button>
                </div>
              ))}
            </div>
          ) : null}
        </section>
      )}
    </div>
  );
}
