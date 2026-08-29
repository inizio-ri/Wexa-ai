export const money = (n) =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0,
  }).format(Number(n) || 0);

export const number = (n) => new Intl.NumberFormat('en-GB').format(Number(n) || 0);

export const RISK_COLORS = {
  critical: '#ef4444',
  high: '#f97316',
  elevated: '#f2b34b',
  watch: '#5b8def',
};

export const statusLabel = (s) =>
  ({ active: 'Active', flagged: 'Flagged', blocked: 'Blocked' }[s] || s);

// Colours used both in the graph and in legends/badges, keyed by node label.
export const KIND_COLORS = {
  Customer: '#5b8def',
  CustomerFlagged: '#f2b34b',
  CustomerBlocked: '#ef4444',
  Device: '#a78bfa',
  Card: '#3fd6c2',
  BankAccount: '#f472b6',
  Phone: '#4ade80',
  Email: '#94a3b8',
  Address: '#fb923c',
  Ip: '#64748b',
  Loan: '#fbbf24',
};

export function customerColor(status) {
  if (status === 'flagged') return KIND_COLORS.CustomerFlagged;
  if (status === 'blocked') return KIND_COLORS.CustomerBlocked;
  return KIND_COLORS.Customer;
}
