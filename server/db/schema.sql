-- PantryChef SQLite Schema (PRD v2 Phase 2 Core Loop)

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS food_item (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  canonical_name TEXT NOT NULL,
  category TEXT,
  default_unit_ucum TEXT,
  tier TEXT NOT NULL DEFAULT 'staple' CHECK (tier IN ('staple', 'fridge', 'occasional', 'rare')),
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_food_item_canonical_name ON food_item(canonical_name);
CREATE INDEX IF NOT EXISTS idx_food_item_tier ON food_item(tier);

CREATE TABLE IF NOT EXISTS inventory_batch (
  id TEXT PRIMARY KEY,
  food_item_id TEXT NOT NULL REFERENCES food_item(id) ON DELETE CASCADE,
  location TEXT NOT NULL CHECK (location IN ('pantry', 'fridge', 'freezer')),
  sub_location TEXT,
  quantity REAL NOT NULL DEFAULT 1,
  unit_ucum TEXT NOT NULL DEFAULT '{count}',
  state TEXT NOT NULL DEFAULT 'unopened' CHECK (state IN ('unopened', 'opened', 'cooked', 'leftover')),
  purchase_date TEXT,
  expiry_date TEXT,
  expiry_confidence INTEGER NOT NULL DEFAULT 100,
  last_purchased_date TEXT,
  source TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_inventory_batch_food_item ON inventory_batch(food_item_id);
CREATE INDEX IF NOT EXISTS idx_inventory_batch_location ON inventory_batch(location);
CREATE INDEX IF NOT EXISTS idx_inventory_batch_expiry ON inventory_batch(expiry_date);
CREATE INDEX IF NOT EXISTS idx_inventory_batch_archived ON inventory_batch(archived);

CREATE TABLE IF NOT EXISTS recipe (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  source_url TEXT,
  servings REAL,
  yield_text TEXT,
  prep_time_seconds INTEGER,
  cook_time_seconds INTEGER,
  total_time_seconds INTEGER,
  difficulty TEXT CHECK (difficulty IN ('easy', 'medium', 'hard')),
  notes TEXT,
  ai_generated INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_recipe_updated_at ON recipe(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_recipe_is_favorite ON recipe(is_favorite);

CREATE TABLE IF NOT EXISTS recipe_ingredient (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipe(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  raw_text TEXT NOT NULL,
  food_item_id TEXT REFERENCES food_item(id),
  quantity REAL,
  unit_ucum TEXT,
  optional INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_recipe_ingredient_recipe ON recipe_ingredient(recipe_id, position);
CREATE INDEX IF NOT EXISTS idx_recipe_ingredient_food ON recipe_ingredient(food_item_id);

CREATE TABLE IF NOT EXISTS recipe_step (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipe(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  text TEXT NOT NULL,
  timer_seconds INTEGER
);

CREATE INDEX IF NOT EXISTS idx_recipe_step_recipe ON recipe_step(recipe_id, position);

CREATE TABLE IF NOT EXISTS tag (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tag_type TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tag_name_type ON tag(name, tag_type);

CREATE TABLE IF NOT EXISTS recipe_tag (
  recipe_id TEXT NOT NULL REFERENCES recipe(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tag(id) ON DELETE CASCADE,
  PRIMARY KEY (recipe_id, tag_id)
);

CREATE TABLE IF NOT EXISTS cook_log (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES recipe(id) ON DELETE CASCADE,
  cooked_at TEXT NOT NULL,
  rating INTEGER CHECK (rating >= 1 AND rating <= 5),
  notes TEXT,
  servings_made REAL
);

CREATE INDEX IF NOT EXISTS idx_cook_log_recipe ON cook_log(recipe_id, cooked_at DESC);

CREATE TABLE IF NOT EXISTS substitution (
  id TEXT PRIMARY KEY,
  from_food_item_id TEXT NOT NULL REFERENCES food_item(id),
  to_food_item_id TEXT NOT NULL REFERENCES food_item(id),
  ratio_num REAL,
  ratio_den REAL,
  notes TEXT,
  diet_constraints_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_substitution_from_food ON substitution(from_food_item_id);

CREATE TABLE IF NOT EXISTS legacy_id_map (
  entity TEXT NOT NULL,
  legacy_id INTEGER NOT NULL,
  new_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (entity, legacy_id)
);

-- Shopping list for grocery run optimizer
CREATE TABLE IF NOT EXISTS shopping_item (
  id TEXT PRIMARY KEY,
  food_item_id TEXT REFERENCES food_item(id),
  name TEXT NOT NULL,
  quantity REAL,
  unit_ucum TEXT DEFAULT '{count}',
  store_section TEXT NOT NULL DEFAULT 'other' CHECK (store_section IN ('produce', 'dairy', 'meat', 'pantry', 'frozen', 'bakery', 'beverages', 'other')),
  checked INTEGER NOT NULL DEFAULT 0,
  recipe_id TEXT REFERENCES recipe(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_shopping_item_section ON shopping_item(store_section);
CREATE INDEX IF NOT EXISTS idx_shopping_item_checked ON shopping_item(checked);

-- User preferences for "more like this" / "never suggest X"
CREATE TABLE IF NOT EXISTS user_preference (
  id TEXT PRIMARY KEY,
  preference_type TEXT NOT NULL CHECK (preference_type IN ('like_recipe', 'dislike_recipe', 'like_tag', 'dislike_tag', 'exclude_ingredient', 'prefer_ingredient')),
  target_id TEXT,
  target_name TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_user_preference_type ON user_preference(preference_type);

CREATE VIRTUAL TABLE IF NOT EXISTS recipe_fts USING fts5(
  recipe_id UNINDEXED,
  title,
  notes,
  ingredients_text,
  tokenize = 'unicode61'
);

CREATE TRIGGER IF NOT EXISTS trg_recipe_fts_insert
AFTER INSERT ON recipe
BEGIN
  INSERT INTO recipe_fts (recipe_id, title, notes, ingredients_text)
  VALUES (
    NEW.id,
    COALESCE(NEW.title, ''),
    COALESCE(NEW.notes, ''),
    COALESCE((SELECT group_concat(raw_text, ' ') FROM recipe_ingredient WHERE recipe_id = NEW.id), '')
  );
END;

CREATE TRIGGER IF NOT EXISTS trg_recipe_fts_update
AFTER UPDATE ON recipe
BEGIN
  UPDATE recipe_fts
  SET title = COALESCE(NEW.title, ''),
      notes = COALESCE(NEW.notes, '')
  WHERE recipe_id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_recipe_fts_delete
AFTER DELETE ON recipe
BEGIN
  DELETE FROM recipe_fts WHERE recipe_id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_recipe_ingredient_fts_insert
AFTER INSERT ON recipe_ingredient
BEGIN
  UPDATE recipe_fts
  SET ingredients_text = COALESCE((SELECT group_concat(raw_text, ' ') FROM recipe_ingredient WHERE recipe_id = NEW.recipe_id), '')
  WHERE recipe_id = NEW.recipe_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_recipe_ingredient_fts_update
AFTER UPDATE ON recipe_ingredient
BEGIN
  UPDATE recipe_fts
  SET ingredients_text = COALESCE((SELECT group_concat(raw_text, ' ') FROM recipe_ingredient WHERE recipe_id = NEW.recipe_id), '')
  WHERE recipe_id = NEW.recipe_id;
  UPDATE recipe_fts
  SET ingredients_text = COALESCE((SELECT group_concat(raw_text, ' ') FROM recipe_ingredient WHERE recipe_id = OLD.recipe_id), '')
  WHERE recipe_id = OLD.recipe_id;
END;

CREATE TRIGGER IF NOT EXISTS trg_recipe_ingredient_fts_delete
AFTER DELETE ON recipe_ingredient
BEGIN
  UPDATE recipe_fts
  SET ingredients_text = COALESCE((SELECT group_concat(raw_text, ' ') FROM recipe_ingredient WHERE recipe_id = OLD.recipe_id), '')
  WHERE recipe_id = OLD.recipe_id;
END;

-- ---------------------------------------------------------------------------
-- Nutrition (per 100 g of edible portion)
-- nutrition_ref is seeded reference data keyed by name + aliases.
-- food_item_nutrition holds a resolved link and/or per-item user overrides.
-- Recipe macros are never stored; they are computed from ingredients.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS nutrition_ref (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  aliases_json TEXT NOT NULL DEFAULT '[]',
  kcal REAL NOT NULL DEFAULT 0,
  protein_g REAL NOT NULL DEFAULT 0,
  carbs_g REAL NOT NULL DEFAULT 0,
  fat_g REAL NOT NULL DEFAULT 0,
  fibre_g REAL NOT NULL DEFAULT 0,
  grams_per_count REAL,
  grams_per_ml REAL,
  source TEXT NOT NULL DEFAULT 'seed',
  seed_version INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_nutrition_ref_name ON nutrition_ref(name);

CREATE TABLE IF NOT EXISTS nutrition_alias (
  alias TEXT PRIMARY KEY,
  nutrition_ref_id TEXT NOT NULL REFERENCES nutrition_ref(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS food_item_nutrition (
  food_item_id TEXT PRIMARY KEY REFERENCES food_item(id) ON DELETE CASCADE,
  nutrition_ref_id TEXT REFERENCES nutrition_ref(id) ON DELETE SET NULL,
  kcal REAL,
  protein_g REAL,
  carbs_g REAL,
  fat_g REAL,
  fibre_g REAL,
  grams_per_count REAL,
  grams_per_ml REAL,
  source TEXT NOT NULL DEFAULT 'user' CHECK (source IN ('user', 'label_scan', 'ai_estimate', 'seed')),
  confidence REAL NOT NULL DEFAULT 1.0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------------------------------------------------------------------------
-- Weekly meal plan: one row per planned meal. Servings is how many portions
-- will be cooked; nutrition totals assume the user eats one serving.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS meal_plan_entry (
  id TEXT PRIMARY KEY,
  plan_date TEXT NOT NULL,                 -- YYYY-MM-DD
  slot TEXT NOT NULL DEFAULT 'dinner' CHECK (slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id TEXT NOT NULL REFERENCES recipe(id) ON DELETE CASCADE,
  servings REAL,
  notes TEXT,
  cooked_log_id TEXT REFERENCES cook_log(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_meal_plan_date ON meal_plan_entry(plan_date, slot);
