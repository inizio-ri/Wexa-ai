import { Router } from 'express';
import { read } from '../db/driver.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { STATS, EXPOSURE_AT_RISK, IDENTIFIER_HUBS } from '../queries/cypher.js';

const router = Router();

/** Dashboard headline metrics. */
router.get(
  '/stats',
  asyncHandler(async (req, res) => {
    const [stats] = await read(STATS);
    const [risk] = await read(EXPOSURE_AT_RISK);
    res.json({
      totalCustomers: stats?.totalCustomers ?? 0,
      flaggedCustomers: stats?.flaggedCustomers ?? 0,
      totalLoans: stats?.totalLoans ?? 0,
      totalExposure: Math.round(stats?.totalExposure ?? 0),
      sharedIdentifiers: stats?.sharedIdentifiers ?? 0,
      accountsOnSharedIds: stats?.accountsOnSharedIds ?? 0,
      exposureAtRisk: Math.round(risk?.exposureAtRisk ?? 0),
      customersAtRisk: risk?.customersAtRisk ?? 0,
    });
  })
);

/** Identifier hubs (one identifier reused by many accounts). */
router.get(
  '/hubs',
  asyncHandler(async (req, res) => {
    const minAccounts = Math.max(2, Math.min(50, Number(req.query.min) || 2));
    const rows = await read(IDENTIFIER_HUBS, { minAccounts });
    res.json({ hubs: rows });
  })
);

export default router;
