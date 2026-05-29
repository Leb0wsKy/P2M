import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import Spinner from '../components/Spinner';

const API = 'http://localhost:5000/api';

const SEV_ORDER = ['critical', 'high', 'medium', 'low'];

function SevBadge({ sev }) {
  return <span className={`badge badge-${sev}`}>{sev}</span>;
}

export default function Alerts() {
  const [alerts,    setAlerts]    = useState([]);
  const [total,     setTotal]     = useState(0);
  const [page,      setPage]      = useState(1);
  const [pages,     setPages]     = useState(1);
  const [severity,  setSeverity]  = useState('all');
  const [tech,      setTech]      = useState('all');
  const [search,    setSearch]    = useState('');
  const [loading,   setLoading]   = useState(true);
  const LIMIT = 100;

  const fetch = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams({ page, limit: LIMIT });
    if (severity !== 'all') params.set('severity', severity);
    if (tech !== 'all')     params.set('technology', tech);
    if (search)             params.set('search', search);
    axios.get(`${API}/alerts?${params}`)
      .then(r => {
        setAlerts(r.data.alerts || []);
        setTotal(r.data.total || 0);
        setPages(r.data.pages || 1);
      })
      .catch(() => setAlerts([]))
      .finally(() => setLoading(false));
  }, [page, severity, tech, search]);

  useEffect(() => { fetch(); }, [fetch]);

  // Reset to page 1 on filter change
  const changeFilter = (fn) => { fn(); setPage(1); };

  const critCount = alerts.filter(a => a.severity === 'critical').length;
  const highCount = alerts.filter(a => a.severity === 'high').length;

  return (
    <div className="page">
      <div className="page-header">
        <div className="flex-between">
          <div>
            <h1 className="page-title">Alerts</h1>
            <p className="page-sub">{total.toLocaleString()} alerts from latest snapshot</p>
          </div>
          <div className="flex-center gap-1">
            {critCount > 0 && <span className="badge badge-critical">{critCount} critical</span>}
            {highCount > 0 && <span className="badge badge-high">{highCount} high</span>}
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="filter-bar">
        <input
          className="input"
          placeholder="Search cell / site…"
          value={search}
          onChange={e => changeFilter(() => setSearch(e.target.value))}
          style={{ width: 220 }}
        />
        <select className="select" value={severity} onChange={e => changeFilter(() => setSeverity(e.target.value))}>
          <option value="all">All Severities</option>
          {SEV_ORDER.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
        </select>
        <select className="select" value={tech} onChange={e => changeFilter(() => setTech(e.target.value))}>
          <option value="all">All Technologies</option>
          <option value="4G">4G</option>
          <option value="5G">5G</option>
        </select>
        <button className="btn btn-ghost btn-sm" onClick={() => changeFilter(() => { setSeverity('all'); setTech('all'); setSearch(''); })}>
          Reset
        </button>
      </div>

      {loading ? <Spinner label="Loading alerts…" /> : (
        <>
          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Severity</th>
                    <th>Cell Name</th>
                    <th>Site</th>
                    <th>Tech</th>
                    <th>Alert Type</th>
                    <th>Health</th>
                    <th>PRB%</th>
                    <th>Throughput</th>
                    <th>Drop Rate</th>
                    <th>CQI</th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.length === 0 ? (
                    <tr><td colSpan={10} style={{ textAlign: 'center', padding: '2rem', color: 'var(--t3)' }}>No alerts match the current filters.</td></tr>
                  ) : alerts.map((a, i) => (
                    <tr key={i} className={`sev-${a.severity}`}>
                      <td><SevBadge sev={a.severity} /></td>
                      <td className="mono">{a.cell_name}</td>
                      <td className="t2 xs">{a.site_name}</td>
                      <td><span className={`badge badge-${(a.technology || '').toLowerCase()}`}>{a.technology}</span></td>
                      <td className="sm">{a.alert_type}</td>
                      <td>
                        <span style={{ color: a.health_score >= 70 ? 'var(--green)' : a.health_score >= 45 ? 'var(--yellow)' : 'var(--red)', fontWeight: 700 }}>
                          {a.health_score ?? '—'}
                        </span>
                      </td>
                      <td>{a.prb ?? '—'}%</td>
                      <td>{a.throughput != null ? `${Math.round(a.throughput / 1000)} Mbps` : '—'}</td>
                      <td>{a.drop_rate != null ? `${a.drop_rate}%` : '—'}</td>
                      <td>{a.cqi ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {pages > 1 && (
            <div className="pagination">
              <button className="pg-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹ Prev</button>
              {Array.from({ length: Math.min(pages, 7) }, (_, i) => {
                const pg = page <= 4 ? i + 1 : page + i - 3;
                if (pg < 1 || pg > pages) return null;
                return <button key={pg} className={`pg-btn${pg === page ? ' active' : ''}`} onClick={() => setPage(pg)}>{pg}</button>;
              })}
              <button className="pg-btn" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next ›</button>
              <span className="xs t3">of {pages}</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
