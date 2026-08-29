/**
 * Neo4j / CognoDB driver singleton.
 *
 * The driver is a heavyweight, thread-safe object that manages a connection
 * pool. We create exactly one for the whole process and hand out short-lived
 * sessions per query, which is the pattern the official driver is designed for.
 */
import neo4j from 'neo4j-driver';
import { config } from '../config.js';

let driver = null;

/** Lazily create (once) and return the shared driver. */
export function getDriver() {
  if (driver) return driver;

  driver = neo4j.driver(
    config.neo4j.uri,
    neo4j.auth.basic(config.neo4j.user, config.neo4j.password),
    {
      // Keep the pool comfortably under the c0 free-tier cap of 200 connections.
      maxConnectionPoolSize: 40,
      connectionAcquisitionTimeout: 15_000, // ms
      maxConnectionLifetime: 30 * 60 * 1000, // recycle every 30 min
      disableLosslessIntegers: true, // return JS numbers, not neo4j Integers
    }
  );
  return driver;
}

/**
 * Verify the database is reachable. Returns a small status object rather than
 * throwing, so callers (e.g. the /health route) can degrade gracefully.
 */
export async function verifyConnectivity() {
  try {
    const info = await getDriver().getServerInfo();
    return { ok: true, address: info.address, version: info.protocolVersion };
  } catch (err) {
    return { ok: false, error: describeDriverError(err) };
  }
}

/**
 * Run a parameterised read query and return plain JS records.
 *
 * IMPORTANT: `params` are always passed to the driver separately from the
 * Cypher text — we never string-concatenate user input into a query.
 */
export async function read(cypher, params = {}) {
  const session = getDriver().session({
    database: config.neo4j.database,
    defaultAccessMode: neo4j.session.READ,
  });
  try {
    const result = await session.run(cypher, params);
    return result.records.map((r) => r.toObject());
  } finally {
    await session.close();
  }
}

/** Run a parameterised write query (used by the seed script). */
export async function write(cypher, params = {}) {
  const session = getDriver().session({
    database: config.neo4j.database,
    defaultAccessMode: neo4j.session.WRITE,
  });
  try {
    const result = await session.run(cypher, params);
    return result.records.map((r) => r.toObject());
  } finally {
    await session.close();
  }
}

/** Turn a raw driver error into a short, safe, human-readable string. */
export function describeDriverError(err) {
  const code = err?.code || '';
  if (code.includes('Unauthorized') || code.includes('AuthenticationRate')) {
    return 'Authentication failed — check NEO4J_USER / NEO4J_PASSWORD.';
  }
  if (code.includes('ServiceUnavailable') || code.includes('SessionExpired')) {
    return 'Database is unreachable — check NEO4J_URI and that the instance is running.';
  }
  if (code.includes('Routing')) {
    return 'Could not route to the database — verify the bolt+s:// URI.';
  }
  return err?.message || 'Unknown database error.';
}

/** Close the driver cleanly on shutdown. */
export async function closeDriver() {
  if (driver) {
    await driver.close();
    driver = null;
  }
}
