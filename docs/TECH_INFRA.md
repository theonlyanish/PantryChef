# Tech Infrastructure

Technical architecture and infrastructure for PantryChef.

## Tech Stack

| Layer | Technology | Notes |
|-------|------------|-------|
| **Desktop** | Electron | Wraps server + web UI |
| **Frontend** | React 18 + Vite | SPA, shared for web and desktop |
| **Routing** | React Router | Client-side navigation |
| **Styling** | Tailwind CSS | Utility-first |
| **Backend** | Node.js + Express | Local API server |
| **Database** | SQLite (`node:sqlite`) | Built-in Node module, no native deps |
| **AI** | Ollama / Claude API | Optional. Local Ollama for recipe drafts by default; Claude or an Ollama vision model for scanning |

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     Electron (optional)                   │
│  ┌─────────────────────────────────────────────────────┐ │
│  │  BrowserWindow → http://localhost:3000               │ │
│  └─────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────┘
                              │
                              ▼
┌─────────────────────────────────────────────────────────┐
│                   Express Server (port 3000)              │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐   │
│  │ /api/pantry  │  │ /api/recipes │  │ /api/generate │   │
│  └──────┬───────┘  └──────┬───────┘  └──────┬───────┘   │
│         │                 │                 │            │
│         └─────────────────┼─────────────────┘            │
│                           ▼                              │
│                  ┌────────────────┐                      │
│                  │  node:sqlite    │                      │
│                  │  data/pantry   │                      │
│                  │  .sqlite       │                      │
│                  └────────────────┘                      │
│                                                           │
│  Static: client/dist (production)                         │
└─────────────────────────────────────────────────────────┘
```

## Data Flow

1. **Pantry data**: Stored in SQLite locally. No cloud sync.
2. **Recipe generation**: Pantry state sent to Claude; structured recipes returned.
3. **Web access**: Same server, reachable via LAN IP or localhost.
4. **Desktop**: Electron starts the server (bundled with the app, or from the project folder) and loads the web UI.

## Database

- **Path**: `data/pantry.sqlite` (or `DATABASE_PATH`)
- **Module**: Node’s built-in `node:sqlite` (sync API)
- **Pragmas**: `foreign_keys`, `journal_mode=WAL`, `synchronous=NORMAL`
- **Schema**: See `server/db/schema.sql`
- **Migrations**: `server/db/migrate.js`, `migrate_v2.js`

## Key Directories

```
server/
├── db/           # Schema, init, migrations
├── routes/       # Express route handlers
└── index.js      # Server entry

client/
├── src/
│   ├── pages/    # Route components
│   ├── App.jsx
│   └── main.jsx
└── dist/         # Production build
```

## Environment

- **Config**: `.env` (dotenv)
- **Sensitive**: `ANTHROPIC_API_KEY` for Claude, `API_TOKEN` if set
- **Optional**: `AI_PROVIDER`, `AI_VISION_PROVIDER`, `OLLAMA_*`, `HOST`, `PORT`, `DATABASE_PATH`

## Design Tokens (PRD)

- **Primary**: Teal/Emerald `#0d9488`, `#10b981`
- **Accent**: Amber/Orange `#d97706`, `#f59e0b`
- **Neutrals**: Slate `#334155`, `#64748b`, `#f8fafc`
- **Avoid**: Purple

## Security

- Single-user. Optional `API_TOKEN` auth for every `/api` route.
- Data stored locally.
- Cloud AI (Claude) is only called when configured; pantry/recipe data is sent only for drafting or scanning.
- Binds to `127.0.0.1` by default. Set `API_TOKEN` before exposing it on a LAN.
