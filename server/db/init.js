#!/usr/bin/env node
/**
 * Initialize PantryChef SQLite database and run migrations
 * Run: npm run db:init
 */
import { initDb, dbPath } from './index.js';

await initDb();
console.log('Database initialized and migrated at:', dbPath);
