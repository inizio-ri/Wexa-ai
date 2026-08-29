import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler.js';
import { detectRings } from '../rings.js';

const router = Router();

/**
 * GET /api/rings — every detected ring, scored and sorted worst-first.
 * Detection is cheap on this dataset, so we compute it on demand; a short
 * in-memory cache keeps repeated dashboard loads snappy.
 */
let cache = { at: 0, data: null };
const TTL = 20_000; // ms

router.get(
  '/rings',
  asyncHandler(async (req, res) => {
    const now = Date.now();
    if (!cache.data || now - cache.at > TTL) {
      cache = { at: now, data: await detectRings() };
    }
    res.json(cache.data);
  })
);

export default router;
