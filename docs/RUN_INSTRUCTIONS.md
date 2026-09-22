# Run Instructions

How to run PantryChef in development and production.

## Prerequisites

- **Node.js** 20 or later
- **Anthropic API key** (optional; required for AI recipe generation)

## First-Time Setup

```bash
# Install all dependencies (root, client, server)
npm run setup

# Initialize database (creates data/pantry.sqlite)
npm run db:init

# Copy environment template and add your API key
# Windows: copy .env.example .env
# macOS/Linux: cp .env.example .env
```

Edit `.env` and set:
```env
ANTHROPIC_API_KEY=sk-ant-...
```

## Development Mode

Runs the API server and Vite dev server in parallel:

```bash
npm run dev
```

- **API**: http://localhost:3000
- **Frontend**: http://localhost:5173 (proxies `/api` to the server)

### Run Separately

```bash
# Terminal 1: API server
npm run dev:server

# Terminal 2: Frontend dev server
npm run dev:client
```

## Production Mode

Build the client and serve via Express:

```bash
npm run build
npm start
```

Access at http://localhost:3000 (serves both API and static React app).

## Electron Desktop App

```bash
# Build first
npm run build

# Launch Electron (loads http://localhost:3000)
npm run electron
```

> **Note**: Electron starts the server process and opens a window. Ensure port 3000 is free.

## Database Commands

```bash
# (Re)initialize database schema
npm run db:init

# Run migrations (if configured)
npm run db:migrate
```

## Environment Variables

| Variable | Description | Default |
|----------|-------------|---------|
| `ANTHROPIC_API_KEY` | Claude API key for recipe generation | — |
| `PORT` | Server port | 3000 |
| `DATABASE_PATH` | SQLite database file path | `./data/pantry.sqlite` |

## Troubleshooting

- **Port in use**: Set `PORT=3001` (or another port) before running.
- **API unreachable**: Ensure the server started; check for errors in the terminal.
- **AI generation fails**: Verify `ANTHROPIC_API_KEY` is set and valid in `.env`.

## Mobile Access (phone on the same Wi-Fi)

PantryChef is a Progressive Web App. Once the server is reachable from your phone you can
add it to the home screen and use the camera to scan receipts or shelves.

1. **Expose the server to your LAN.** In `.env` set:
   ```env
   HOST=0.0.0.0
   API_TOKEN=some-long-random-string
   ```
   `API_TOKEN` is optional but recommended once the app is reachable by other devices.
2. **Build and start** in production mode so the service worker and manifest are served:
   ```bash
   npm run build
   npm start
   ```
3. **Find your PC's LAN address** (`ipconfig` on Windows, `ifconfig` / `ip a` elsewhere) and open
   `http://<lan-ip>:3000` on your phone.
4. **Enter the token** under Settings if you set `API_TOKEN`. It is stored in the phone's browser.
5. **Add to Home Screen** from the browser share/menu. The app launches full-screen with its own
   icon, and long-pressing the icon offers *Scan* and *Add* shortcuts.

Notes:

- Windows Firewall may prompt to allow Node on private networks the first time. Allow it.
- The PC must be awake and `npm start` running for the phone to reach the app.
- Offline caching via the service worker only activates over HTTPS or `localhost`. Over plain
  `http://<lan-ip>` the app still works but is not cached. For HTTPS, a tool such as Tailscale
  (which also gives access away from home) or `mkcert` is the simplest route.
