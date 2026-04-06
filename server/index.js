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
const PORT = process.env.PORT || 3000;

const app = express();
app.use(cors());
app.use(express.json({ limit: '20mb' }));

// Initialize database before handling requests
await initDb();

// API routes
app.use('/api/pantry', pantryRoutes);
app.use('/api/recipes', recipeRoutes);
app.use('/api/generate', generateRoutes);
app.use('/api/external', externalRecipeRoutes);
app.use('/api/shopping', shoppingRoutes);
app.use('/api/preferences', preferencesRoutes);
app.use('/api/vision', visionRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '0.1.0' });
});

// Serve static React build in production
const clientBuild = join(process.cwd(), 'client', 'dist');
if (existsSync(clientBuild)) {
  app.use(express.static(clientBuild));
  app.get('*', (req, res) => {
    res.sendFile(join(clientBuild, 'index.html'));
  });
}

function startServer(port, retries = 3) {
  const server = app.listen(port, () => {
    console.log(`PantryChef server running at http://localhost:${port}`);
    console.log(`API: http://localhost:${port}/api`);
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
