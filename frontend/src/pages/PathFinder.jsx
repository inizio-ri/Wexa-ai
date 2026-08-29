import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { EmptyState, ErrorState, Loading } from '../components/ui.jsx';
import GraphView from '../components/GraphView.jsx';

/** A small search-and-pick field that resolves to a single customer. */
function CustomerPicker({ label, value, onChange }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null);
  const [open, setOpen] = useState(false);
  const abortRef = useRef(null);

  useEffect(() => {
    if (!q.trim() || value) {
      setResults(null);
      return;
    }
    const t = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const data = await api.search(q, { signal: ctrl.signal });
        setResults(data.results);
        setOpen(true);
      } catch (e) {
        if (e.name !== 'AbortError') setResults([]);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [q, value]);

  if (value) {
    return (
      <div className="card card-pad" style={{ position: 'relative' }}>
        <div className="section-title">{label}</div>
        <div className="between">
          <div>
            <div style={{ fontWeight: 600 }}>{value.name}</div>
            <div className="faint mono" style={{ fontSize: 13 }}>{value.id}</div>
          </div>
          <button className="btn sm ghost" onClick={() => { onChange(null); setQ(''); }}>Change</button>
        </div>
      </div>
    );
  }

  return (
    <div className="card card-pad" style={{ position: 'relative' }}>
      <div className="section-title">{label}</div>
      <input
        className="input"
        placeholder="Search account…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => results && setOpen(true)}
      />
      {open && results && results.length > 0 && (
        <div className="card" style={{ position: 'absolute', zIndex: 5, left: 20, right: 20, marginTop: 6, maxHeight: 240, overflow: 'auto' }}>
          {results.map((r) => (
            <div key={r.id} className="result-item" onClick={() => { onChange({ id: r.id, name: r.name }); setOpen(false); }}>
              <div style={{ fontWeight: 600 }}>{r.name}</div>
              <div className="meta mono">{r.id}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function PathFinder({ onOpenCustomer }) {
  const [from, setFrom] = useState(null);
  const [to, setTo] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const find = async () => {
    if (!from || !to) return;
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await api.path(from.id, to.id));
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="page-head">
        <h1>Connection finder</h1>
        <p>
          Pick two accounts and Ariadne finds the shortest chain of shared
          identifiers linking them — the kind of “how are these two related?”
          question that means an unbounded number of joins in SQL.
        </p>
      </div>

      <div className="grid cols-3" style={{ gridTemplateColumns: '1fr 1fr auto', alignItems: 'end', gap: 16 }}>
        <CustomerPicker label="From" value={from} onChange={setFrom} />
        <CustomerPicker label="To" value={to} onChange={setTo} />
        <button className="btn primary" style={{ height: 44 }} disabled={!from || !to || loading} onClick={find}>
          Find connection
        </button>
      </div>

      <div className="mt-lg">
        {loading ? (
          <div className="card"><Loading label="Searching for a path…" /></div>
        ) : error ? (
          <div className="card"><ErrorState error={error} onRetry={find} /></div>
        ) : !result ? (
          <div className="card">
            <EmptyState title="No path computed yet" message="Choose two accounts above and press “Find connection”." />
          </div>
        ) : !result.connected ? (
          <div className="card">
            <EmptyState
              title="No connection found"
              message={`${from.name} and ${to.name} aren’t linked within 10 hops of shared identifiers.`}
            />
          </div>
        ) : (
          <div className="card card-pad">
            <div className="between" style={{ marginBottom: 12 }}>
              <h3>
                Connected in {result.hops} hop{result.hops === 1 ? '' : 's'}
              </h3>
              <span className="pill">{result.nodes.length} nodes on the path</span>
            </div>
            <GraphView data={result} onOpenCustomer={onOpenCustomer} />
          </div>
        )}
      </div>
    </>
  );
}
