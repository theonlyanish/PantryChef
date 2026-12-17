# PantryChef

[![CI](https://github.com/theonlyanish/PantryChef/actions/workflows/ci.yml/badge.svg)](https://github.com/theonlyanish/PantryChef/actions/workflows/ci.yml)

A local-first kitchen app for one person: track what's in the pantry, see what you can cook right now, and plan the week around what's about to expire.

Everything runs on your own machine against a single SQLite file. It works with no internet connection. "Cookable Now" is plain, rule-based scoring over your pantry and recipe library. AI is an optional extra for drafting recipes and reading photos, and anything it produces is editable.

![Home: expiry queue and what's ready to cook](docs/screenshots/home.png)

| Cookable Now | Pantry |
|---|---|
| ![Recipes ranked by pantry coverage, with missing ingredients](docs/screenshots/engine.png) | ![Batch-aware inventory with expiry status](docs/screenshots/pantry.png) |

![Weekly plan with expiry hints](docs/screenshots/plan.png)

## Features

- **Pantry inventory.** Quick add with sensible unit defaults, batch-level tracking, fridge/pantry/freezer locations and expiry status.
- **Recipe library.** Full-text search (SQLite FTS), import from a URL or pasted text, normalized ingredients that keep the original line for reference.
- **Cookable Now.** Recipes scored by pantry coverage, with a boost for ingredients expiring soon, the missing ingredients listed, and an optional protein ranking.
- **Nutrition.** Macros worked out from a bundled reference table, with per-ingredient overrides, nutrition-panel scanning and protein history from your cook log.
- **Weekly plan and shopping.** Plan meals, get a shopping list of what the plan needs minus what you have, and get suggestions for using up items before they expire.
- **Photo and receipt scanning.** A vision model reads a photo of your shelves or a receipt, and you review the results before anything is added.
- **Runs anywhere you need it.** Installable PWA for your phone, Electron desktop app, and an optional Windows autostart script. Backup and restore are built in.

## Stack

| Layer | Tech |
|---|---|
| Frontend | React 18, Vite, Tailwind |
| Backend | Node.js, Express |
| Database | SQLite via Node's built-in `node:sqlite`, auto-migrating |
| Desktop | Electron |
| AI (optional) | [Ollama](https://ollama.com) locally for recipe drafts; Claude API or an Ollama vision model for scanning |

## Install on Windows

Download `PantryChef Setup <version>.exe` (installer) or `PantryChef <version>.exe` (portable, no install) from [Releases](https://github.com/theonlyanish/PantryChef/releases). The app has its own server built in, so you don't need Node.js.

- The builds aren't code-signed, so Windows SmartScreen may warn you on first launch. Choose **More info → Run anyway**.
- Your data and settings are stored in `%APPDATA%\PantryChef`: `pantry.sqlite` is the database, `.env` holds the AI settings below, and `logs\server.log` is the server log.

## Run from source

Requires Node.js 22.13 or newer (for the built-in `node:sqlite` module).

```bash
npm run setup     # install root, client and server dependencies
npm run db:init   # create data/pantry.sqlite
npm run dev       # API on :3000, UI on :5173
```

Open http://localhost:5173.

### AI configuration (optional)

Copy `.env.example` to `.env`. By default, recipe drafting uses a local Ollama model and photo scanning uses Claude:

```env
AI_PROVIDER=ollama           # recipe drafts: ollama or anthropic
AI_VISION_PROVIDER=anthropic # photo/receipt scanning: ollama or anthropic
ANTHROPIC_API_KEY=           # only needed when a provider is set to anthropic
```

The pantry, library, Cookable Now, nutrition and planning all work without any AI configured.

### Tests

```bash
npm test
```

## Security note

The server binds to `127.0.0.1` by default. If you expose it on your network (`HOST=0.0.0.0`), set `API_TOKEN` in `.env` so every `/api` request needs that token. See [docs/RUN_INSTRUCTIONS.md](docs/RUN_INSTRUCTIONS.md) for HTTPS and phone access through Tailscale.

## Documentation

- [Run instructions](docs/RUN_INSTRUCTIONS.md): development, production, Electron, remote access
- [User guide](docs/USER_GUIDE.md)
- [Build setup](docs/BUILD_SETUP.md)
- [Tech infrastructure](docs/TECH_INFRA.md)

## API overview

All routes are under `/api`.

| Area | Main routes |
|---|---|
| Pantry | `GET/POST /pantry/items`, `GET/POST /pantry/batches`, `POST /pantry/quick-add`, `GET /pantry/expiring-soon?days=7` |
| Recipes | `GET /recipes`, `GET /recipes/search?q=`, `GET /recipes/:id/cookability`, `POST /recipes/import/url`, `POST /recipes/import/paste` |
| Generate | `GET /generate/cookable-now`, `POST /generate/draft` |
| Plan and shopping | `/plan`, `/shopping` |
| Other | `/nutrition`, `/vision`, `/backup`, `/preferences` |

## License

[MIT](LICENSE)
