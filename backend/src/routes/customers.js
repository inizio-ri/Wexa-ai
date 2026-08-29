import { Router } from 'express';
import { read } from '../db/driver.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { toGraph } from '../db/serialize.js';
import {
  SEARCH_CUSTOMERS,
  CUSTOMER_DETAIL,
  DIRECT_ACCOMPLICES,
  ringSubgraph,
} from '../queries/cypher.js';

const router = Router();

/** GET /api/customers?q=  — search. Empty query returns an empty list. */
router.get(
  '/customers',
  asyncHandler(async (req, res) => {
    const q = (req.query.q || '').toString().trim();
    if (!q) return res.json({ query: '', results: [] });
    const results = await read(SEARCH_CUSTOMERS, { q });
    res.json({ query: q, results });
  })
);

/** GET /api/customers/:id  — full profile. */
router.get(
  '/customers/:id',
  asyncHandler(async (req, res) => {
    const rows = await read(CUSTOMER_DETAIL, { id: req.params.id });
    if (rows.length === 0) {
      return res.status(404).json({ error: 'not_found', message: 'No such customer.' });
    }
    const row = rows[0];
    const customer = row.customer?.properties ?? {};
    const clean = (arr) => (arr || []).filter((x) => x && x.id);
    res.json({
      customer,
      email: row.email,
      phone: row.phone,
      address: row.address,
      devices: clean(row.devices),
      cards: clean(row.cards),
      bankAccounts: clean(row.bankAccounts),
      loans: clean(row.loans),
    });
  })
);

/** GET /api/customers/:id/accomplices  — 2-hop shared-identifier neighbours. */
router.get(
  '/customers/:id/accomplices',
  asyncHandler(async (req, res) => {
    const rows = await read(DIRECT_ACCOMPLICES, { id: req.params.id });
    res.json({ accomplices: rows });
  })
);

/**
 * GET /api/customers/:id/network?depth=N  — the variable-length ring subgraph
 * around a customer, as { nodes, edges } for the graph view.
 */
router.get(
  '/customers/:id/network',
  asyncHandler(async (req, res) => {
    const depth = Number(req.query.depth) || 4;
    const rows = await read(ringSubgraph(depth), { id: req.params.id });
    const row = rows[0] || { nodes: [], relationships: [] };
    const graph = toGraph(row.nodes, row.relationships);

    // A lone customer with no strong links returns an empty traversal — still
    // show them as a single node so the UI isn't blank.
    if (graph.nodes.length === 0) {
      const detail = await read(CUSTOMER_DETAIL, { id: req.params.id });
      if (detail.length && detail[0].customer) {
        const c = detail[0].customer;
        graph.nodes.push({
          id: c.elementId,
          kind: 'Customer',
          labels: c.labels,
          caption: c.properties.name || c.properties.id,
          properties: c.properties,
        });
      }
    }
    res.json({ seedId: req.params.id, depth, ...graph });
  })
);

export default router;
