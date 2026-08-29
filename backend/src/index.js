/**
 * Ariadne API server.
 *
 * Serves the JSON API under /api and, in production, the built React frontend
 * as static files so the whole app can be hosted as a single web service.
 */
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

import { config } from './config.js';
import { verifyConnectivity, closeDriver } from './db/driver.js';
import { errorHandler } from './middleware/errorHandler.js';

import healthRoutes from './routes/health.js';
import statsRoutes from './routes/stats.js';
import customerRoutes from './routes/customers.js';
import ringRoutes from './routes/rings.js';
import pathRoutes from './routes/path.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.use(express.json());
app.use(
  cors({
    origin(origin, cb) {
      // Allow same-origin / tools with no Origin header, and configured origins.
      if (!origin || config.server.corsOrigin.includes(origin)) return cb(null, true);
      cb(null, false);
    },
  })
);

// Tiny request log — enough to follow along in the terminal, no dependency.
app.use((req, _res, next) => {
  if (req.path.startsWith('/api')) console.log(`[api] ${req.method} ${req.path}`);
  next();
});

// --- API ---
app.use('/api', healthRoutes);
app.use('/api', statsRoutes);
app.use('/api', customerRoutes);
app.use('/api', ringRoutes);
app.use('/api', pathRoutes);

// --- Static frontend (production) ---
const frontendDist = path.resolve(__dirname, '..', '..', 'frontend', 'dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  // SPA fallback: any non-API route serves index.html.
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({
      name: 'Ariadne API',
      message:
        'Frontend build not found. Run `npm run build` to serve the UI here, ' +
        'or use `npm run dev` for the Vite dev server.',
      api: ['/api/health', '/api/stats', '/api/rings', '/api/customers?q=', '/api/path?from=&to='],
    });
  });
}

app.use(errorHandler);

const server = app.listen(config.server.port, async () => {
  console.log(`\n  Ariadne API listening on http://localhost:${config.server.port}`);
  const db = await verifyConnectivity();
  if (db.ok) {
    console.log(`  Connected to CognoDB at ${db.address} (Bolt v${db.version}).\n`);
  } else {
    console.warn(`  WARNING: could not reach the database — ${db.error}`);
    console.warn('  The server is up; API calls will return 503 until the DB is reachable.\n');
  }
});

// --- Graceful shutdown ---
async function shutdown(signal) {
  console.log(`\n${signal} received — shutting down.`);
  server.close(async () => {
    await closeDriver();
    process.exit(0);
  });
  // Failsafe if close hangs.
  setTimeout(() => process.exit(1), 8000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
