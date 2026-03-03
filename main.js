/**
 * Electron main process - runs local server + loads React app
 * PantryChef desktop app
 */
import { app, BrowserWindow } from 'electron';
import { spawn } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
let serverProcess = null;

function startServer() {
  const serverPath = join(__dirname, 'server', 'index.js');
  serverProcess = spawn('node', [serverPath], {
    cwd: __dirname,
    stdio: 'inherit',
    env: { ...process.env, PORT: '3000' }
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true
    }
  });
  win.loadURL('http://localhost:3000');
  win.on('closed', () => app.quit());
}

app.whenReady().then(() => {
  startServer();
  setTimeout(createWindow, 2000);
});

app.on('quit', () => {
  if (serverProcess) serverProcess.kill();
});
