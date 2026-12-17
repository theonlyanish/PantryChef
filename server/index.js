/**
 * PantryChef API Server
 * Node.js + Express - local server for desktop & web access
 */
import 'dotenv/config';
import express from 'express';
import { existsSync } from 'fs';
import { join } from 'path';
import cors from 'cors';
import { initDb } from './db/index.js';
import pantryRoutes from './routes/pantry.js';
import recipeRoutes from './routes/recipes.js';
import generateRoutes from './routes/generate.js';
import externalRecipeRoutes from './routes/external_recipes.js';
import shoppingRoutes from './routes/shopping.js';
import preferencesRoutes from './routes/preferences.js';
import visionRoutes from './routes/vision.js';
import nutritionRoutes from './routes/nutrition.js';
import backupRoutes from './routes/backup.js';
import planRoutes from './routes/plan.js';
import cookRoutes from './routes/cook.js';
import { apiTokenMiddleware } from './lib/auth.js';
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';

const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));

// Initialize database before handling requests
await initDb();

// Optional token auth for all API routes (no-op when API_TOKEN is unset)
app.use('/api', apiTokenMiddleware);

// API routes
app.use('/api/recipes', cookRoutes);
app.use('/api/pantry', pantryRoutes);
app.use('/api/recipes', recipeRoutes);
app.use('/api/generate', generateRoutes);
app.use('/api/external', externalRecipeRoutes);
app.use('/api/shopping', shoppingRoutes);
app.use('/api/preferences', preferencesRoutes);
app.use('/api/vision', visionRoutes);
app.use('/api/nutrition', nutritionRoutes);
app.use('/api/backup/restore', express.raw({ type: '*/*', limit: '500mb' }));
app.use('/api/backup', backupRoutes);
app.use('/api/plan', planRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '0.1.0' });
});

// Unknown API paths return 404 JSON, never the SPA shell
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Serve static React build in production. The packaged desktop app points
// PANTRY_CLIENT_DIST at the copy bundled in its resources folder.
const clientBuild = process.env.PANTRY_CLIENT_DIST || join(process.cwd(), 'client', 'dist');
if (existsSync(clientBuild)) {
  app.use(express.static(clientBuild));
  app.get('*', (req, res) => {
    res.sendFile(join(clientBuild, 'index.html'));
  });
}

function startServer(port, retries = 3) {
  const server = app.listen(port, HOST, () => {
    console.log(`PantryChef server running at http://${HOST}:${port}`);
    console.log(`API: http://${HOST}:${port}/api`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && retries > 0) {
      const next = port + 1;
      console.warn(`Port ${port} in use, trying ${next}...`);
      server.close();
      startServer(next, retries - 1);
    } else {
      console.error('Server failed to start:', err.message);
      process.exit(1);
    }
  });
}

startServer(Number(PORT));
