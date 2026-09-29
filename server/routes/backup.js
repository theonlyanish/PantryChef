/**
 * Backup and restore for the local SQLite file (the source of truth).
 *
 * GET  /api/backup/download   -> consistent snapshot via VACUUM INTO, sent as a file
 * GET  /api/backup            -> list snapshots kept in data/backups
 * POST /api/backup/restore    -> body is a raw .sqlite file; validated, then swapped in.
 *                                A safety snapshot of the current DB is taken first.
 */
import { Router } from 'express';
import { existsSync, mkdirSync, readdirSync, statSync, readFileSync, writeFileSync, rmSync, openSync, readSync, closeSync } from 'fs';
import { dirname, join, basename } from 'path';
import { tmpdir } from 'os';
import { DatabaseSync } from 'node:sqlite';
import { db, dbPath, replaceDatabaseFile } from '../db/index.js';

const router = Router();

const SQLITE_MAGIC = 'SQLite format 3\u0000';
const REQUIRED_TABLES = ['food_item', 'inventory_batch', 'recipe', 'recipe_ingredient'];
const KEEP_SNAPSHOTS = 10;

function backupsDir() {
  // In-memory databases (tests) must never write snapshots into the real data folder.
  const dir = dbPath === ':memory:' ? join(tmpdir(), 'pantrychef-test-backups') : join(dirname(dbPath), 'backups');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Write a consistent snapshot of the live DB and return its path. */
export function createSnapshot(prefix = 'pantry') {
  const dir = backupsDir();
  const file = join(dir, `${prefix}-${stamp()}.sqlite`);
  if (existsSync(file)) rmSync(file);
  // VACUUM INTO produces a compact, consistent copy even while WAL is active.
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  pruneSnapshots(dir);
  return file;
}

function pruneSnapshots(dir) {
  const files = listSnapshots(dir);
  for (const f of files.slice(KEEP_SNAPSHOTS)) {
    try { rmSync(join(dir, f.name)); } catch { /* ignore */ }
  }
}

function listSnapshots(dir = backupsDir()) {
  return readdirSync(dir)
    .filter((n) => n.endsWith('.sqlite'))
    .map((name) => {
      const s = statSync(join(dir, name));
      return { name, bytes: s.size, modified_at: s.mtime.toISOString() };
    })
    .sort((a, b) => (a.modified_at < b.modified_at ? 1 : -1));
}

/**
 * Validate a candidate SQLite file: magic header, integrity_check, and the
 * core PantryChef tables. Returns { ok, error, stats }.
 */
export function validateSqliteFile(path) {
  try {
    const fd = openSync(path, 'r');
    const head = Buffer.alloc(16);
    readSync(fd, head, 0, 16, 0);
    closeSync(fd);
    if (head.toString('utf8') !== SQLITE_MAGIC) {
      return { ok: false, error: 'Not a SQLite database file' };
    }
  } catch (e) {
    return { ok: false, error: `Cannot read file: ${e.message}` };
  }

  let probe;
  try {
    probe = new DatabaseSync(path, { readOnly: true });
    const integrity = probe.prepare('PRAGMA integrity_check').get();
    const verdict = integrity ? Object.values(integrity)[0] : 'unknown';
    if (verdict !== 'ok') return { ok: false, error: `Integrity check failed: ${verdict}` };

    const tables = new Set(
      probe.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name)
    );
    const missing = REQUIRED_TABLES.filter((t) => !tables.has(t));
    if (missing.length) {
      return { ok: false, error: `Not a PantryChef database (missing tables: ${missing.join(', ')})` };
    }
    const count = (t) => probe.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get().c;
    return {
      ok: true,
      stats: { food_items: count('food_item'), batches: count('inventory_batch'), recipes: count('recipe') }
    };
  } catch (e) {
    return { ok: false, error: `Could not open database: ${e.message}` };
  } finally {
    try { probe?.close(); } catch { /* ignore */ }
  }
}

// GET /api/backup - list kept snapshots
router.get('/', (req, res) => {
  try {
    res.json({ database_path: dbPath, snapshots: listSnapshots() });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/backup/download - snapshot and send
router.get('/download', (req, res) => {
  try {
    const file = createSnapshot();
    res.setHeader('Content-Type', 'application/vnd.sqlite3');
    res.setHeader('Content-Disposition', `attachment; filename="${basename(file)}"`);
    res.sendFile(file);
  } catch (err) {
    console.error('[Backup] download failed', err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/backup/restore - raw body is the .sqlite file
router.post('/restore', (req, res) => {
  try {
    if (dbPath === ':memory:') {
      return res.status(400).json({ error: 'Restore is not available for an in-memory database' });
    }
    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length < 100) {
      return res.status(400).json({ error: 'Send the .sqlite file as the raw request body (application/octet-stream)' });
    }

    const dir = backupsDir();
    const incoming = join(dir, `incoming-${stamp()}.sqlite`);
    writeFileSync(incoming, body);

    const check = validateSqliteFile(incoming);
    if (!check.ok) {
      rmSync(incoming, { force: true });
      return res.status(400).json({ error: check.error });
    }

    // Safety net: snapshot what we are about to replace.
    const safety = createSnapshot('pre-restore');
    replaceDatabaseFile(incoming);
    rmSync(incoming, { force: true });

    res.json({
      restored: true,
      stats: check.stats,
      safety_snapshot: basename(safety)
    });
  } catch (err) {
    console.error('[Backup] restore failed', err);
    res.status(500).json({ error: err.message });
  }
});

export default router;
