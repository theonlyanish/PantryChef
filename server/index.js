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
const PORT = process.env.PORT || 3000;

const app = express();
app.use(cors());
app.use(express.json());

// Initialize database before handling requests
await initDb();

// API routes
app.use('/api/pantry', pantryRoutes);
app.use('/api/recipes', recipeRoutes);
app.use('/api/generate', generateRoutes);
app.use('/api/external', externalRecipeRoutes);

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

app.listen(PORT, () => {
  console.log(`PantryChef server running at http://localhost:${PORT}`);
  console.log(`API: http://localhost:${PORT}/api`);
});
