/**
 * Idempotent nutrition reference seed.
 *
 * Loads db/seeds/nutrition_seed.json into nutrition_ref + nutrition_alias.
 * Runs on every startup but only does work when the seed file's version is
 * newer than meta['nutrition.seed.version']. Upserts by name, so a user's
 * hand-edited rows with source != 'seed' are left alone.
 */
import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SEED_PATH = join(__dirname, 'seeds', 'nutrition_seed.json');

export function normalizeNutritionKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/\s+/g, ' ');
}

export function loadSeedFile(path = SEED_PATH) {
  const parsed = JSON.parse(readFileSync(path, 'utf8'));
  const cols = parsed.columns;
  const items = parsed.items.map((row) => {
    const obj = {};
    cols.forEach((c, i) => { obj[c] = row[i]; });
    return obj;
  });
  return { version: Number(parsed.version) || 1, items };
}

function getMeta(db, key) {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key);
  return row?.value ?? null;
}

function setMeta(db, key, value) {
  db.prepare(`
    INSERT INTO meta (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(key, value);
}

/**
 * Seed or upgrade nutrition reference data.
 * @returns {{ applied: boolean, version: number, upserted: number }}
 */
export function runNutritionSeed(db, { force = false, seed = null } = {}) {
  const data = seed || loadSeedFile();
  const current = Number(getMeta(db, 'nutrition.seed.version') || 0);
  if (!force && current >= data.version) {
    return { applied: false, version: current, upserted: 0 };
  }

  const selectByName = db.prepare('SELECT id, source FROM nutrition_ref WHERE name = ?');
  const insertRef = db.prepare(`
    INSERT INTO nutrition_ref
      (id, name, aliases_json, kcal, protein_g, carbs_g, fat_g, fibre_g, grams_per_count, grams_per_ml, source, seed_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'seed', ?, datetime('now'), datetime('now'))
  `);
  const updateRef = db.prepare(`
    UPDATE nutrition_ref SET
      aliases_json = ?, kcal = ?, protein_g = ?, carbs_g = ?, fat_g = ?, fibre_g = ?,
      grams_per_count = ?, grams_per_ml = ?, seed_version = ?, updated_at = datetime('now')
    WHERE id = ?
  `);
  const deleteAliases = db.prepare('DELETE FROM nutrition_alias WHERE nutrition_ref_id = ?');
  const insertAlias = db.prepare(`
    INSERT INTO nutrition_alias (alias, nutrition_ref_id) VALUES (?, ?)
    ON CONFLICT(alias) DO UPDATE SET nutrition_ref_id = excluded.nutrition_ref_id
  `);

  let upserted = 0;
  db.exec('BEGIN IMMEDIATE;');
  try {
    for (const item of data.items) {
      const name = normalizeNutritionKey(item.name);
      if (!name) continue;
      const aliases = Array.isArray(item.aliases) ? item.aliases.map(normalizeNutritionKey).filter(Boolean) : [];
      const existing = selectByName.get(name);
      let id;

      if (existing?.id) {
        // Never clobber rows the user has taken ownership of.
        if (existing.source !== 'seed') continue;
        id = existing.id;
        updateRef.run(
          JSON.stringify(aliases), item.kcal, item.protein_g, item.carbs_g, item.fat_g, item.fibre_g,
          item.grams_per_count ?? null, item.grams_per_ml ?? null, data.version, id
        );
      } else {
        id = randomUUID();
        insertRef.run(
          id, name, JSON.stringify(aliases), item.kcal, item.protein_g, item.carbs_g, item.fat_g, item.fibre_g,
          item.grams_per_count ?? null, item.grams_per_ml ?? null, data.version
        );
      }

      deleteAliases.run(id);
      insertAlias.run(name, id);
      for (const alias of aliases) insertAlias.run(alias, id);
      upserted += 1;
    }
    setMeta(db, 'nutrition.seed.version', String(data.version));
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  return { applied: true, version: data.version, upserted };
}
