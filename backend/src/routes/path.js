import { Router } from 'express';
import { read } from '../db/driver.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { toGraph } from '../db/serialize.js';
import { SHORTEST_LINK } from '../queries/cypher.js';

const router = Router();

/**
 * GET /api/path?from=C1&to=C2 — the shortest chain of shared identifiers that
 * connects two customers, as a { nodes, edges } graph plus the hop count.
 */
router.get(
  '/path',
  asyncHandler(async (req, res) => {
    const from = (req.query.from || '').toString().trim();
    const to = (req.query.to || '').toString().trim();
    if (!from || !to) {
      return res
        .status(400)
        .json({ error: 'bad_request', message: 'Provide both "from" and "to" customer ids.' });
    }
    if (from === to) {
      return res
        .status(400)
        .json({ error: 'bad_request', message: 'Pick two different customers.' });
    }

    const rows = await read(SHORTEST_LINK, { from, to });
    if (rows.length === 0) {
      return res.json({ from, to, connected: false, hops: null, nodes: [], edges: [] });
    }
    const row = rows[0];
    const graph = toGraph(row.nodes, row.relationships);
    res.json({ from, to, connected: true, hops: row.hops, ...graph });
  })
);

export default router;
