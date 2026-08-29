import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAsync } from '../lib/useAsync.js';
import { money } from '../lib/format.js';
import { Loading, ErrorState, EmptyState, StatusBadge } from '../components/ui.jsx';
import GraphView from '../components/GraphView.jsx';

function SearchBox({ onOpen }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    if (!q.trim()) {
      setResults(null);
      return;
    }
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setErr(null);
      try {
        const data = await api.search(q, { signal: ctrl.signal });
        setResults(data.results);
      } catch (e) {
        if (e.name !== 'AbortError') setErr(e);
      } finally {
        setLoading(false);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="card card-pad">
      <div className="field-row">
        <input
          className="input"
          placeholder="Search by name, customer id, email or phone…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoFocus
        />
      </div>
      {loading && <div className="faint mt" style={{ fontSize: 13 }}>Searching…</div>}
      {err && <ErrorState error={err} />}
      {results && !loading && (
        <div className="result-list mt">
          {results.length === 0 ? (
            <div className="faint" style={{ padding: '8px 4px' }}>No customers match “{q}”.</div>
          ) : (
            results.map((r) => (
              <div key={r.id} className="result-item" onClick={() => onOpen(r.id)}>
                <div>
                  <div style={{ fontWeight: 600 }}>{r.name}</div>
                  <div className="meta mono">{r.id} · {r.country}</div>
                </div>
                <StatusBadge status={r.status} />
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function Profile({ id, onOpenCustomer }) {
  const [depth, setDepth] = useState(4);
  const profile = useAsync(() => api.customer(id), [id]);
  const accomplices = useAsync(() => api.accomplices(id), [id]);
  const network = useAsync(() => api.network(id, depth), [id, depth]);

  if (profile.loading) return <div className="card"><Loading label="Loading account…" /></div>;
  if (profile.error) return <div className="card"><ErrorState error={profile.error} onRetry={profile.reload} /></div>;

  const c = profile.data.customer;
  const loans = profile.data.loans || [];
  const totalBorrowed = loans.reduce((s, l) => s + (l.amount || 0), 0);

  return (
    <>
      <div className="grid cols-2" style={{ gridTemplateColumns: '360px 1fr', alignItems: 'start' }}>
        {/* Left: profile + accomplices */}
        <div className="grid">
          <div className="card card-pad">
            <div className="between">
              <div>
                <h3>{c.name}</h3>
                <div className="faint mono" style={{ fontSize: 13 }}>{c.id}</div>
              </div>
              <StatusBadge status={c.status} />
            </div>
            <div className="mt" style={{ display: 'grid', gap: 2 }}>
              <div className="kv"><span className="k">Signed up</span><span className="v">{c.signupDate}</span></div>
              <div className="kv"><span className="k">Country</span><span className="v">{c.country}</span></div>
              <div className="kv"><span className="k">Email</span><span className="v mono">{profile.data.email || '—'}</span></div>
              <div className="kv"><span className="k">Phone</span><span className="v mono">{profile.data.phone || '—'}</span></div>
              <div className="kv"><span className="k">Address</span><span className="v">{profile.data.address ? `${profile.data.address.line}, ${profile.data.address.city}` : '—'}</span></div>
              <div className="kv"><span className="k">Devices</span><span className="v">{profile.data.devices.length}</span></div>
              <div className="kv"><span className="k">Bank accounts</span><span className="v">{profile.data.bankAccounts.length}</span></div>
              <div className="kv"><span className="k">Loans</span><span className="v">{loans.length} · {money(totalBorrowed)}</span></div>
            </div>
          </div>

          <div className="card card-pad">
            <div className="section-title">Directly linked accounts (2 hops)</div>
            {accomplices.loading ? (
              <Loading label="Finding links…" />
            ) : accomplices.error ? (
              <ErrorState error={accomplices.error} onRetry={accomplices.reload} />
            ) : accomplices.data.accomplices.length === 0 ? (
              <EmptyState title="No shared identifiers" message="This account doesn’t share a strong identifier with anyone — a good sign." />
            ) : (
              <div className="result-list">
                {accomplices.data.accomplices.map((a, i) => (
                  <div key={i} className="result-item" onClick={() => onOpenCustomer(a.id)}>
                    <div>
                      <div style={{ fontWeight: 600 }}>{a.name}</div>
                      <div className="meta">
                        shares <span className="pill">{a.sharedType}</span>{' '}
                        <span className="mono">{a.sharedValue}</span>
                      </div>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: network graph */}
        <div className="card card-pad">
          <div className="between" style={{ marginBottom: 12 }}>
            <div>
              <h3>Connection network</h3>
              <div className="faint" style={{ fontSize: 13 }}>
                Everyone reachable from this account through shared strong identifiers.
              </div>
            </div>
            <div className="field-row">
              <span className="faint" style={{ fontSize: 13 }}>Depth</span>
              <select className="select" style={{ width: 90 }} value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
                {[2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{d} hops</option>)}
              </select>
            </div>
          </div>
          {network.loading ? (
            <div className="graph-wrap"><Loading label="Tracing the network…" /></div>
          ) : network.error ? (
            <div className="graph-wrap"><ErrorState error={network.error} onRetry={network.reload} /></div>
          ) : (
            <GraphView data={network.data} seedId={id} onOpenCustomer={onOpenCustomer} />
          )}
        </div>
      </div>
    </>
  );
}

export default function Investigate({ onOpenCustomer }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const open = (cid) => navigate(`/investigate/${encodeURIComponent(cid)}`);

  return (
    <>
      <div className="page-head">
        <h1>Investigate</h1>
        <p>
          Look up an account, then follow its connections. The graph reveals the
          ring an account belongs to — not just the account itself.
        </p>
      </div>

      <div className="grid" style={{ gap: 20 }}>
        <SearchBox onOpen={open} />
        {id ? (
          <Profile id={id} onOpenCustomer={onOpenCustomer || open} />
        ) : (
          <div className="card">
            <EmptyState
              title="Search for an account to begin"
              message="Try a name, or paste a customer id like C000001. Ring members are the most interesting place to start."
            />
          </div>
        )}
      </div>
    </>
  );
}
