import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAsync } from '../lib/useAsync.js';
import { money, number } from '../lib/format.js';
import { Loading, ErrorState, EmptyState, RiskBadge } from '../components/ui.jsx';

function Stat({ label, value, hint, tone }) {
  return (
    <div className="card stat">
      <div className="label">{label}</div>
      <div className={`value ${tone || ''}`}>{value}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const stats = useAsync(() => api.stats(), []);
  const rings = useAsync(() => api.rings(), []);
  const hubs = useAsync(() => api.hubs(3), []);

  return (
    <>
      <div className="page-head">
        <h1>Fraud overview</h1>
        <p>
          A live view of the lending book. The numbers that matter here aren’t
          about any single account — they’re about how accounts are connected.
        </p>
      </div>

      {stats.loading ? (
        <div className="card"><Loading label="Loading metrics…" /></div>
      ) : stats.error ? (
        <div className="card"><ErrorState error={stats.error} onRetry={stats.reload} /></div>
      ) : (
        <div className="grid cols-4">
          <Stat label="Customers" value={number(stats.data.totalCustomers)} hint="accounts on the platform" />
          <Stat
            label="Flagged / blocked"
            value={number(stats.data.flaggedCustomers)}
            hint="accounts under review"
            tone="risk"
          />
          <Stat
            label="Shared identifiers"
            value={number(stats.data.sharedIdentifiers)}
            hint={`${number(stats.data.accountsOnSharedIds)} accounts reuse one`}
          />
          <Stat
            label="Exposure at risk"
            value={money(stats.data.exposureAtRisk)}
            hint={`${number(stats.data.customersAtRisk)} linked borrowers`}
            tone="danger"
          />
        </div>
      )}

      <div className="grid cols-2 mt-lg">
        {/* Top rings */}
        <div className="card card-pad">
          <div className="between" style={{ marginBottom: 4 }}>
            <h3>Highest-risk rings</h3>
            <button className="btn sm ghost" onClick={() => navigate('/rings')}>
              View all
            </button>
          </div>
          <p className="faint" style={{ marginTop: 0, fontSize: 13 }}>
            Clusters of accounts joined by shared devices, cards, bank accounts or phones.
          </p>
          {rings.loading ? (
            <Loading label="Detecting rings…" />
          ) : rings.error ? (
            <ErrorState error={rings.error} onRetry={rings.reload} />
          ) : rings.data.rings.length === 0 ? (
            <EmptyState title="No rings detected" message="No accounts currently share a strong identifier." />
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Ring</th>
                  <th>Accounts</th>
                  <th>Exposure</th>
                  <th>Risk</th>
                </tr>
              </thead>
              <tbody>
                {rings.data.rings.slice(0, 6).map((r) => (
                  <tr
                    key={r.id}
                    className="clickable"
                    onClick={() => navigate(`/investigate/${r.members[0]}`)}
                  >
                    <td className="mono">{r.id}</td>
                    <td>{r.size}</td>
                    <td>{money(r.exposure)}</td>
                    <td><RiskBadge level={r.level} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Identifier hubs */}
        <div className="card card-pad">
          <h3>Most-reused identifiers</h3>
          <p className="faint" style={{ marginTop: 0, fontSize: 13 }}>
            A single device, card, bank account or phone appearing on many accounts
            is a classic smurfing signal.
          </p>
          {hubs.loading ? (
            <Loading label="Scanning identifiers…" />
          ) : hubs.error ? (
            <ErrorState error={hubs.error} onRetry={hubs.reload} />
          ) : hubs.data.hubs.length === 0 ? (
            <EmptyState title="No reused identifiers" message="Every strong identifier belongs to a single account." />
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Identifier</th>
                  <th>Accounts</th>
                </tr>
              </thead>
              <tbody>
                {hubs.data.hubs.slice(0, 7).map((h, i) => (
                  <tr key={i}>
                    <td><span className="pill">{h.type}</span></td>
                    <td className="mono">{h.value}</td>
                    <td>{h.accounts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </>
  );
}
