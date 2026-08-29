import { Router } from 'express';
import { verifyConnectivity } from '../db/driver.js';

const router = Router();

/**
 * Liveness + database connectivity. Always returns 200 for the process itself;
 * `db.ok` tells the client whether CognoDB is reachable so the UI can show a
 * clear banner instead of failing silently.
 */
router.get('/health', async (req, res) => {
  const db = await verifyConnectivity();
  res.status(200).json({ status: 'ok', db });
});

export default router;
