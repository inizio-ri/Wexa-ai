/**
 * Thin API client. Every call goes through `request`, which normalises errors
 * into a single ApiError shape so components can render one consistent error
 * state (including the "database unavailable" case the backend returns as 503).
 */
const BASE = '/api';

export class ApiError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request(path, { signal } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${path}`, { signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError('Could not reach the Ariadne API. Is the server running?', {
      code: 'network',
    });
  }
  let body = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON response */
  }
  if (!res.ok) {
    throw new ApiError(body?.message || `Request failed (${res.status}).`, {
      status: res.status,
      code: body?.error,
    });
  }
  return body;
}

export const api = {
  health: () => request('/health'),
  stats: () => request('/stats'),
  hubs: (min = 3) => request(`/hubs?min=${encodeURIComponent(min)}`),
  rings: () => request('/rings'),
  search: (q, opts) => request(`/customers?q=${encodeURIComponent(q)}`, opts),
  customer: (id) => request(`/customers/${encodeURIComponent(id)}`),
  accomplices: (id) => request(`/customers/${encodeURIComponent(id)}/accomplices`),
  network: (id, depth = 4) =>
    request(`/customers/${encodeURIComponent(id)}/network?depth=${depth}`),
  path: (from, to) =>
    request(`/path?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
};
