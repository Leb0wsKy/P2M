import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import Spinner from '../components/Spinner';

const API = 'http://localhost:5000/api';
const TT = {
  contentStyle: { background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 },
  cursor: { fill: 'rgba(14,165,233,0.05)' },
};
const AXIS = { fill: 'var(--t2)', fontSize: 11 };

const METRICS = [
  { key: 'throughput', label: 'Throughput', k4: 'throughput_4g', k5: 'throughput_5g', kC: 'avg_throughput', unit: 'kbps' },
  { key: 'users',      label: 'Active Users', k4: 'users_4g',    k5: 'users_5g',      kC: 'avg_users',      unit: '' },
  { key: 'prb',        label: 'PRB Load',   k4: 'prb_4g',        k5: 'prb_5g',        kC: 'avg_prb',        unit: '%' },
];

function timeLabel(h) {
  return `${String(h).padStart(2, '0')}:00`;
}

export default function RushHour() {
  const [data,    setData]    = useState([]);
  const [metric,  setMetric]  = useState('throughput');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    axios.get(`${API}/rush-hour`)
      .then(r => setData(r.data.map(row => ({ ...row, label: timeLabel(row.hour) }))))
      .catch(() => setData([]))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <Spinner label="Loading rush hour data…" />;

  const m = METRICS.find(x => x.key === metric) || METRICS[0];

  // Peak-3 hours by combined users
  const peak3 = [...data].sort((a, b) => (b.avg_users || 0) - (a.avg_users || 0)).slice(0, 3);

  function tod(h) {
    if (h >= 6  && h < 12) return 'Morning';
    if (h >= 12 && h < 18) return 'Afternoon';
    if (h >= 18 && h < 22) return 'Evening';
    return 'Night';
  }

  return (
    <div className="page">
      <div className="page-header">
        <h1 className="page-title">Rush Hour Analysis</h1>
        <p className="page-sub">30-day hourly averages — real 4G &amp; 5G network load patterns</p>
      </div>

      {/* Peak hours */}
      <div className="grid g3 mb-2">
        {peak3.map((p, i) => (
          <div key={p.hour} className="card card-sm">
            <div className="flex-between mb-1">
              <span className="xs t2 bold" style={{ textTransform: 'uppercase', letterSpacing: '0.07em' }}>#{i + 1} Busiest Hour</span>
              <span className="badge badge-high">{tod(p.hour)}</span>
            </div>
            <div className="stat-val" style={{ color: 'var(--accent)', fontSize: '2rem' }}>{timeLabel(p.hour)}</div>
            <div className="grid g3 mt-1" style={{ gap: '0.4rem' }}>
              <div><div className="xs t2">4G Users</div><div className="sm bold" style={{ color: 'var(--c4g)' }}>{p.users_4g ?? '—'}</div></div>
              <div><div className="xs t2">5G Users</div><div className="sm bold" style={{ color: 'var(--c5g)' }}>{p.users_5g ?? '—'}</div></div>
              <div><div className="xs t2">PRB Load</div><div className="sm bold">{p.avg_prb ?? '—'}%</div></div>
            </div>
          </div>
        ))}
      </div>

      {/* Metric tabs */}
      <div className="metric-tabs">
        {METRICS.map(mx => (
          <button key={mx.key} className={`metric-tab${metric === mx.key ? ' active' : ''}`} onClick={() => setMetric(mx.key)}>
            {mx.label}
          </button>
        ))}
      </div>

      {/* 4G vs 5G line chart */}
      <div className="card mb-2">
        <div className="card-title">4G vs 5G — {m.label} by Hour</div>
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval={2} />
            <YAxis tick={AXIS} axisLine={false} tickLine={false} width={60} />
            <Tooltip {...TT} labelFormatter={v => `${v}`} formatter={(v, n) => [`${v?.toLocaleString()} ${m.unit}`, n]} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
            <Line type="monotone" dataKey={m.k4} stroke="var(--c4g)" strokeWidth={2.5} dot={false} name="4G" />
            <Line type="monotone" dataKey={m.k5} stroke="var(--c5g)" strokeWidth={2.5} dot={false} name="5G" />
            <Line type="monotone" dataKey={m.kC} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 4" dot={false} name="Combined" />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Load distribution bar chart */}
      <div className="card">
        <div className="card-title">Combined Load Distribution</div>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 0 }} barSize={16}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" tick={AXIS} axisLine={false} tickLine={false} interval={2} />
            <YAxis tick={AXIS} axisLine={false} tickLine={false} width={50} />
            <Tooltip {...TT} labelFormatter={v => `${v}`} />
            <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="avg_users" fill="var(--c4g)" name="Avg Active Users" radius={[3, 3, 0, 0]} />
            <Bar dataKey="avg_prb"   fill="var(--accent)" name="Avg PRB Load (%)" radius={[3, 3, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
