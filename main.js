/**
 * Electron main process - PantryChef desktop shell.
 *
 * Two modes:
 *
 * - Bundled (default for installers): the app carries its own server and client
 *   build in its resources folder, runs the server with Electron's built-in Node,
 *   and keeps the database and .env in the per-user data folder
 *   (%APPDATA%\PantryChef on Windows). Nothing outside the install is needed.
 *
 * - Project: a window onto a PantryChef checkout, sharing its data\pantry.sqlite
 *   with the autostart server (see scripts/install-autostart.ps1). Used when
 *   running `npm run electron` from the repo, when PANTRY_HOME is set, or for a
 *   build made with `npm run electron:build:win:local`, which bakes the project
 *   folder into resources\app-config.json.
 */
import { app, BrowserWindow, dialog, shell } from 'electron';
import { spawn, spawnSync } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, openSync, readFileSync } from 'fs';
import { createServer } from 'net';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Fixed so the window's origin (and its local storage) stays the same between
// launches; another free port is used only if this one is taken.
const BUNDLED_PORT = 47833;

function resolveMode() {
  if (process.env.PANTRY_HOME) return { mode: 'project', projectRoot: process.env.PANTRY_HOME };
  if (!app.isPackaged) return { mode: 'project', projectRoot: __dirname };
  const configPath = join(process.resourcesPath, 'app-config.json');
  if (existsSync(configPath)) {
    return { mode: 'project', projectRoot: JSON.parse(readFileSync(configPath, 'utf8')).projectRoot };
  }
  return { mode: 'bundled' };
}

const { mode, projectRoot } = resolveMode();
// Bundled installs keep everything in %APPDATA%\PantryChef. Project mode keeps
// Electron's default folder (named after package.json) so existing window
// storage carries over.
if (mode === 'bundled') {
  app.setPath('userData', join(app.getPath('appData'), 'PantryChef'));
}
let baseUrl = '';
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
    if (serverProcess && serverProcess.exitCode !== null) return false;
    await new Promise((r) => setTimeout(r, 500));
  }
  return false;
}

function listenOn(port) {
  return new Promise((resolve) => {
    const probe = createServer();
    probe.once('error', () => resolve(null));
    probe.listen(port, '127.0.0.1', () => {
      const { port: bound } = probe.address();
      probe.close(() => resolve(bound));
    });
  });
}

async function pickPort(preferred) {
  return (await listenOn(preferred)) ?? (await listenOn(0));
}

// ---- Bundled mode --------------------------------------------------------

function bundledPaths() {
  const dataDir = app.getPath('userData');
  return {
    dataDir,
    database: join(dataDir, 'pantry.sqlite'),
    envFile: join(dataDir, '.env'),
    log: join(dataDir, 'logs', 'server.log'),
    serverEntry: join(process.resourcesPath, 'server', 'index.js'),
    clientDist: join(process.resourcesPath, 'client', 'dist'),
    envExample: join(process.resourcesPath, 'env.example')
  };
}

async function startBundledServer() {
  const paths = bundledPaths();
  mkdirSync(dirname(paths.log), { recursive: true });
  // First run: leave an editable settings file next to the database.
  if (!existsSync(paths.envFile) && existsSync(paths.envExample)) {
    copyFileSync(paths.envExample, paths.envFile);
  }

  const port = await pickPort(BUNDLED_PORT);
  baseUrl = `http://127.0.0.1:${port}`;
  const logFd = openSync(paths.log, 'a');
  serverProcess = spawn(process.execPath, [paths.serverEntry], {
    cwd: paths.dataDir,
    stdio: ['ignore', logFd, logFd],
    windowsHide: true,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(port),
      HOST: '127.0.0.1',
      DATABASE_PATH: paths.database,
      PANTRY_CLIENT_DIST: paths.clientDist,
      DOTENV_CONFIG_PATH: paths.envFile
    }
  });
  serverProcess.on('error', () => { serverProcess = null; });
  return waitForServer(30000);
}

// ---- Project mode --------------------------------------------------------

function startScheduledTask() {
  if (process.platform !== 'win32') return false;
  const result = spawnSync('schtasks', ['/run', '/tn', 'PantryChef Server'], { windowsHide: true });
  return result.status === 0;
}

function spawnProjectServer(port) {
  serverProcess = spawn('node', [join(projectRoot, 'server', 'index.js')], {
    cwd: projectRoot,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, PORT: String(port) }
  });
  serverProcess.on('error', () => { serverProcess = null; });
}

async function startProjectServer() {
  const port = Number(process.env.PORT || 3000);
  baseUrl = `http://127.0.0.1:${port}`;
  if (!existsSync(join(projectRoot, 'server', 'index.js'))) {
    dialog.showErrorBox('PantryChef', `Project folder not found:\n${projectRoot}\n\nRebuild the app from the project folder with "npm run electron:build:win:local".`);
    return false;
  }
  if (await serverIsUp()) return true;
  if (startScheduledTask() && await waitForServer(15000)) return true;
  spawnProjectServer(port);
  return waitForServer(15000);
}

// ---- Window --------------------------------------------------------------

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
    const started = mode === 'bundled' ? await startBundledServer() : await startProjectServer();
    if (!started) {
      const logHint = mode === 'bundled'
        ? bundledPaths().log
        : join(projectRoot, 'data', 'logs', 'server.log');
      const nodeHint = mode === 'bundled' ? '' : 'Check that Node.js is installed and see ';
      dialog.showErrorBox('PantryChef', `The PantryChef server did not start on ${baseUrl}.\n\n${nodeHint || 'See '}${logHint}`);
      app.quit();
      return;
    }
    createWindow();
  });
}

// Only stop a server this app started; the scheduled-task server keeps running.
app.on('quit', () => {
  if (serverProcess) serverProcess.kill();
});
