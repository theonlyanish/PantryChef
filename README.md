# PantryChef

Personal kitchen intelligence app for single-user local-first pantry and recipe workflows.

## Stack
- Desktop: Electron
- Frontend: React + Vite
- Backend: Express
- Database: Native SQLite (`node:sqlite`)
- AI: Claude API (`claude-sonnet-4`)

## Quick Start
```bash
npm run setup
npm run db:init
npm run dev
```

- API: `http://localhost:3000`
- Frontend: `http://localhost:5173`

## Environment
Copy `.env.example` to `.env` and set:
```env
ANTHROPIC_API_KEY=sk-ant-...
```

## Key Endpoints
### Pantry
- `GET /api/pantry/items`
- `POST /api/pantry/items`
- `PATCH /api/pantry/items/:id`
- `DELETE /api/pantry/items/:id`
- `GET /api/pantry/batches`
- `POST /api/pantry/batches`
- `PATCH /api/pantry/batches/:id`
- `POST /api/pantry/quick-add`
- `GET /api/pantry/expiring-soon?days=7`

### Recipes
- `GET /api/recipes`
- `GET /api/recipes/search?q=...`
- `GET /api/recipes/:id`
- `GET /api/recipes/:id/cookability`
- `POST /api/recipes`
- `PATCH /api/recipes/:id`
- `DELETE /api/recipes/:id`
- `POST /api/recipes/import/url`
- `POST /api/recipes/import/paste`

### Generate
- `GET /api/generate/cookable-now`
- `POST /api/generate/draft`
- `POST /api/generate/recipes` (backward-compatible alias)

## Documentation

- [docs/RUN_INSTRUCTIONS.md](docs/RUN_INSTRUCTIONS.md) — Run the app
- [docs/BUILD_SETUP.md](docs/BUILD_SETUP.md) — Build & setup
- [docs/FUTURE_IMPROVEMENTS.md](docs/FUTURE_IMPROVEMENTS.md) — Planned features
- [docs/PROGRESS.md](docs/PROGRESS.md) — Current progress
- [docs/TECH_INFRA.md](docs/TECH_INFRA.md) — Tech infrastructure

## PRD v2 Docs
- `AGENTS.md`
- `docs/PRD_V2_EXTRACTED.md`
- `docs/PRD_V2_COMPLIANCE_MATRIX.md`
- `docs/PRD_V2_ACCEPTANCE_CHECKLIST.md`
