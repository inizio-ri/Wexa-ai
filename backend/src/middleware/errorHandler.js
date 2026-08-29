import { describeDriverError } from '../db/driver.js';

/** Wrap an async route handler so thrown errors reach Express's error chain. */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Central error handler. Turns database/driver failures into a clean 503 with
 * a human-readable message instead of leaking a stack trace, and everything
 * else into a 500. This is what makes the API degrade gracefully when CognoDB
 * is unreachable.
 */
// eslint-disable-next-line no-unused-vars -- Express needs the 4-arg signature.
export function errorHandler(err, req, res, next) {
  const code = err?.code || '';
  const isDbError =
    code.startsWith('Neo4j') ||
    code.startsWith('ServiceUnavailable') ||
    code.startsWith('SessionExpired') ||
    /ServiceUnavailable|SessionExpired|Routing|ECONNREFUSED|ENOTFOUND/.test(
      code + ' ' + (err?.message || '')
    );

  if (isDbError) {
    return res.status(503).json({
      error: 'database_unavailable',
      message: describeDriverError(err),
    });
  }

  console.error('[api] unhandled error:', err);
  res.status(500).json({
    error: 'internal_error',
    message: 'Something went wrong handling the request.',
  });
}
