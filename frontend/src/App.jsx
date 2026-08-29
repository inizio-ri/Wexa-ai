import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import { Icon } from './components/ui.jsx';
import { api } from './lib/api.js';
import Dashboard from './pages/Dashboard.jsx';
import Investigate from './pages/Investigate.jsx';
import Rings from './pages/Rings.jsx';
import PathFinder from './pages/PathFinder.jsx';

function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <g stroke="#3fd6c2" strokeWidth="1.6" fill="none">
          <line x1="9" y1="10" x2="16" y2="16" />
          <line x1="23" y1="9" x2="16" y2="16" />
          <line x1="16" y1="16" x2="11" y2="24" />
          <line x1="16" y1="16" x2="23" y2="23" />
        </g>
        <g fill="#e7ecf3">
          <circle cx="9" cy="10" r="2.4" />
          <circle cx="23" cy="9" r="2.4" />
          <circle cx="11" cy="24" r="2.4" />
          <circle cx="23" cy="23" r="2.4" />
        </g>
        <circle cx="16" cy="16" r="3.2" fill="#f2b34b" />
      </svg>
      <div>
        <div className="brand-name">Ariadne</div>
        <div className="brand-sub">Fraud Graph</div>
      </div>
    </div>
  );
}

const NAV = [
  { to: '/', icon: 'dashboard', label: 'Dashboard', end: true },
  { to: '/investigate', icon: 'search', label: 'Investigate' },
  { to: '/rings', icon: 'rings', label: 'Rings' },
  { to: '/path', icon: 'path', label: 'Connection finder' },
];

export default function App() {
  const [dbDown, setDbDown] = useState(null); // null = unknown, else message | false
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const h = await api.health();
        if (active) setDbDown(h.db?.ok ? false : h.db?.error || 'Database unreachable.');
      } catch (e) {
        if (active) setDbDown(e.message);
      }
    };
    check();
    const t = setInterval(check, 15000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);

  const openCustomer = (id) => navigate(`/investigate/${encodeURIComponent(id)}`);

  return (
    <div className="app">
      <aside className="sidebar">
        <Brand />
        {NAV.map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.end}
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <Icon name={n.icon} />
            {n.label}
          </NavLink>
        ))}
        <div className="sidebar-foot">
          Ariadne follows shared identifiers — devices, cards, bank accounts and
          phones — through a graph to reveal fraud rings that look invisible one
          account at a time.
        </div>
      </aside>

      <main className="main">
        {dbDown && (
          <div className="banner">
            <Icon name="alert" className="ico" />
            <div>
              <strong>Database unavailable.</strong> {dbDown} — data below may be
              stale or missing.
            </div>
          </div>
        )}

        <Routes>
          <Route path="/" element={<Dashboard onOpenCustomer={openCustomer} />} />
          <Route path="/investigate" element={<Investigate onOpenCustomer={openCustomer} />} />
          <Route path="/investigate/:id" element={<Investigate onOpenCustomer={openCustomer} />} />
          <Route path="/rings" element={<Rings onOpenCustomer={openCustomer} />} />
          <Route path="/path" element={<PathFinder onOpenCustomer={openCustomer} />} />
        </Routes>
      </main>
    </div>
  );
}
