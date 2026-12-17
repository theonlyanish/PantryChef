# User Guide

How to use PantryChef day to day.

This guide is for the current revamped single-screen UI in `client/src/App.jsx`.

## 1. Start the app

1. Run the API + frontend:
```bash
npm run dev
```
2. Open `http://localhost:5173`.
3. Wait for the first load to finish (pantry, recipes, and cookable matches load from `/api`).

## 2. Main navigation

Use the left sidebar (bottom bar on phones):

- `Home`: at-a-glance kitchen health + quick actions.
- `Pantry`: table view of tracked inventory batches.
- `Engine`: deterministic cookable-now recipe matches and AI drafts.
- `Library`: saved recipes list.
- `Plan`: weekly meal plan with expiry hints.
- `Shop`: shopping list.
- `Settings`: preferences and backup/restore.

## 3. Add pantry items quickly

From `Home`:

1. Click `Quick Add`.
2. Type an ingredient name (for example `milk`).
3. Click `Add`.

What happens:

- The app calls `POST /api/pantry/quick-add`.
- A new pantry batch is created.
- Home and Pantry refresh automatically.

## 4. Use Pantry

In `Pantry`:

- Review each row for:
  - ingredient name
  - state/location
  - tier
  - expiry urgency badge (`Fresh`, `Soon`, `Urgent`)

Location filters shown (`All`, `Fridge`, `Pantry`, `Freezer`) are currently display controls in UI and should be treated as in-progress behavior.

## 5. Find what you can cook

In `Home` and `Engine`:

- PantryChef loads deterministic matches from `GET /api/generate/cookable-now`.
- Cards show:
  - recipe title
  - coverage percent
  - missing ingredient count
  - final score

Click a recipe card to open full recipe details.

## 6. Open recipe detail

From a match card or library card:

1. Click a recipe.
2. PantryChef fetches:
   - `GET /api/recipes/:id`
   - `GET /api/recipes/:id/cookability`
3. Review:
   - ingredients with stock indicators
   - step-by-step instructions
   - missing items for substitutions

## 7. Use the Library view

`Library` shows recipes returned by `GET /api/recipes`.

- Click any recipe card to open detail.
- Card badges show estimated time, difficulty, and match score where available.

## 8. Current limitations (important)

As of March 2026 in the current revamped UI:

- `Post-Grocery Update` button is present but not wired to an action.
- `FTS5 Search` button in Pantry is present but not wired.
- Engine `AI Idea Draft` panel is visual and not yet connected to a submit flow.
- Some filtering behavior is still being refined in the revamped screen.

Use `Quick Add` as the reliable inventory input path right now.

## 9. Troubleshooting

- If nothing loads, confirm API health:
```bash
curl http://localhost:3000/api/health
```
- If Quick Add does nothing, check browser DevTools Network tab for `/api/pantry/quick-add`.
- If frontend is stale after code changes, restart `npm run dev`.
