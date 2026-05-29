import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import Spinner from '../components/Spinner';

const API = 'http://localhost:5000/api';

function healthColor(s) {
  if (s == null) return 'var(--t2)';
  if (s >= 70) return 'var(--green)';
  if (s >= 45) return 'var(--yellow)';
  return 'var(--red)';
}

export default function CellManagement() {
  const [sites,   setSites]   = useState([]);
  const [total,   setTotal]   = useState(0);
  const [pages,   setPages]   = useState(1);
  const [page,    setPage]    = useState(1);
  const [tech,    setTech]    = useState('all');
  const [health,  setHealth]  = useState('all');
  const [search,  setSearch]  = useState('');
  const [loading, setLoading] = useState(true);

  const fetchSites = useCallback(() => {
    setLoading(true);
    const p = new URLSearchParams({ page, limit: 50 });
    if (tech   !== 'all') p.set('technology', tech);
    if (health !== 'all') p.set('health', health);
    if (search)           p.set('search', search);
    axios.get(`${API}/sites?${p}`)
      .then(r => { setSites(r.data.sites || []); setTotal(r.data.total || 0); setPages(r.data.pages || 1); })
      .catch(() => setSites([]))
      .finally(() => setLoading(false));
  }, [page, tech, health, search]);

  useEffect(() => { fetchSites(); }, [fetchSites]);

  const changeFilter = (fn) => { fn(); setPage(1); };

  // Summary stats computed from loaded page
  const g4Sites = sites.filter(s => s.technology === '4G').length;
  const g5Sites = sites.filter(s => s.technology === '5G').length;
  const goodSites  = sites.filter(s => s.health_status === 'Good').length;
  const alertSites = sites.filter(s => s.health_status === 'Alert').length;

  return (
    <div className="page">
      <div className="page-header flex-between">
        <div>
          <h1 className="page-title">Site Management</h1>
          <p className="page-sub">{total.toLocaleString()} sites · latest snapshot</p>
        </div>
        <div className="flex-center gap-1">
          <span className="badge badge-4g">{g4Sites} 4G sites</span>
          <span className="badge badge-5g">{g5Sites} 5G sites</span>
          {alertSites > 0 && <span className="badge badge-alert">{alertSites} alert</span>}
          {goodSites  > 0 && <span className="badge badge-good">{goodSites} good</span>}
        </div>
      </div>

      {/* Filter bar */}
      <div className="filter-bar">
        <input
          className="input"
          placeholder="Search site name…"
          value={search}
          onChange={e => changeFilter(() => setSearch(e.target.value))}
          style={{ width: 220 }}
        />
        <select className="select" value={tech} onChange={e => changeFilter(() => setTech(e.target.value))}>
          <option value="all">All Technologies</option>
          <option value="4G">4G</option>
          <option value="5G">5G</option>
        </select>
        <select className="select" value={health} onChange={e => changeFilter(() => setHealth(e.target.value))}>
          <option value="all">All Health Status</option>
          <option value="Alert">Alert</option>
          <option value="Watch">Watch</option>
          <option value="Good">Good</option>
        </select>
        <button className="btn btn-ghost btn-sm" onClick={() => changeFilter(() => { setTech('all'); setHealth('all'); setSearch(''); })}>
          Reset
        </button>
      </div>

      {loading ? <Spinner label="Loading sites…" /> : (
        <>
          <div className="card" style={{ padding: 0 }}>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Site Name</th>
                    <th>Tech</th>
                    <th>Health</th>
                    <th>Health Score</th>
                    <th>Avg Throughput</th>
                    <th>Avg Users</th>
                    <th>PRB Load</th>
                    <th>Congestion</th>
                    <th>Traffic</th>
                    <th>Flags</th>
                  </tr>
                </thead>
                <tbody>
                  {sites.length === 0 ? (
                    <tr><td colSpan={10} style={{ textAlign: 'center', padding: '2rem', color: 'var(--t3)' }}>No sites match the current filters.</td></tr>
                  ) : sites.map((s, i) => {
                    const flagCount = [s.severe_congestion_flag, s.high_congestion_flag, s.high_drop_rate_flag, s.low_throughput_flag, s.poor_quality_flag, s.low_data_quality_flag].filter(Boolean).length;
                    return (
                      <tr key={i}>
                        <td className="mono">{s.site_name}</td>
                        <td><span className={`badge badge-${(s.technology || '').toLowerCase()}`}>{s.technology}</span></td>
                        <td><span className={`badge badge-${(s.health_status || 'watch').toLowerCase()}`}>{s.health_status || '—'}</span></td>
                        <td>
                          <div className="flex-center gap-05">
                            <span style={{ fontWeight: 700, color: healthColor(s.avg_health_score) }}>{s.avg_health_score ?? '—'}</span>
                            <div style={{ width: 50, height: 4, background: 'var(--border)', borderRadius: 2, overflow: 'hidden' }}>
                              <div style={{ width: `${Math.min(100, s.avg_health_score || 0)}%`, height: '100%', background: healthColor(s.avg_health_score), borderRadius: 2 }} />
                            </div>
                          </div>
                        </td>
                        <td>{s.avg_throughput_kbps != null ? `${Math.round(s.avg_throughput_kbps / 1000)} Mbps` : '—'}</td>
                        <td>{s.avg_active_users ?? '—'}</td>
                        <td>{s.avg_prb_dl != null ? `${s.avg_prb_dl}%` : '—'}</td>
                        <td>
                          {s.congestion_score != null ? (
                            <span style={{ color: s.congestion_score >= 70 ? 'var(--red)' : s.congestion_score >= 45 ? 'var(--yellow)' : 'var(--green)', fontWeight: 700 }}>
                              {s.congestion_score}
                            </span>
                          ) : '—'}
                        </td>
                        <td>{s.sum_traffic_gb != null ? `${s.sum_traffic_gb} GB` : '—'}</td>
                        <td>
                          {flagCount > 0
                            ? <span className="badge badge-alert">{flagCount} flag{flagCount > 1 ? 's' : ''}</span>
                            : <span className="badge badge-good">Clean</span>}
                        </td>
                      </tr>
                    );
                  })}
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
              <span className="xs t3">of {pages} pages</span>
            </div>
          )}
        </>
      )}
    </div>
  );
}
