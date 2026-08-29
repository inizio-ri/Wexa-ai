import { statusLabel } from '../lib/format.js';

/* A couple of inline icons so we don't pull in an icon library. */
export function Icon({ name, className = 'ico' }) {
  const paths = {
    dashboard: 'M3 3h8v8H3zM13 3h8v5h-8zM13 10h8v11h-8zM3 13h8v8H3z',
    search: 'M11 4a7 7 0 1 0 4.9 12l4.3 4.3 1.4-1.4-4.3-4.3A7 7 0 0 0 11 4zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10z',
    rings: 'M8 3a5 5 0 1 0 0 10A5 5 0 0 0 8 3zm8 8a5 5 0 1 0 0 10 5 5 0 0 0 0-10z',
    path: 'M5 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zm14 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM7 7c6 0 4 10 10 10',
    alert: 'M12 2 1 21h22L12 2zm0 6 6 11H6l6-11zm-1 4h2v4h-2zm0 5h2v2h-2z',
    inbox: 'M4 4h16v9h-5a3 3 0 0 1-6 0H4V4zm0 11h4a5 5 0 0 0 8 0h4v5H4v-5z',
  };
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={paths[name] || paths.dashboard} />
    </svg>
  );
}

export function Spinner() {
  return <div className="spinner" role="status" aria-label="Loading" />;
}

export function Loading({ label = 'Loading…' }) {
  return (
    <div className="state">
      <Spinner />
      <p>{label}</p>
    </div>
  );
}

export function EmptyState({ title = 'Nothing here yet', message, action }) {
  return (
    <div className="state">
      <Icon name="inbox" className="icon" />
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const dbDown = error?.code === 'database_unavailable' || error?.status === 503;
  return (
    <div className="state">
      <Icon name="alert" className="icon" />
      <h3>{dbDown ? 'Database unavailable' : 'Something went wrong'}</h3>
      <p>{error?.message || 'Please try again.'}</p>
      {onRetry && (
        <button className="btn sm mt" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function StatusBadge({ status }) {
  return (
    <span className={`badge ${status}`}>
      <span className="dot" style={{ background: 'currentColor' }} />
      {statusLabel(status)}
    </span>
  );
}

export function RiskBadge({ level }) {
  return <span className={`badge ${level}`}>{level}</span>;
}
