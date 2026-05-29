import React from 'react';

export default function KPICard({ label, value, unit = '', sub = '', color, accentBorder = false }) {
  return (
    <div className="card card-sm" style={accentBorder ? { borderTopColor: 'var(--accent)', borderTopWidth: 2 } : {}}>
      <div className="stat-label">{label}</div>
      <div className="stat-val" style={color ? { color } : {}}>
        {value ?? '—'}
        {unit && (
          <span style={{ fontSize: '1rem', fontWeight: 500, marginLeft: '0.2rem', color: 'var(--t2)' }}>
            {unit}
          </span>
        )}
      </div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}
