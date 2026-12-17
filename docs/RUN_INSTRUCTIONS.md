# Run Instructions

How to run PantryChef in development and production.

## Prerequisites

- **Node.js** 22.13 or later (for the built-in `node:sqlite` module)
- **AI (optional)**: [Ollama](https://ollama.com) for recipe drafts; an Anthropic API key or an Ollama vision model for photo and receipt scanning. Everything else works without AI.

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

Edit `.env` to choose AI backends (optional):
```env
AI_PROVIDER=ollama           # recipe drafts: ollama or anthropic
AI_VISION_PROVIDER=anthropic # photo/receipt scanning: ollama or anthropic
ANTHROPIC_API_KEY=           # only needed when a provider is anthropic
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

The desktop app runs in one of two modes.

**Bundled (release builds).** The installer carries the server, its dependencies and the built client, and runs the server with Electron's own Node. Nothing else needs to be installed.

```bash
npm run setup                # once: installs client and server dependencies to bundle
npm run electron:build:win   # dist-electron/PantryChef Setup <version>.exe and a portable .exe
```

- Data and settings live in `%APPDATA%\PantryChef` (`pantry.sqlite`, `.env`, `logs\server.log`). On first run, `.env` is created from `.env.example`.
- The server listens on `127.0.0.1:47833`. If that port is taken it uses a free one, and it stops when the window closes.

**Project (your own checkout).** The window points at this folder's server and `data\pantry.sqlite`, so it shares data with the autostart server.

```bash
npm run build
npm run electron                   # run from the repo
npm run electron:build:win:local   # or build an .exe tied to this folder
```

It reuses a server already on port 3000, otherwise starts the "PantryChef Server" scheduled task, and otherwise runs `node server/index.js` itself. Set `PANTRY_HOME` to point a build at a different checkout.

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
| `AI_PROVIDER` | Backend for recipe drafts (`ollama` or `anthropic`) | `ollama` |
| `AI_VISION_PROVIDER` | Backend for photo/receipt scanning | `anthropic` |
| `ANTHROPIC_API_KEY` | Claude API key, needed when a provider is `anthropic` | — |
| `OLLAMA_URL` | Ollama server URL | `http://127.0.0.1:11434` |
| `HOST` | Bind address | `127.0.0.1` |
| `API_TOKEN` | When set, every `/api` request must send this token | — |
| `PORT` | Server port | 3000 |
| `DATABASE_PATH` | SQLite database file path | `./data/pantry.sqlite` |

## Troubleshooting

- **Port in use**: Set `PORT=3001` (or another port) before running.
- **API unreachable**: Ensure the server started; check for errors in the terminal.
- **AI generation fails**: With Ollama, check it is running and the model is pulled (`ollama pull qwen3:4b`). With Claude, check `ANTHROPIC_API_KEY` in `.env`.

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

## HTTPS and Remote Access with Tailscale

Tailscale gives the PC a stable private hostname, a valid HTTPS certificate, and lets your phone
reach the app away from home. HTTPS also enables the service worker, so the installed app caches
its shell and loads instantly.

1. Install Tailscale on the PC and sign in:
   ```powershell
   winget install tailscale.tailscale
   ```
2. In the Tailscale admin console (DNS page), enable **MagicDNS** and **HTTPS Certificates**.
3. Start PantryChef as usual (`npm start`). It can stay bound to `127.0.0.1`; Tailscale proxies to it.
4. Publish port 3000 over HTTPS on your tailnet:
   ```powershell
   tailscale serve --bg 3000
   ```
   Tailscale prints a URL like `https://<pc-name>.<tailnet>.ts.net`. The `--bg` flag makes it
   persist across reboots.
5. Install Tailscale on the phone, sign in with the same account, and open that URL. Add it to the
   home screen; it will now launch even when you are away from home Wi-Fi.

Notes:

- Only devices signed into your tailnet can reach the URL. `API_TOKEN` is still a good idea.
- With Tailscale you no longer need `HOST=0.0.0.0` or a firewall exception. Reverting to
  `127.0.0.1` closes the app to the rest of your Wi-Fi.
- To stop publishing: `tailscale serve reset`.

## Start Automatically at Logon (Windows)

A per-user scheduled task keeps the server running without an open terminal. It launches
`scripts/run-server.ps1` hidden at logon, which restarts Node if it ever exits and writes
output to `data/logs/server.log`.

The task starts the script through `conhost.exe --headless`, so no console window is
created. Plain `powershell -WindowStyle Hidden` is not enough when Windows Terminal is the
default terminal app: it leaves an empty Terminal window open for as long as the server
runs. If you registered the task before this change and see that window at logon, run the
register command below again.

```powershell
# Register (or re-register after moving the project or updating the scripts)
powershell -ExecutionPolicy Bypass -File scripts/install-autostart.ps1

# Start it right now without logging out
Start-ScheduledTask -TaskName 'PantryChef Server'

# Stop / remove
Stop-ScheduledTask -TaskName 'PantryChef Server'
Unregister-ScheduledTask -TaskName 'PantryChef Server' -Confirm:$false
```

After pulling code changes, run `npm run build` and then stop and start the task so the
server picks up the new build. Stopping the task stops Node within a couple of seconds,
and starting it also replaces any server left over from an earlier start. Do not also run
`npm start` manually while the task is running; both would compete for port 3000.
