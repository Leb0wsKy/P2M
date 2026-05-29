import React, { useEffect, useState } from 'react';
import axios from 'axios';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import Spinner from '../components/Spinner';

const API = 'http://localhost:5000/api';

const TT = {
  contentStyle: { background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 },
  cursor: { stroke: 'var(--border)' },
};
const AXIS = { fill: 'var(--t2)', fontSize: 11 };

const METRICS = [
  { key: 'throughput', label: 'Throughput',    k4: 'throughput_4g', k5: 'throughput_5g', unit: 'kbps' },
  { key: 'users',      label: 'Active Users',  k4: 'users_4g',      k5: 'users_5g',      unit: 'users' },
  { key: 'prb',        label: 'PRB Load',      k4: 'prb_4g',        k5: 'prb_5g',        unit: '%' },
];

export default function TimeSeries() {
  const [dates,   setDates]   = useState([]);
  const [selDate, setSelDate] = useState('');
  const [hourly,  setHourly]  = useState([]);
  const [metric,  setMetric]  = useState('throughput');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    axios.get(`${API}/timeseries/dates`).then(r => {
      const d = r.data;
      setDates(d);
      if (d.length) setSelDate(d[d.length - 1]);
    });
  }, []);

  useEffect(() => {
    if (!selDate) return;
    setLoading(true);
    axios.get(`${API}/timeseries/hourly?date=${selDate}`)
      .then(r => setHourly(r.data))
      .catch(() => setHourly([]))
      .finally(() => setLoading(false));
  }, [selDate]);

  const m = METRICS.find(x => x.key === metric) || METRICS[0];

  // Summary stats for the day
  const avg4 = hourly.length ? Math.round(hourly.reduce((s, h) => s + (h[m.k4] || 0), 0) / hourly.length) : null;
  const avg5 = hourly.length ? Math.round(hourly.reduce((s, h) => s + (h[m.k5] || 0), 0) / hourly.length) : null;
  const peak4 = hourly.length ? Math.max(...hourly.map(h => h[m.k4] || 0)) : null;
  const peak5 = hourly.length ? Math.max(...hourly.map(h => h[m.k5] || 0)) : null;

  return (
    <div className="page">
      <div className="page-header flex-between">
        <div>
          <h1 className="page-title">Time Series</h1>
          <p className="page-sub">Hourly 4G &amp; 5G trends by date</p>
        </div>
        <div className="flex-center gap-1">
          <select
            className="select"
            value={selDate}
            onChange={e => setSelDate(e.target.value)}
          >
            {dates.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
      </div>

      {/* Metric selector */}
      <div className="metric-tabs mb-2">
        {METRICS.map(mx => (
          <button key={mx.key} className={`metric-tab${metric === mx.key ? ' active' : ''}`} onClick={() => setMetric(mx.key)}>
            {mx.label}
          </button>
        ))}
      </div>

      {/* Summary cards */}
      <div className="grid g4 mb-2">
        {[
          { label: '4G Avg', val: avg4, unit: m.unit, color: 'var(--c4g)' },
          { label: '4G Peak', val: peak4, unit: m.unit, color: 'var(--c4g)' },
          { label: '5G Avg', val: avg5, unit: m.unit, color: 'var(--c5g)' },
          { label: '5G Peak', val: peak5, unit: m.unit, color: 'var(--c5g)' },
        ].map(({ label, val, unit, color }) => (
          <div key={label} className="card card-sm">
            <div className="stat-label">{label}</div>
            <div className="stat-val" style={{ color }}>
              {val != null ? val.toLocaleString() : '—'}
              <span style={{ fontSize: '0.9rem', fontWeight: 400, color: 'var(--t2)', marginLeft: '0.2rem' }}>{unit}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Chart */}
      <div className="card">
        <div className="card-title">{m.label} — {selDate}</div>
        {loading ? (
          <Spinner label="Loading hourly data…" />
        ) : hourly.length === 0 ? (
          <div className="empty-state"><span className="empty-icon">📊</span><span>No data for this date.</span></div>
        ) : (
          <ResponsiveContainer width="100%" height={360}>
            <LineChart data={hourly} margin={{ top: 5, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="time" tick={AXIS} axisLine={false} tickLine={false} interval={1} />
              <YAxis tick={AXIS} axisLine={false} tickLine={false} width={60} />
              <Tooltip {...TT} labelFormatter={v => `Hour: ${v}`} formatter={(v, n) => [`${v?.toLocaleString()} ${m.unit}`, n]} />
              <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey={m.k4} stroke="var(--c4g)" strokeWidth={2.5} dot={false} name="4G" />
              <Line type="monotone" dataKey={m.k5} stroke="var(--c5g)" strokeWidth={2.5} dot={false} name="5G" />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
