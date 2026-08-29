/**
 * Centralised configuration.
 *
 * All secrets and environment-specific values live here so the rest of the
 * codebase never reads `process.env` directly. The `.env` file is loaded from
 * the project root (one level above /backend) so a single file configures both
 * the API and the seed script.
 */
import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// backend/src -> backend -> project root
const rootEnv = path.resolve(__dirname, '..', '..', '.env');
dotenv.config({ path: rootEnv });
// Also fall back to a conventional backend/.env or process env (e.g. on hosts
// like Render where variables are injected directly).
dotenv.config();

function required(name) {
  const value = process.env[name];
  if (!value || value.trim() === '' || value.includes('<your')) {
    throw new Error(
      `Missing required environment variable "${name}". ` +
        `Copy .env.example to .env and fill in your CognoDB connection details.`
    );
  }
  return value.trim();
}

function optional(name, fallback) {
  const value = process.env[name];
  return value && value.trim() !== '' ? value.trim() : fallback;
}

export const config = {
  neo4j: {
    uri: required('NEO4J_URI'),
    user: required('NEO4J_USER'),
    password: required('NEO4J_PASSWORD'),
    database: optional('NEO4J_DATABASE', 'neo4j'),
  },
  server: {
    port: Number(optional('PORT', '4000')),
    corsOrigin: optional('CORS_ORIGIN', 'http://localhost:5173')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  },
  seed: {
    customers: Number(optional('SEED_CUSTOMERS', '1800')),
    rings: Number(optional('SEED_RINGS', '14')),
  },
};
