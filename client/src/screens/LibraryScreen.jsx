import React from 'react';
import { Icons } from '../components/icons';
import { Surface, formatMissingIngredients } from '../components/ui';

// ============================
// SCREEN: Library
// ============================
const LibraryScreen = ({
  librarySearch,
  onLibrarySearch,
  libraryFilter,
  setLibraryFilter,
  filteredRecipes,
  importMode,
  setImportMode,
  importUrl,
  setImportUrl,
  importText,
  setImportText,
  importPreview,
  setImportPreview,
  importError,
  setImportError,
  importLoading,
  onImportUrl,
  onImportPaste,
  onSaveImport,
  libraryPreview,
  libraryPreviewId,
  libraryPreviewLoading,
  onPreview,
  onRecipeSelect,
  onToggleFavorite,
  onDeleteRecipe
}) => (
  <div className="space-y-6 animate-in fade-in duration-300">
    <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
      <div>
        <p className="section-kicker">Recipe Library</p>
        <h2 className="mt-3 text-4xl font-black text-slate-900">Searchable, previewable, usable</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          The library works best as a decision surface, not a wall of anonymous cards.
        </p>
      </div>
      <button
        onClick={() => { setImportMode(importMode ? null : 'url'); setImportPreview(null); setImportError(''); }}
        className={`rounded-2xl border px-5 py-3 text-sm font-black transition-all ${
          importMode ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600'
        }`}
      >
        <Icons.Import size={16} className="mr-2 inline" />
        {importMode ? 'Hide import' : 'Import recipe'}
      </button>
    </div>

    {importMode && (
      <Surface className="p-5 md:p-6">
        <div className="grid gap-6 xl:grid-cols-2">
          <div>
            <p className="section-kicker">Import</p>
            <h3 className="mt-3 text-3xl font-black text-slate-900">Bring in a recipe</h3>
            <div className="mt-5 inline-flex rounded-[20px] bg-slate-100 p-1">
              <button
                onClick={() => { setImportMode('url'); setImportPreview(null); setImportError(''); }}
                className={`rounded-[16px] px-4 py-2 text-xs font-black uppercase tracking-[0.18em] ${importMode === 'url' ? 'bg-white text-slate-900' : 'text-slate-500'}`}
              >
                From URL
              </button>
              <button
                onClick={() => { setImportMode('paste'); setImportPreview(null); setImportError(''); }}
                className={`rounded-[16px] px-4 py-2 text-xs font-black uppercase tracking-[0.18em] ${importMode === 'paste' ? 'bg-white text-slate-900' : 'text-slate-500'}`}
              >
                Paste text
              </button>
            </div>

            {importMode === 'url' ? (
              <div className="mt-5 space-y-3">
                <input
                  type="url"
                  value={importUrl}
                  onChange={e => setImportUrl(e.target.value)}
                  placeholder="https://example.com/recipe"
                  className="field-shell w-full"
                />
                <button
                  onClick={onImportUrl}
                  disabled={importLoading || !importUrl.trim()}
                  className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-black disabled:bg-slate-300"
                >
                  {importLoading ? 'Fetching preview' : 'Preview import'}
                </button>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                <textarea
                  value={importText}
                  onChange={e => setImportText(e.target.value)}
                  placeholder="Paste the recipe text here"
                  className="field-shell min-h-[180px] w-full resize-none"
                />
                <button
                  onClick={onImportPaste}
                  disabled={importLoading || !importText.trim()}
                  className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-black disabled:bg-slate-300"
                >
                  {importLoading ? 'Parsing preview' : 'Preview import'}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-[28px] border border-slate-200/70 bg-slate-50/70 p-5">
            <p className="section-kicker">Preview</p>
            {importError && <p className="mt-4 text-sm font-bold text-rose-700">{importError}</p>}

            {!importPreview ? (
              <div className="mt-8 text-sm text-slate-500">Preview content appears here after you fetch or paste a recipe.</div>
            ) : (
              <div className="mt-5 space-y-4">
                <div>
                  <h4 className="text-2xl font-black text-slate-900">{importPreview.title}</h4>
                  <p className="mt-2 text-sm text-slate-500">{importPreview.notes || importPreview.description || 'No notes provided.'}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                    {importPreview.ingredients?.length || 0} ingredients
                  </span>
                  <span className="rounded-full bg-white px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                    {importPreview.steps?.length || 0} steps
                  </span>
                  {importPreview.total_time_seconds && (
                    <span className="rounded-full bg-white px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                      {Math.round(importPreview.total_time_seconds / 60)} min
                    </span>
                  )}
                </div>
                <button
                  onClick={onSaveImport}
                  disabled={importLoading}
                  className="rounded-2xl bg-teal-600 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700 disabled:bg-slate-300"
                >
                  {importLoading ? 'Saving recipe' : 'Save to library'}
                </button>
              </div>
            )}
          </div>
        </div>
      </Surface>
    )}

    <div className="grid gap-6 xl:grid-cols-[360px_minmax(0,1fr)]">
      <Surface className="self-start p-5 xl:sticky xl:top-6">
        <p className="section-kicker">Browse</p>
        <div className="relative mt-4">
          <Icons.Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={librarySearch}
            onChange={e => onLibrarySearch(e.target.value)}
            placeholder="Search recipes, notes, ingredients"
            className="field-shell w-full pl-11"
          />
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { key: 'all', label: 'All' },
            { key: 'favorites', label: 'Favorites' },
            { key: 'ai', label: 'AI' }
          ].map(filter => (
            <button
              key={filter.key}
              onClick={() => setLibraryFilter(filter.key)}
              className={`rounded-full px-4 py-2 text-xs font-black uppercase tracking-[0.18em] transition-all ${
                libraryFilter === filter.key
                  ? 'bg-teal-600 text-white shadow-lg shadow-teal-950/10'
                  : 'border border-slate-200 bg-white text-slate-500'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <div className="mt-5 max-h-[65vh] space-y-2 overflow-auto pr-1">
          {filteredRecipes.length === 0 ? (
            <div className="rounded-3xl bg-slate-50 px-4 py-8 text-center">
              <p className="text-lg font-black text-slate-900">
                {librarySearch ? 'No recipes match this search.' : 'The library is empty.'}
              </p>
              <p className="mt-2 text-sm text-slate-500">Import a recipe or save a draft from the engine.</p>
            </div>
          ) : (
            filteredRecipes.map(recipe => (
              <button
                key={recipe.id}
                onClick={() => onPreview(recipe)}
                className={`w-full rounded-3xl border px-4 py-4 text-left transition-all ${
                  libraryPreviewId === recipe.id
                    ? 'border-teal-200 bg-teal-50 shadow-lg shadow-teal-950/5'
                    : 'border-slate-200/70 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-black text-slate-900">{recipe.title}</p>
                    <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                      {recipe.estimated_minutes || '?'} min / {recipe.difficulty || 'medium'}
                    </p>
                  </div>
                  {recipe.is_favorite && <Icons.Heart size={16} className="text-amber-500" />}
                </div>
                {recipe.final_score != null && (
                  <div className="mt-3 flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.min(100, recipe.final_score)}%` }} />
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">{recipe.final_score}%</span>
                  </div>
                )}
              </button>
            ))
          )}
        </div>
      </Surface>

      {libraryPreviewLoading ? (
        <Surface className="px-6 py-16 text-center">
          <p className="text-lg font-black text-slate-900">Loading recipe preview</p>
          <p className="mt-2 text-sm text-slate-500">Pulling full recipe details from the local library.</p>
        </Surface>
      ) : !libraryPreview ? (
        <Surface className="px-6 py-16 text-center">
          <p className="text-lg font-black text-slate-900">Pick a recipe to preview.</p>
          <p className="mt-2 text-sm text-slate-500">The right side becomes a detail surface instead of another card wall.</p>
        </Surface>
      ) : (
        <Surface className="overflow-hidden">
          <div className="relative h-56 bg-gradient-to-br from-teal-700 via-teal-600 to-slate-900">
            {libraryPreview.image && (
              <img src={libraryPreview.image} alt={libraryPreview.title} className="h-full w-full object-cover" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/10 to-transparent" />
            <div className="absolute bottom-0 left-0 right-0 p-6">
              <div className="flex flex-wrap gap-2">
                {libraryPreview.ai_generated && (
                  <span className="rounded-full bg-amber-500 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">AI draft</span>
                )}
                {libraryPreview.is_favorite && (
                  <span className="rounded-full bg-white/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">Favorite</span>
                )}
                <span className="rounded-full bg-white/16 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-white">
                  {libraryPreview.difficulty || 'medium'}
                </span>
              </div>
              <h3 className="mt-4 text-4xl font-black text-white">{libraryPreview.title}</h3>
              <p className="mt-2 max-w-2xl text-sm text-white/74">
                {libraryPreview.notes || libraryPreview.description || 'Open the full recipe for step-by-step cooking.'}
              </p>
            </div>
          </div>

          <div className="grid gap-6 p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
            <div>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => onRecipeSelect(libraryPreview)}
                  className="rounded-2xl bg-slate-900 px-5 py-3 text-sm font-black text-white transition-colors hover:bg-black"
                >
                  Open full recipe
                </button>
                <button
                  onClick={() => onToggleFavorite(libraryPreview.id, libraryPreview.is_favorite)}
                  className={`rounded-2xl border px-5 py-3 text-sm font-black transition-all ${
                    libraryPreview.is_favorite ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-white text-slate-600'
                  }`}
                >
                  {libraryPreview.is_favorite ? 'Favorited' : 'Add favorite'}
                </button>
                <button
                  onClick={() => onDeleteRecipe(libraryPreview.id)}
                  className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-black text-rose-700 transition-colors hover:bg-rose-100"
                >
                  Delete recipe
                </button>
              </div>

              <div className="mt-6 grid gap-3 md:grid-cols-3">
                <div className="rounded-3xl border border-slate-200/70 bg-slate-50/70 px-4 py-4">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Time</p>
                  <p className="mt-2 text-2xl font-black text-slate-900">
                    {libraryPreview.estimated_minutes || (libraryPreview.total_time_seconds ? Math.round(libraryPreview.total_time_seconds / 60) : '?')}
                  </p>
                </div>
                <div className="rounded-3xl border border-slate-200/70 bg-slate-50/70 px-4 py-4">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Steps</p>
                  <p className="mt-2 text-2xl font-black text-slate-900">{libraryPreview.steps?.length || 0}</p>
                </div>
                <div className="rounded-3xl border border-slate-200/70 bg-slate-50/70 px-4 py-4">
                  <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Coverage</p>
                  <p className="mt-2 text-2xl font-black text-slate-900">{libraryPreview.final_score ?? libraryPreview.coverage_percent ?? '?'}%</p>
                </div>
              </div>

              <div className="mt-6 rounded-[28px] border border-slate-200/70 bg-slate-50/70 p-5">
                <p className="section-kicker">Step preview</p>
                <div className="mt-4 space-y-4">
                  {libraryPreview.steps?.length > 0 ? (
                    libraryPreview.steps.slice(0, 4).map((step, index) => (
                      <div key={index} className="flex gap-4">
                        <span className="pt-1 text-2xl font-black text-slate-200">{String(index + 1).padStart(2, '0')}</span>
                        <div>
                          <p className="text-sm font-medium leading-6 text-slate-700">{step.text}</p>
                          {step.timer_seconds && (
                            <p className="mt-1 text-xs font-black uppercase tracking-[0.16em] text-teal-700">
                              {Math.round(step.timer_seconds / 60)} min
                            </p>
                          )}
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-slate-500">No step preview available for this recipe.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-5">
              <div className="rounded-[28px] border border-slate-200/70 bg-slate-50/70 p-5">
                <p className="section-kicker">Pantry match</p>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${Math.min(100, libraryPreview.final_score ?? libraryPreview.coverage_percent ?? 0)}%` }}
                  />
                </div>
                <p className="mt-3 text-sm font-medium text-slate-500">
                  Coverage score: {libraryPreview.final_score ?? libraryPreview.coverage_percent ?? 0}%
                </p>
                {libraryPreview.missing_ingredients?.length > 0 && (
                  <p className="mt-2 text-sm font-medium text-amber-700">
                    Missing: {formatMissingIngredients(libraryPreview.missing_ingredients)}
                  </p>
                )}
              </div>

              <div className="rounded-[28px] border border-slate-200/70 bg-slate-50/70 p-5">
                <p className="section-kicker">Ingredients</p>
                <div className="mt-4 space-y-2">
                  {libraryPreview.ingredients?.length > 0 ? (
                    libraryPreview.ingredients.slice(0, 10).map((ingredient, index) => {
                      const isMissing = libraryPreview.missing_ingredients?.some(item => (
                        item.ingredient === ingredient.food_item_name || item.ingredient === ingredient.name
                      ));

                      return (
                        <div key={index} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200/70 bg-white px-4 py-3">
                          <span className="text-sm font-medium text-slate-700">
                            {ingredient.raw_text || ingredient.food_item_name || ingredient.name}
                          </span>
                          {isMissing && (
                            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em] text-amber-700">
                              Need
                            </span>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <p className="text-sm text-slate-500">No ingredient preview available.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </Surface>
      )}
    </div>
  </div>
);

export default LibraryScreen;
