# Build Setup

How to build PantryChef for development and production.

## Project Structure

```
Pantry/
├── client/           # React + Vite frontend
├── server/           # Node.js + Express API
├── data/             # SQLite database (created at runtime)
├── docs/             # Documentation
├── main.js           # Electron entry
└── package.json      # Root scripts & workspace deps
```

## Install Dependencies

```bash
npm run setup
```

This runs:
1. `npm install` (root)
2. `cd client && npm install`
3. `cd server && npm install`

### Manual Install

```bash
npm install
cd client && npm install
cd ../server && npm install
```

## Build the Client

```bash
npm run build
# or
cd client && npm run build
```

Output: `client/dist/` (static files served by Express in production).

## Database Setup

The database is created on first run. To initialize or reset:

```bash
npm run db:init
```

Creates `data/pantry.sqlite` with the schema from `server/db/schema.sql`.

## Build for Electron

- `npm run electron:build:win`: self-contained installer and portable `.exe` in `dist-electron/`. The server (with its `node_modules`), `client/dist` and `.env.example` are copied into the app's resources folder, and the server runs on Electron's built-in Node 24.
- `npm run electron:build:win:local`: personal build that opens this checkout's server and database instead.
- `npm run electron`: run from the repo without packaging (needs `npm run build` first).

Run `npm run setup` before building so `server/node_modules` and `client/node_modules` exist. See [RUN_INSTRUCTIONS.md](RUN_INSTRUCTIONS.md#electron-desktop-app) for how the two modes behave.

## Platform Notes

### Windows

- Use PowerShell or cmd; for `cd` chaining use `;` in PowerShell or `&&` in cmd.
- No native SQLite build required (uses Node’s built-in `node:sqlite`).

### macOS / Linux

- Standard npm and shell commands apply.
- Ensure Node.js 22.13+ is available (for `node:sqlite`).

## Required Tools

| Tool | Version | Purpose |
|------|---------|---------|
| Node.js | ≥ 22.13 | Runtime |
| npm | ≥ 9 | Package management |

## Optional Tools

- **Python** — Not required (unlike projects using `better-sqlite3` / node-gyp)
