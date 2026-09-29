/**
 * Database connection for PantryChef
 * Native SQLite using Node's built-in node:sqlite module.
 */
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, readFileSync } from 'fs';
import * as fsSync from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { runV2Migration } from './migrate_v2.js';
import { runNutritionSeed } from './seed_nutrition.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.DATABASE_PATH || join(process.cwd(), 'data', 'pantry.sqlite');
const schemaPath = join(__dirname, 'schema.sql');

const dataDir = dirname(dbPath);
if (!existsSync(dataDir)) {
  mkdirSync(dataDir, { recursive: true });
}

export let db = null;
let initPromise = null;

function applySchema(database) {
  const schema = readFileSync(schemaPath, 'utf8');
  database.exec(schema);
}

function configurePragmas(database) {
  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA temp_store = MEMORY;
  `);
}

export function runInTransaction(database, fn) {
  database.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    database.exec('COMMIT;');
    return result;
  } catch (err) {
    database.exec('ROLLBACK;');
    throw err;
  }
}

export async function initDb() {
  if (initPromise) return initPromise;

  initPromise = Promise.resolve().then(() => {
    console.log('[DB] Opening SQLite database', { dbPath });
    const database = new DatabaseSync(dbPath);
    configurePragmas(database);
    applySchema(database);
    runV2Migration(database);
    const seed = runNutritionSeed(database);
    if (seed.applied) console.log('[DB] Nutrition reference seeded', { version: seed.version, rows: seed.upserted });
    console.log('[DB] Database ready');
    db = database;
    return db;
  });

  return initPromise;
}

/**
 * Replace the live database with the SQLite file at `sourcePath`.
 * Closes the current connection, swaps files on disk, re-opens and re-runs
 * schema/migrations/seed so an older backup is upgraded on the way in.
 * Callers must have validated `sourcePath` first (see routes/backup.js).
 */
export function replaceDatabaseFile(sourcePath) {
  if (dbPath === ':memory:') {
    throw new Error('Cannot restore into an in-memory database');
  }
  const { copyFileSync, rmSync } = fsSync;
  if (db) {
    try { db.exec('PRAGMA wal_checkpoint(TRUNCATE);'); } catch { /* best effort */ }
    db.close();
    db = null;
  }
  for (const suffix of ['-wal', '-shm']) {
    try { rmSync(dbPath + suffix, { force: true }); } catch { /* ignore */ }
  }
  copyFileSync(sourcePath, dbPath);

  const database = new DatabaseSync(dbPath);
  configurePragmas(database);
  applySchema(database);
  runV2Migration(database);
  runNutritionSeed(database);
  db = database;
  initPromise = Promise.resolve(db);
  return db;
}

export { applySchema, dbPath };
export default db;
