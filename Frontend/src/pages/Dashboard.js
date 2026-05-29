import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, Cell,
} from 'recharts';
import KPICard from '../components/KPICard';
import Spinner from '../components/Spinner';

const API = 'http://localhost:5000/api';

const TT_STYLE = {
  contentStyle: { background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 },
  cursor: { fill: 'rgba(14,165,233,0.05)' },
};
const AXIS = { fill: 'var(--t2)', fontSize: 11 };

export default function Dashboard() {
  const [kpis,      setKpis]      = useState(null);
  const [techSumm,  setTechSumm]  = useState([]);
  const [trend,     setTrend]     = useState([]);
  const [metric,    setMetric]    = useState('throughput');
  const [loading,   setLoading]   = useState(true);

  useEffect(() => {
    Promise.all([
      axios.get(`${API}/kpis`),
      axios.get(`${API}/technology-summary`),
      axios.get(`${API}/daily-trend`),
    ])
      .then(([k, t, d]) => {
        setKpis(k.data);
        setTechSumm(t.data);
        setTrend(d.data.slice(-14)); // last 14 days
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Spinner label="Loading dashboard…" />;
  if (!kpis)   return <div className="page"><p style={{ color: 'var(--red)' }}>Backend not reachable.</p></div>;

  const { health_summary: hs = {}, technology_split: ts = {} } = kpis;
  const total = kpis.total_cells || 1;

  const TREND_KEYS = {
    throughput: { '4G': 'throughput_4g', '5G': 'throughput_5g', label: 'kbps' },
    users:      { '4G': 'users_4g',      '5G': 'users_5g',      label: 'users' },
    prb:        { '4G': 'prb_4g',        '5G': 'prb_5g',        label: '%' },
    health:     { '4G': 'health_4g',     '5G': 'health_5g',     label: '/100' },
  };
  const tk = TREND_KEYS[metric];

  return (
    <div className="page">
      {/* Header */}
      <div className="flex-between page-header">
        <div>
          <h1 className="page-title">Network Dashboard</h1>
          <p className="page-sub">Latest snapshot · {kpis.latest_date || '—'}</p>
        </div>
        <div className="flex-center gap-05">
          <span className="dot dot-good" />
          <span className="sm t2">Live</span>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid g6 mb-2">
        <KPICard label="Total Cells"     value={kpis.total_cells?.toLocaleString()} sub={`4G: ${ts.cells_4g?.toLocaleString()} · 5G: ${ts.cells_5g?.toLocaleString()}`} accentBorder />
        <KPICard label="Avg Health"      value={kpis.avg_health_score} unit="/100"  color={kpis.avg_health_score >= 70 ? 'var(--green)' : kpis.avg_health_score >= 45 ? 'var(--yellow)' : 'var(--red)'} />
        <KPICard label="Active Alerts"   value={kpis.total_alerts?.toLocaleString()} color={kpis.total_alerts > 0 ? 'var(--red)' : 'var(--green)'} sub="flagged cells" />
        <KPICard label="Avg Throughput"  value={Math.round((kpis.avg_throughput_kbps || 0) / 1000)} unit=" Mbps" />
        <KPICard label="Avg PRB Load"    value={kpis.avg_prb_utilization} unit="%" />
        <KPICard label="Total Traffic"   value={((kpis.total_traffic_gb || 0) / 1e6).toFixed(1)} unit=" PB" sub="latest day, all cells" />
      </div>

      {/* Health distribution + tech comparison */}
      <div className="grid g2 mb-2">
        {/* Health bars */}
        <div className="card">
          <div className="card-title">Cell Health Distribution</div>
          {[
            { key: 'good',  label: 'Good',  color: 'var(--green)',  cnt: hs.good  },
            { key: 'watch', label: 'Watch', color: 'var(--yellow)', cnt: hs.watch },
            { key: 'alert', label: 'Alert', color: 'var(--red)',    cnt: hs.alert },
          ].map(({ key, label, color, cnt }) => {
            const pct = ((cnt || 0) / total * 100).toFixed(1);
            return (
              <div key={key} style={{ marginBottom: '1rem' }}>
                <div className="flex-between sm mb-1" style={{ marginBottom: '0.3rem' }}>
                  <span className="t2">{label}</span>
                  <span style={{ color, fontWeight: 700 }}>{(cnt || 0).toLocaleString()} ({pct}%)</span>
                </div>
                <div style={{ height: 5, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                  <div style={{ width: `${pct}%`, height: '100%', background: color, borderRadius: 3 }} />
                </div>
              </div>
            );
          })}
        </div>

        {/* Tech bar chart */}
        <div className="card">
          <div className="card-title">4G vs 5G Health Score</div>
          <ResponsiveContainer width="100%" height={130}>
            <BarChart data={techSumm} margin={{ top: 0, right: 5, left: -20, bottom: 0 }} barSize={36}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="technology" tick={AXIS} axisLine={false} tickLine={false} />
              <YAxis tick={AXIS} axisLine={false} tickLine={false} domain={[0, 100]} />
              <Tooltip {...TT_STYLE} formatter={(v) => [`${v}/100`, 'Health Score']} />
              <Bar dataKey="avg_health_score" radius={[5, 5, 0, 0]}>
                {techSumm.map(t => <Cell key={t.technology} fill={t.technology === '4G' ? 'var(--c4g)' : 'var(--c5g)'} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>

          <div className="grid g2 mt-1" style={{ gap: '0.6rem' }}>
            {techSumm.map(t => (
              <div key={t.technology} style={{ padding: '0.6rem 0.75rem', background: 'var(--bg-page)', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)' }}>
                <div style={{ color: t.technology === '4G' ? 'var(--c4g)' : 'var(--c5g)', fontWeight: 700, fontSize: '0.8rem', marginBottom: '0.3rem' }}>{t.technology}</div>
                <div className="xs t2">{t.cell_count?.toLocaleString()} cells · {t.alert_count} alerts</div>
                <div className="xs t2">{Math.round((t.avg_throughput_kbps || 0) / 1000)} Mbps · {t.avg_active_users} users</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 14-day trend */}
      {trend.length > 0 && (
        <div className="card">
          <div className="flex-between mb-1">
            <div className="card-title" style={{ marginBottom: 0 }}>14-Day Trend</div>
            <div className="metric-tabs" style={{ margin: 0 }}>
              {Object.keys(TREND_KEYS).map(k => (
                <button key={k} className={`metric-tab${metric === k ? ' active' : ''}`} onClick={() => setMetric(k)}>
                  {k.charAt(0).toUpperCase() + k.slice(1)}
                </button>
              ))}
            </div>
          </div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={trend} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} />
              <YAxis tick={AXIS} axisLine={false} tickLine={false} width={55} />
              <Tooltip {...TT_STYLE} labelFormatter={v => v} formatter={(v, n) => [`${v} ${tk.label}`, n]} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey={tk['4G']} stroke="var(--c4g)" strokeWidth={2} dot={false} name="4G" />
              <Line type="monotone" dataKey={tk['5G']} stroke="var(--c5g)" strokeWidth={2} dot={false} name="5G" />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
