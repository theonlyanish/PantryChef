/**
 * Electron main process - PantryChef desktop shell.
 *
 * The desktop app is a window onto the project's own local server, so it shares
 * data\pantry.sqlite with the autostart server (see scripts/install-autostart.ps1).
 * On launch it reuses a server already listening on the port; otherwise it starts
 * the "PantryChef Server" scheduled task, and falls back to spawning node itself.
 */
import { app, BrowserWindow, dialog, shell } from 'electron';
import { spawn, spawnSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Packaged builds read the project folder baked in by scripts/write-app-config.js;
// `npm run electron` from the repo just uses the repo itself.
function resolveProjectRoot() {
  if (process.env.PANTRY_HOME) return process.env.PANTRY_HOME;
  const configPath = join(__dirname, 'app-config.json');
  if (app.isPackaged && existsSync(configPath)) {
    return JSON.parse(readFileSync(configPath, 'utf8')).projectRoot;
  }
  return __dirname;
}

const projectRoot = resolveProjectRoot();
const PORT = Number(process.env.PORT || 3000);
const baseUrl = `http://127.0.0.1:${PORT}`;
let serverProcess = null;

async function serverIsUp() {
  try {
    const res = await fetch(`${baseUrl}/api/health`, { signal: AbortSignal.timeout(1000) });
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForServer(timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await serverIsUp()) return true;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function startScheduledTask() {
  if (process.platform !== 'win32') return false;
  const result = spawnSync('schtasks', ['/run', '/tn', 'PantryChef Server'], { windowsHide: true });
  return result.status === 0;
}

function spawnServer() {
  serverProcess = spawn('node', [join(projectRoot, 'server', 'index.js')], {
    cwd: projectRoot,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, PORT: String(PORT) }
  });
  serverProcess.on('error', () => { serverProcess = null; });
}

async function ensureServer() {
  if (await serverIsUp()) return true;
  if (startScheduledTask() && await waitForServer(15000)) return true;
  spawnServer();
  return waitForServer(15000);
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: 'PantryChef',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  // External recipe links open in the default browser, not inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadURL(baseUrl);
  win.on('closed', () => app.quit());
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [win] = BrowserWindow.getAllWindows();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    if (!existsSync(join(projectRoot, 'server', 'index.js'))) {
      dialog.showErrorBox('PantryChef', `Project folder not found:\n${projectRoot}\n\nRebuild the app from the project folder with "npm run electron:build:win".`);
      app.quit();
      return;
    }
    if (!(await ensureServer())) {
      dialog.showErrorBox('PantryChef', `The PantryChef server did not start on ${baseUrl}.\n\nCheck that Node.js is installed and see ${join(projectRoot, 'data', 'logs', 'server.log')}.`);
      app.quit();
      return;
    }
    createWindow();
  });
}

// Only stop a server this window started; the scheduled-task server keeps running.
app.on('quit', () => {
  if (serverProcess) serverProcess.kill();
});
