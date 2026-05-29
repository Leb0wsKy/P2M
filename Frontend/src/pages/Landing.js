import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';

const API = 'http://localhost:5000/api';

const FEATURES = [
  '4G & 5G Analytics', 'DuckDB · Parquet', '30-Day Trends',
  'AI Cell Analysis', 'Congestion Alerts', 'Rush Hour Patterns',
  '33 K+ Cells', 'Real-Time KPIs',
];

export default function Landing() {
  const navigate = useNavigate();
  const [kpis, setKpis] = useState(null);

  useEffect(() => {
    axios.get(`${API}/kpis`).then(r => setKpis(r.data)).catch(() => {});
  }, []);

  const stats = kpis
    ? [
        { val: kpis.total_cells?.toLocaleString(), label: 'Monitored Cells' },
        { val: `${kpis.avg_health_score}`, unit: '/100', label: 'Avg Health Score', color: 'var(--green)' },
        { val: kpis.total_alerts?.toLocaleString(), label: 'Active Alerts', color: 'var(--yellow)' },
        { val: `${((kpis.total_traffic_gb || 0) / 1e6).toFixed(1)}`, unit: ' PB', label: 'Total Traffic' },
      ]
    : [];

  return (
    <div style={{
      minHeight: '100vh',
      background: 'radial-gradient(ellipse at 25% 15%, #0c2a4a 0%, var(--bg-page) 55%)',
      display: 'flex', flexDirection: 'column', alignItems: 'center',
      justifyContent: 'center', padding: '2rem', textAlign: 'center',
    }}>
      {/* Eyebrow */}
      <div style={{ fontSize: '0.7rem', letterSpacing: '0.22em', color: 'var(--accent)', textTransform: 'uppercase', fontWeight: 700, marginBottom: '1rem' }}>
        Telecom · Analytics · Platform
      </div>

      {/* Headline */}
      <h1 style={{ fontSize: 'clamp(2.5rem, 6vw, 4.5rem)', fontWeight: 900, lineHeight: 1.05, marginBottom: '1.25rem', letterSpacing: '-0.02em', maxWidth: 700 }}>
        P2M Network<br />
        <span style={{ color: 'var(--accent)' }}>Intelligence</span>
      </h1>

      <p style={{ maxWidth: 540, color: 'var(--t2)', fontSize: '1rem', lineHeight: 1.75, marginBottom: '2.5rem' }}>
        Real-time 4G &amp; 5G network analytics across{' '}
        <strong style={{ color: 'var(--t1)' }}>
          {kpis ? kpis.total_cells?.toLocaleString() : '33 000+'}
        </strong>{' '}
        cells. 30-day KPI trends, congestion alerts, AI-powered cell analysis.
      </p>

      {/* CTAs */}
      <div className="flex-center gap-1" style={{ marginBottom: '3rem' }}>
        <button
          className="btn btn-primary"
          style={{ padding: '0.7rem 1.75rem', fontSize: '0.95rem' }}
          onClick={() => navigate('/dashboard')}
        >
          Open Dashboard →
        </button>
        <button
          className="btn btn-ghost"
          style={{ padding: '0.7rem 1.75rem', fontSize: '0.95rem' }}
          onClick={() => navigate('/alerts')}
        >
          View Alerts
        </button>
      </div>

      {/* Live stats */}
      {stats.length > 0 && (
        <div className="grid g4" style={{ maxWidth: 720, width: '100%', marginBottom: '3rem', gap: '1rem' }}>
          {stats.map(({ val, unit = '', label, color }) => (
            <div key={label} style={{
              background: 'rgba(13,27,46,0.75)', border: '1px solid var(--border)',
              borderRadius: 'var(--r)', padding: '1.25rem', backdropFilter: 'blur(16px)',
            }}>
              <div style={{ fontSize: '1.75rem', fontWeight: 800, color: color || 'var(--accent)', lineHeight: 1 }}>
                {val}<span style={{ fontSize: '0.95rem', color: 'var(--t2)' }}>{unit}</span>
              </div>
              <div style={{ fontSize: '0.68rem', color: 'var(--t2)', marginTop: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                {label}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Feature pills */}
      <div className="flex-center flex-wrap gap-05" style={{ justifyContent: 'center' }}>
        {FEATURES.map(f => (
          <span key={f} style={{
            padding: '0.3rem 0.8rem',
            background: 'rgba(14,165,233,0.07)', border: '1px solid rgba(14,165,233,0.18)',
            borderRadius: '9999px', fontSize: '0.72rem', color: 'var(--t2)',
          }}>
            {f}
          </span>
        ))}
      </div>
    </div>
  );
}
