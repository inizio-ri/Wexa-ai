import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAsync } from '../lib/useAsync.js';
import { money, number } from '../lib/format.js';
import { Loading, ErrorState, EmptyState, RiskBadge } from '../components/ui.jsx';

export default function Rings() {
  const navigate = useNavigate();
  const { data, loading, error, reload } = useAsync(() => api.rings(), []);

  return (
    <>
      <div className="page-head">
        <h1>Detected rings</h1>
        <p>
          Each ring is a connected component of accounts joined by shared strong
          identifiers, scored by size, how many identifiers they reuse, how much
          they’ve borrowed and how many are already flagged.
        </p>
      </div>

      {loading ? (
        <div className="card"><Loading label="Detecting rings…" /></div>
      ) : error ? (
        <div className="card"><ErrorState error={error} onRetry={reload} /></div>
      ) : data.rings.length === 0 ? (
        <div className="card">
          <EmptyState title="No rings detected" message="No accounts currently share a strong identifier." />
        </div>
      ) : (
        <>
          <div className="grid cols-3" style={{ marginBottom: 20 }}>
            <div className="card stat">
              <div className="label">Rings</div>
              <div className="value">{number(data.totalRings)}</div>
            </div>
            <div className="card stat">
              <div className="label">Accounts in rings</div>
              <div className="value">{number(data.rings.reduce((s, r) => s + r.size, 0))}</div>
            </div>
            <div className="card stat">
              <div className="label">Total ring exposure</div>
              <div className="value risk">{money(data.rings.reduce((s, r) => s + r.exposure, 0))}</div>
            </div>
          </div>

          <div className="card card-pad">
            <table>
              <thead>
                <tr>
                  <th>Ring</th>
                  <th>Accounts</th>
                  <th>Shared IDs</th>
                  <th>Signals</th>
                  <th>Exposure</th>
                  <th>Flagged</th>
                  <th>Score</th>
                  <th>Risk</th>
                </tr>
              </thead>
              <tbody>
                {data.rings.map((r) => (
                  <tr key={r.id} className="clickable" onClick={() => navigate(`/investigate/${r.members[0]}`)}>
                    <td className="mono">{r.id}</td>
                    <td>{r.size}</td>
                    <td>{r.sharedIdentifiers}</td>
                    <td>
                      <div className="tag-list">
                        {Object.entries(r.sharedTypeCounts).map(([t, n]) => (
                          <span className="pill" key={t}>{t} ×{n}</span>
                        ))}
                      </div>
                    </td>
                    <td>{money(r.exposure)}</td>
                    <td>{r.flagged}/{r.size}</td>
                    <td><strong>{r.score}</strong></td>
                    <td><RiskBadge level={r.level} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="faint mt" style={{ fontSize: 12.5 }}>
            Tip: click any ring to open its network in the investigator.
          </div>
        </>
      )}
    </>
  );
}
