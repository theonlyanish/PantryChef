#!/usr/bin/env node
/**
 * Run database migrations
 * Run: npm run db:migrate
 */
import { initDb, dbPath } from './index.js';

await initDb();
console.log('Database migrations complete at:', dbPath);
