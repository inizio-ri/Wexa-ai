import { useEffect, useRef, useState } from 'react';
import cytoscape from 'cytoscape';
import fcose from 'cytoscape-fcose';
import { KIND_COLORS, customerColor } from '../lib/format.js';

cytoscape.use(fcose);

const EDGE_LABELS = {
  USED_DEVICE: 'device',
  PAID_WITH: 'card',
  PAYOUT_TO: 'payout',
  HAS_PHONE: 'phone',
  HAS_EMAIL: 'email',
  LIVES_AT: 'address',
  LOGGED_IN_FROM: 'ip',
  APPLIED_FOR: 'loan',
};

function colorFor(node) {
  if (node.kind === 'Customer') return customerColor(node.properties?.status);
  return KIND_COLORS[node.kind] || '#94a3b8';
}

function toElements(data, seedId) {
  const els = [];
  for (const n of data.nodes || []) {
    els.push({
      data: {
        id: n.id,
        kind: n.kind,
        caption: n.caption,
        color: colorFor(n),
        isCustomer: n.kind === 'Customer' ? 1 : 0,
        isSeed: n.properties?.id && n.properties.id === seedId ? 1 : 0,
        props: n.properties || {},
      },
    });
  }
  for (const e of data.edges || []) {
    els.push({
      data: { id: e.id, source: e.source, target: e.target, label: EDGE_LABELS[e.type] || e.type },
    });
  }
  return els;
}

const STYLE = [
  {
    selector: 'node',
    style: {
      'background-color': 'data(color)',
      label: 'data(caption)',
      color: '#c7d2e3',
      'font-size': 9,
      'text-wrap': 'wrap',
      'text-max-width': 90,
      'text-valign': 'bottom',
      'text-margin-y': 4,
      width: 20,
      height: 20,
      'border-width': 0,
    },
  },
  {
    selector: 'node[isCustomer = 1]',
    style: { width: 34, height: 34, 'font-size': 11, color: '#e7ecf3', 'font-weight': 600 },
  },
  {
    selector: 'node[isSeed = 1]',
    style: {
      'border-width': 4,
      'border-color': '#3fd6c2',
      width: 44,
      height: 44,
      'font-size': 12,
    },
  },
  {
    selector: 'edge',
    style: {
      width: 1.4,
      'line-color': '#33405e',
      'curve-style': 'bezier',
      label: 'data(label)',
      'font-size': 7,
      color: '#63708c',
      'text-rotation': 'autorotate',
      'text-background-color': '#0a0e17',
      'text-background-opacity': 0.8,
      'text-background-padding': 2,
    },
  },
  {
    selector: 'node:selected',
    style: { 'border-width': 3, 'border-color': '#e7ecf3' },
  },
  { selector: '.faded', style: { opacity: 0.15 } },
];

export default function GraphView({ data, seedId, onOpenCustomer }) {
  const containerRef = useRef(null);
  const cyRef = useRef(null);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    const cy = cytoscape({
      container: containerRef.current,
      elements: toElements(data, seedId),
      style: STYLE,
      wheelSensitivity: 0.2,
      minZoom: 0.15,
      maxZoom: 3,
    });
    cyRef.current = cy;

    cy.layout({
      name: 'fcose',
      quality: 'default',
      animate: true,
      animationDuration: 600,
      nodeRepulsion: 7000,
      idealEdgeLength: 90,
      padding: 30,
    }).run();

    cy.on('tap', 'node', (evt) => {
      const d = evt.target.data();
      setSelected({ id: d.id, kind: d.kind, caption: d.caption, props: d.props });
      // Highlight neighbourhood.
      cy.elements().addClass('faded');
      evt.target.closedNeighborhood().removeClass('faded');
    });
    cy.on('tap', (evt) => {
      if (evt.target === cy) {
        setSelected(null);
        cy.elements().removeClass('faded');
      }
    });

    return () => cy.destroy();
    // Rebuild whenever the dataset or seed changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, seedId]);

  const fit = () => cyRef.current?.animate({ fit: { padding: 30 }, duration: 300 });
  const relayout = () =>
    cyRef.current
      ?.layout({ name: 'fcose', animate: true, animationDuration: 600, nodeRepulsion: 7000, idealEdgeLength: 90 })
      .run();

  const uniqueKinds = [...new Set((data.nodes || []).map((n) => n.kind))];

  return (
    <div className="graph-wrap">
      <div ref={containerRef} className="cy" />

      <div className="graph-toolbar">
        <button className="btn sm ghost" onClick={fit} title="Fit to screen">
          Fit
        </button>
        <button className="btn sm ghost" onClick={relayout} title="Re-run layout">
          Re-layout
        </button>
      </div>

      {selected && (
        <div className="node-drawer">
          <div className="between" style={{ marginBottom: 8 }}>
            <strong>{selected.kind}</strong>
            <span className="pill">{selected.caption}</span>
          </div>
          {Object.entries(selected.props)
            .filter(([k]) => k !== 'id' || selected.kind === 'Customer')
            .slice(0, 6)
            .map(([k, v]) => (
              <div className="kv" key={k}>
                <span className="k">{k}</span>
                <span className="v mono">{String(v)}</span>
              </div>
            ))}
          {selected.kind === 'Customer' && onOpenCustomer && (
            <button
              className="btn sm primary mt"
              style={{ width: '100%' }}
              onClick={() => onOpenCustomer(selected.props.id)}
            >
              Investigate this account
            </button>
          )}
        </div>
      )}

      <div className="graph-legend">
        {uniqueKinds.map((k) => (
          <span className="legend-item" key={k}>
            <span
              className="legend-dot"
              style={{ background: k === 'Customer' ? KIND_COLORS.Customer : KIND_COLORS[k] || '#94a3b8' }}
            />
            {k}
          </span>
        ))}
        {uniqueKinds.includes('Customer') && (
          <>
            <span className="legend-item">
              <span className="legend-dot" style={{ background: KIND_COLORS.CustomerFlagged }} />
              flagged
            </span>
            <span className="legend-item">
              <span className="legend-dot" style={{ background: KIND_COLORS.CustomerBlocked }} />
              blocked
            </span>
          </>
        )}
      </div>
    </div>
  );
}
