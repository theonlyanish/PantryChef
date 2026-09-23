import React from 'react';
import { Surface, getExpiryMeta, formatMissingIngredients } from '../components/ui';

// ============================
// SCREEN: Kitchen Engine
// ============================
const EngineScreen = ({
  engineMode,
  setEngineMode,
  onlyPantryReady,
  setOnlyPantryReady,
  cookableSort = 'score',
  setCookableSort = () => {},
  genMode,
  setGenMode,
  genHero,
  setGenHero,
  genServings,
  setGenServings,
  genDietary,
  setGenDietary,
  genDifficulty,
  setGenDifficulty,
  genExcludes,
  setGenExcludes,
  genLoading,
  genResults,
  genError,
  onGenerate,
  onSaveDraft,
  dashboardStats,
  expiryQueue,
  visibleCookableRecipes,
  visibleExternalRecipes,
  onRecipeSelect
}) => (
  <div className="space-y-6 animate-in fade-in duration-300">
    <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
      <div>
        <p className="section-kicker">Kitchen Engine</p>
        <h2 className="mt-3 text-4xl font-black text-slate-900">Deterministic first, AI when it helps</h2>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Keep the practical path in front: pantry coverage and missing ingredients first, editable AI drafts second.
        </p>
      </div>
      <div className="nav-surface grid grid-cols-2 rounded-[24px] p-1 sm:inline-flex">
        <button
          onClick={() => setEngineMode('match')}
          className={`rounded-[20px] px-3 py-3 text-xs font-black uppercase tracking-[0.12em] transition-all sm:px-5 sm:tracking-[0.2em] ${engineMode === 'match' ? 'bg-slate-900 text-white' : 'text-slate-500'}`}
        >
          Cookable now
        </button>
        <button
          onClick={() => setEngineMode('ai')}
          className={`rounded-[20px] px-3 py-3 text-xs font-black uppercase tracking-[0.12em] transition-all sm:px-5 sm:tracking-[0.2em] ${engineMode === 'ai' ? 'bg-slate-900 text-white' : 'text-slate-500'}`}
        >
          AI drafts
        </button>
      </div>
    </div>

    <div className="grid gap-6 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Surface tone="soft" className="self-start p-6 xl:sticky xl:top-6">
        {engineMode === 'match' ? (
          <>
            <p className="section-kicker">Filters</p>
            <h3 className="mt-3 text-3xl font-black text-slate-900">Pantry-ready control</h3>
            <p className="mt-2 text-sm text-slate-500">
              Hide anything missing ingredients when you only want what can be cooked immediately.
            </p>

            <button
              onClick={() => setOnlyPantryReady(v => !v)}
              className={`mt-5 w-full rounded-2xl border px-4 py-3 text-left text-sm font-black transition-all ${
                onlyPantryReady ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-white text-slate-600'
              }`}
            >
              {onlyPantryReady ? 'Only have ingredients / On' : 'Only have ingredients / Off'}
            </button>

            <p className="mt-5 text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Rank by</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {[
                { key: 'score', label: 'Cookability' },
                { key: 'protein', label: 'Protein' }
              ].map(option => (
                <button
                  key={option.key}
                  onClick={() => setCookableSort(option.key)}
                  className={`rounded-2xl border px-3 py-2.5 text-sm font-black transition-all ${
                    cookableSort === option.key
                      ? 'border-teal-200 bg-teal-50 text-teal-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {cookableSort === 'protein' && (
              <p className="mt-2 text-xs text-slate-400">
                Protein per serving, computed from ingredient reference data. Recipes with unknown ingredients rank last.
              </p>
            )}

            <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
              <div className="rounded-3xl border border-slate-200/70 bg-white px-4 py-4">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Ready now</p>
                <p className="mt-2 text-3xl font-black text-slate-900">{dashboardStats.ready}</p>
              </div>
              <div className="rounded-3xl border border-slate-200/70 bg-white px-4 py-4">
                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Expiring soon</p>
                <p className="mt-2 text-3xl font-black text-slate-900">{dashboardStats.expiringSoon}</p>
              </div>
            </div>

            <div className="mt-6">
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Use next</p>
              <div className="mt-3 space-y-2">
                {expiryQueue.slice(0, 4).map(item => (
                  <div key={`${item.id ?? item.food_item_id ?? item.food_item_name}-${item.expiry_date ?? ''}`} className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3">
                    <p className="text-sm font-black text-slate-900">{item.food_item_name}</p>
                    <p className="mt-1 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                      {item.location || 'Kitchen'} / {getExpiryMeta(item.expiry_date).short}
                    </p>
                  </div>
                ))}
                {expiryQueue.length === 0 && (
                  <div className="rounded-2xl border border-slate-200/70 bg-white px-4 py-3 text-sm font-medium text-slate-500">
                    No urgent expiry pressure right now.
                  </div>
                )}
              </div>
            </div>

            <button
              onClick={() => setEngineMode('ai')}
              className="mt-6 w-full rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700"
            >
              Need ideas instead
            </button>
          </>
        ) : (
          <>
            <p className="section-kicker">Draft controls</p>
            <h3 className="mt-3 text-3xl font-black text-slate-900">Assistive generation</h3>
            <p className="mt-2 text-sm text-slate-500">
              Draft from your pantry context, then edit and save only what looks useful.
            </p>

            <div className="mt-5 space-y-4">
              <div className="grid gap-2">
                {[
                  { key: 'use_what_i_have', label: 'Use what I have' },
                  { key: 'feature_ingredient', label: 'Feature ingredient' },
                  { key: 'quick_easy', label: 'Quick and easy' },
                  { key: 'use_it_up', label: 'Use it up' },
                  { key: 'surprise_me', label: 'Surprise me' }
                ].map(mode => (
                  <button
                    key={mode.key}
                    onClick={() => setGenMode(mode.key)}
                    className={`rounded-2xl border px-4 py-3 text-left text-sm font-black transition-all ${
                      genMode === mode.key ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>

              {genMode === 'feature_ingredient' && (
                <div>
                  <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Hero ingredient</label>
                  <input
                    type="text"
                    value={genHero}
                    onChange={e => setGenHero(e.target.value)}
                    placeholder="e.g. chicken thighs"
                    className="field-shell mt-2 w-full"
                  />
                </div>
              )}

              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Servings</label>
                <input
                  type="number"
                  min="1"
                  max="8"
                  value={genServings}
                  onChange={e => setGenServings(e.target.value)}
                  className="field-shell mt-2 w-full"
                />
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Difficulty</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {['', 'easy', 'medium', 'hard'].map(difficulty => (
                    <button
                      key={difficulty || 'any'}
                      onClick={() => setGenDifficulty(difficulty)}
                      className={`rounded-full border px-3 py-2 text-xs font-black uppercase tracking-[0.16em] transition-all ${
                        genDifficulty === difficulty ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      {difficulty || 'Any'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Dietary filters</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {['vegetarian', 'vegan', 'gluten-free', 'dairy-free', 'low-carb'].map(tag => (
                    <button
                      key={tag}
                      onClick={() => setGenDietary(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag])}
                      className={`rounded-full border px-3 py-2 text-xs font-black uppercase tracking-[0.16em] transition-all ${
                        genDietary.includes(tag) ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-500'
                      }`}
                    >
                      {tag}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-400">Exclude ingredients</label>
                <input
                  type="text"
                  value={genExcludes}
                  onChange={e => setGenExcludes(e.target.value)}
                  placeholder="e.g. nuts, shellfish"
                  className="field-shell mt-2 w-full"
                />
              </div>
            </div>

            <button
              onClick={onGenerate}
              disabled={genLoading}
              className="mt-6 w-full rounded-2xl bg-slate-900 px-4 py-4 text-sm font-black uppercase tracking-[0.18em] text-white transition-colors hover:bg-black disabled:bg-slate-400"
            >
              {genLoading ? 'Generating drafts' : 'Generate drafts'}
            </button>
          </>
        )}
      </Surface>

      <div className="space-y-6">
        {engineMode === 'match' ? (
          <>
            <Surface className="p-6 md:p-7">
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 md:flex-row md:items-end md:justify-between">
                <div>
                  <p className="section-kicker">Ranked results</p>
                  <h3 className="mt-3 text-3xl font-black text-slate-900">Cookable now</h3>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">
                  {visibleCookableRecipes.length} recipes
                </span>
              </div>

              {visibleCookableRecipes.length === 0 ? (
                <div className="py-14 text-center">
                  <p className="text-lg font-black text-slate-900">No matches in the current filter.</p>
                  <p className="mt-2 text-sm text-slate-500">Turn off the pantry-ready filter or import more recipes into the library.</p>
                </div>
              ) : (
                <div className="mt-4 divide-y divide-slate-100">
                  {visibleCookableRecipes.map(recipe => (
                    <button
                      key={recipe.recipe_id}
                      onClick={() => onRecipeSelect(recipe)}
                      className="group w-full py-5 text-left transition-colors hover:bg-slate-50/70"
                    >
                      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-3">
                            <h4 className="text-xl font-black text-slate-900 transition-colors group-hover:text-teal-700">{recipe.recipe_title}</h4>
                            <span className="rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-emerald-700">
                              {recipe.final_score}%
                            </span>
                            {recipe.nutrition && (
                              <span
                                className="rounded-full bg-teal-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-teal-700"
                                title={`Per serving, based on ${recipe.nutrition.counted_count} of ${recipe.nutrition.total_count} ingredients`}
                              >
                                {Math.round(recipe.nutrition.protein_g)}g protein
                                {recipe.nutrition.confidence !== 'high' ? ' ~' : ''}
                              </span>
                            )}
                          </div>
                          <p className="mt-2 text-sm text-slate-500">
                            {recipe.coverage_percent}% in pantry / {recipe.estimated_minutes || '?'} min / {recipe.difficulty || 'medium'}
                          </p>
                          {recipe.missing_ingredients?.length > 0 && (
                            <p className="mt-2 text-sm font-medium text-amber-700">
                              Missing: {formatMissingIngredients(recipe.missing_ingredients)}
                            </p>
                          )}
                        </div>
                        <div className="w-full max-w-[220px]">
                          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, recipe.final_score || 0)}%` }} />
                          </div>
                          <p className="mt-2 text-xs font-medium uppercase tracking-[0.16em] text-slate-400">
                            {recipe.missing_ingredients?.length || 0} missing ingredients
                          </p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </Surface>

            <Surface className="p-6 md:p-7">
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-5 md:flex-row md:items-end md:justify-between">
                <div>
                  <p className="section-kicker">External ideas</p>
                  <h3 className="mt-3 text-3xl font-black text-slate-900">Pantry API suggestions</h3>
                  <p className="mt-2 text-sm text-slate-500">Useful inspiration when your own library is still growing.</p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">
                  TheMealDB
                </span>
              </div>

              {visibleExternalRecipes.length === 0 ? (
                <div className="py-10 text-sm font-medium text-slate-500">No external suggestions available right now.</div>
              ) : (
                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  {visibleExternalRecipes.map(recipe => (
                    <div key={recipe.external_id} className="rounded-3xl border border-slate-200/70 bg-slate-50/70 p-4">
                      <div className="flex gap-4">
                        {recipe.thumbnail && (
                          <img src={recipe.thumbnail} alt={recipe.title} className="h-20 w-20 rounded-2xl object-cover" />
                        )}
                        <div className="min-w-0 flex-1">
                          <h4 className="truncate text-lg font-black text-slate-900">{recipe.title}</h4>
                          <p className="mt-1 text-sm text-slate-500">Pantry match: {recipe.match_count} ingredient(s)</p>
                          <p className="mt-2 text-sm font-medium text-slate-500">
                            Missing: {Array.isArray(recipe.missing_ingredients) && recipe.missing_ingredients.length > 0 ? recipe.missing_ingredients.slice(0, 3).join(', ') : 'none'}
                          </p>
                          <a href={recipe.source_url} target="_blank" rel="noreferrer" className="mt-3 inline-block text-sm font-black text-teal-700 transition-colors hover:text-teal-800">
                            Open external recipe
                          </a>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Surface>
          </>
        ) : (
          <>
            {genError && (
              <div className="rounded-3xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm font-bold text-rose-700">
                {genError}
              </div>
            )}

            {genLoading && (
              <Surface className="px-6 py-12 text-center">
                <p className="text-lg font-black text-slate-900">Drafting recipes</p>
                <p className="mt-2 text-sm text-slate-500">Working from your pantry settings and current constraints.</p>
              </Surface>
            )}

            {!genLoading && genResults.length === 0 && (
              <Surface className="px-6 py-14 text-center">
                <p className="text-lg font-black text-slate-900">No AI drafts yet.</p>
                <p className="mt-2 text-sm text-slate-500">Choose a mode on the left and generate a few options to review.</p>
              </Surface>
            )}

            {genResults.length > 0 && (
              <div className="grid gap-6 lg:grid-cols-2">
                {genResults.map((recipe, idx) => (
                  <Surface key={`${recipe.title}-${idx}`} className="p-6 md:p-7">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <p className="section-kicker">AI draft</p>
                        <h3 className="mt-3 text-2xl font-black text-slate-900">{recipe.title}</h3>
                      </div>
                      <span className="rounded-full bg-amber-50 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-amber-700">
                        editable
                      </span>
                    </div>

                    <p className="mt-4 text-sm leading-6 text-slate-500">{recipe.notes || 'AI-generated draft recipe'}</p>

                    <div className="mt-5 flex flex-wrap gap-2">
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                        {recipe.total_time_seconds ? `${Math.round(recipe.total_time_seconds / 60)} min` : 'Time n/a'}
                      </span>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                        {recipe.difficulty || 'medium'}
                      </span>
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-slate-500">
                        {recipe.servings || 2} servings
                      </span>
                    </div>

                    {recipe.ingredients && (
                      <div className="mt-6 space-y-2">
                        {recipe.ingredients.slice(0, 5).map((ingredient, ingredientIndex) => (
                          <div key={ingredientIndex} className="rounded-2xl border border-slate-200/70 bg-slate-50/70 px-4 py-3 text-sm font-medium text-slate-600">
                            {ingredient.raw_text || `${ingredient.quantity || ''} ${ingredient.unit_ucum || ''} ${ingredient.food_item_name || ''}`.trim()}
                          </div>
                        ))}
                      </div>
                    )}

                    <button
                      onClick={() => onSaveDraft(recipe)}
                      className="mt-6 w-full rounded-2xl bg-teal-600 px-4 py-3 text-sm font-black text-white transition-colors hover:bg-teal-700"
                    >
                      Save to library
                    </button>
                  </Surface>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  </div>
);

export default EngineScreen;
