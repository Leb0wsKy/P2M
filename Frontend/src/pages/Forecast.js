import React, { useState, useEffect, useCallback } from 'react';
import {
  AreaChart, Area,
  LineChart, Line,
  BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  ReferenceLine,
} from 'recharts';
import './Forecast.css';

// ── Constants ──────────────────────────────────────────────────────────────
const API = 'http://localhost:5000';

const METRICS = [
  { key: 'avg_prb_dl',                   label: 'PRB Utilisation (%)',       unit: '%',    fmt: v => v?.toFixed(1) },
  { key: 'avg_active_users',             label: 'Active Users',              unit: '',     fmt: v => v?.toFixed(1) },
  { key: 'avg_dl_user_throughput_kbps',  label: 'DL Throughput (Mbps)',      unit: 'Mbps', fmt: v => v == null ? null : (v / 1000).toFixed(2) },
  { key: 'sum_total_traffic_gb',         label: 'Total Traffic (GB)',        unit: 'GB',   fmt: v => v?.toFixed(0) },
  { key: 'congestion_score',             label: 'Congestion Score',          unit: '',     fmt: v => v?.toFixed(1) },
];

const RISK_COLORS = {
  Critical: 'var(--red)',
  High:     'var(--yellow)',
  Medium:   '#f97316',
  Low:      'var(--green)',
};

const TECH_COLORS = { '4G': 'var(--c4g)', '5G': 'var(--c5g)' };

// ── Helpers ─────────────────────────────────────────────────────────────────
function fmtTs(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${String(d.getUTCMonth() + 1).padStart(2,'0')}/${String(d.getUTCDate()).padStart(2,'0')} ${String(d.getUTCHours()).padStart(2,'0')}:00`;
}

function fmtVal(key, v) {
  const m = METRICS.find(m => m.key === key);
  return m ? m.fmt(v) : v?.toFixed(2);
}

// Custom tooltip for the area/line chart
function ForecastTooltip({ active, payload, label, metric }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="fc-tooltip">
      <div className="fc-tt-ts">{fmtTs(label)}</div>
      {payload.map(p => (
        <div key={p.dataKey} className="fc-tt-row" style={{ color: p.color }}>
          <span className="fc-tt-name">{p.name}</span>
          <span className="fc-tt-val">{fmtVal(metric, p.value)}</span>
        </div>
      ))}
    </div>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────
function MetricSelector({ value, onChange }) {
  return (
    <div className="fc-metric-tabs">
      {METRICS.map(m => (
        <button
          key={m.key}
          className={`fc-metric-tab${value === m.key ? ' active' : ''}`}
          onClick={() => onChange(m.key)}
        >
          {m.label}
        </button>
      ))}
    </div>
  );
}

function TechPills({ value, onChange }) {
  return (
    <div className="fc-tech-pills">
      {['both', '4G', '5G'].map(t => (
        <button
          key={t}
          className={`fc-tech-pill${value === t ? ' active' : ''}`}
          onClick={() => onChange(t)}
        >
          {t === 'both' ? 'Both' : t}
        </button>
      ))}
    </div>
  );
}

function RiskBadge({ label }) {
  if (!label) return null;
  return (
    <span className="fc-risk-badge" style={{ background: RISK_COLORS[label] + '33', color: RISK_COLORS[label], borderColor: RISK_COLORS[label] + '66' }}>
      {label}
    </span>
  );
}

function StatCard({ title, value, sub, accent }) {
  return (
    <div className="fc-stat-card">
      <div className="fc-stat-title">{title}</div>
      <div className="fc-stat-value" style={accent ? { color: accent } : {}}>{value ?? '--'}</div>
      {sub && <div className="fc-stat-sub">{sub}</div>}
    </div>
  );
}

// ── Technology Forecast Chart ────────────────────────────────────────────────
function TechForecastChart({ techFilter, metric }) {
  const [data, setData]     = useState([]);
  const [loading, setLoading] = useState(false);
  const [genAt, setGenAt]   = useState(null);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ metric });
    if (techFilter !== 'both') params.set('technology', techFilter);
    fetch(`${API}/api/forecast/technology?${params}`)
      .then(r => r.json())
      .then(d => { setData(d.rows || []); setGenAt(d.generated_at); })
      .catch(() => setData([]))
      .finally(() => setLoading(false));
  }, [techFilter, metric]);

  const metaMeta = METRICS.find(m => m.key === metric);
  const unitLabel = metaMeta?.unit || '';

  // Derive peak stats per technology
  const techs = techFilter === 'both' ? ['4G', '5G'] : [techFilter];
  const stats = techs.map(tech => {
    const vals = data.map(r => r[`forecast_${tech}`]).filter(v => v != null);
    if (!vals.length) return null;
    const peak   = Math.max(...vals);
    const trough = Math.min(...vals);
    const peakTs = data.find(r => r[`forecast_${tech}`] === peak)?.timestamp;
    return { tech, peak, trough, peakTs };
  }).filter(Boolean);

  const isPrb = metric === 'avg_prb_dl';

  // Convert throughput for display (kbps -> Mbps)
  const displayData = metaMeta?.key === 'avg_dl_user_throughput_kbps'
    ? data.map(r => {
        const nr = { ...r };
        ['4G','5G'].forEach(t => {
          if (nr[`forecast_${t}`] != null) nr[`forecast_${t}`] = nr[`forecast_${t}`] / 1000;
          if (nr[`lower_${t}`]   != null) nr[`lower_${t}`]    = nr[`lower_${t}`]    / 1000;
          if (nr[`upper_${t}`]   != null) nr[`upper_${t}`]    = nr[`upper_${t}`]    / 1000;
        });
        return nr;
      })
    : data;

  if (loading) return <div className="fc-loading">Loading forecast...</div>;
  if (!displayData.length) return <div className="fc-empty">No forecast data available. Run DataPipeline/build_forecasts.py first.</div>;

  return (
    <div className="fc-chart-section">
      <div className="fc-chart-header">
        <div className="fc-chart-title">
          48-Hour Forecast -- {metaMeta?.label}
          {genAt && <span className="fc-gen-at">Generated {genAt.slice(0,10)}</span>}
        </div>
        <div className="fc-chart-stats">
          {stats.map(s => (
            <StatCard
              key={s.tech}
              title={`${s.tech} Peak`}
              value={fmtVal(metric, s.peak) + (unitLabel ? ' ' + unitLabel : '')}
              sub={s.peakTs ? `at ${fmtTs(s.peakTs)}` : null}
              accent={TECH_COLORS[s.tech]}
            />
          ))}
        </div>
      </div>

      <ResponsiveContainer width="100%" height={320}>
        <AreaChart data={displayData} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
          <defs>
            {techs.map(tech => (
              <React.Fragment key={tech}>
                <linearGradient id={`grad${tech}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor={TECH_COLORS[tech]} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={TECH_COLORS[tech]} stopOpacity={0.02} />
                </linearGradient>
              </React.Fragment>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="timestamp" tickFormatter={fmtTs} tick={{ fill: 'var(--t2)', fontSize: 11 }} interval={5} />
          <YAxis tick={{ fill: 'var(--t2)', fontSize: 11 }} width={55}
            tickFormatter={v => metaMeta?.key === 'avg_dl_user_throughput_kbps' ? v.toFixed(0) : v} />
          <Tooltip content={<ForecastTooltip metric={metric} />} />
          <Legend />
          {isPrb && <ReferenceLine y={70} stroke="var(--yellow)" strokeDasharray="4 4" label={{ value: 'Medium 70%', fill: 'var(--yellow)', fontSize: 10 }} />}
          {isPrb && <ReferenceLine y={85} stroke="var(--red)"    strokeDasharray="4 4" label={{ value: 'High 85%',   fill: 'var(--red)',    fontSize: 10 }} />}
          {techs.map(tech => (
            <React.Fragment key={tech}>
              {/* Confidence band */}
              <Area
                type="monotone"
                dataKey={`upper_${tech}`}
                stroke="none"
                fill={`url(#grad${tech})`}
                name={`${tech} upper`}
                legendType="none"
                tooltipType="none"
                activeDot={false}
              />
              <Area
                type="monotone"
                dataKey={`lower_${tech}`}
                stroke="none"
                fill="var(--bg-page)"
                name={`${tech} lower`}
                legendType="none"
                tooltipType="none"
                activeDot={false}
              />
              {/* Forecast line */}
              <Line
                type="monotone"
                dataKey={`forecast_${tech}`}
                stroke={TECH_COLORS[tech]}
                strokeWidth={2}
                dot={false}
                name={`${tech} forecast`}
              />
            </React.Fragment>
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Top-Risk Sites Table ──────────────────────────────────────────────────────
function RiskSitesTable({ techFilter, onSelectSite, selectedSite }) {
  const [sites, setSites]   = useState([]);
  const [loading, setLoading] = useState(false);
  const [genAt, setGenAt]   = useState(null);
  const [model, setModel]   = useState(null);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ limit: 30 });
    if (techFilter !== 'both') params.set('technology', techFilter);
    fetch(`${API}/api/forecast/sites?${params}`)
      .then(r => r.json())
      .then(d => { setSites(d.sites || []); setGenAt(d.generated_at); setModel(d.model); })
      .catch(() => setSites([]))
      .finally(() => setLoading(false));
  }, [techFilter]);

  if (loading) return <div className="fc-loading">Loading risk sites...</div>;
  if (!sites.length) return <div className="fc-empty">No site forecast data.</div>;

  return (
    <div className="fc-risk-section">
      <div className="fc-section-header">
        <h3 className="fc-section-title">Top-Risk Sites (48h Peak PRB)</h3>
        {genAt && <span className="fc-gen-at">Model: {model} | Generated {genAt.slice(0,10)}</span>}
      </div>
      <div className="fc-risk-table-wrap">
        <table className="fc-risk-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Site</th>
              <th>Tech</th>
              <th>Peak PRB (%)</th>
              <th>Risk</th>
            </tr>
          </thead>
          <tbody>
            {sites.map((s, i) => (
              <tr
                key={s.entity_id}
                className={`fc-risk-row${selectedSite?.entity_id === s.entity_id ? ' selected' : ''}`}
                onClick={() => onSelectSite(s)}
              >
                <td className="fc-rank">{i + 1}</td>
                <td className="fc-site-name">{s.site_name}</td>
                <td><span className="fc-tech-badge" style={{ color: TECH_COLORS[s.technology] }}>{s.technology}</span></td>
                <td className="fc-prb-val">{s.peak_prb?.toFixed(1)}</td>
                <td><RiskBadge label={s.risk_label} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Site Detail Drawer ────────────────────────────────────────────────────────
function SiteDetailDrawer({ site, metric, onClose }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!site) return;
    setLoading(true);
    const params = new URLSearchParams({ site_name: site.site_name, technology: site.technology, metric });
    fetch(`${API}/api/forecast/site-detail?${params}`)
      .then(r => r.json())
      .then(d => setRows(d.rows || []))
      .catch(() => setRows([]))
      .finally(() => setLoading(false));
  }, [site, metric]);

  if (!site) return null;

  const metaMeta = METRICS.find(m => m.key === metric);
  const vals = rows.map(r => r.forecast_value).filter(v => v != null);
  const peak  = vals.length ? Math.max(...vals) : null;
  const mean  = vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;

  const displayRows = metaMeta?.key === 'avg_dl_user_throughput_kbps'
    ? rows.map(r => ({ ...r, forecast_value: r.forecast_value ? r.forecast_value / 1000 : r.forecast_value, lower_bound: r.lower_bound ? r.lower_bound / 1000 : r.lower_bound, upper_bound: r.upper_bound ? r.upper_bound / 1000 : r.upper_bound }))
    : rows;

  return (
    <div className="fc-drawer">
      <div className="fc-drawer-header">
        <div>
          <span className="fc-drawer-title">{site.site_name}</span>
          <span className="fc-tech-badge" style={{ color: TECH_COLORS[site.technology], marginLeft: 8 }}>{site.technology}</span>
        </div>
        <button className="fc-drawer-close" onClick={onClose}>x</button>
      </div>
      <div className="fc-drawer-meta">
        <StatCard title="Peak Forecast" value={peak != null ? fmtVal(metric, peak) : '--'} sub={metaMeta?.unit} accent="var(--red)" />
        <StatCard title="Mean Forecast" value={mean != null ? fmtVal(metric, mean) : '--'} sub={metaMeta?.unit} />
        <StatCard title="Risk Level" value={site.risk_label} accent={RISK_COLORS[site.risk_label]} />
      </div>
      {loading
        ? <div className="fc-loading">Loading...</div>
        : displayRows.length ? (
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={displayRows} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="gradSite" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%"  stopColor="var(--accent)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--accent)" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="timestamp" tickFormatter={fmtTs} tick={{ fill: 'var(--t2)', fontSize: 10 }} interval={7} />
              <YAxis tick={{ fill: 'var(--t2)', fontSize: 10 }} width={45} />
              <Tooltip content={<ForecastTooltip metric={metric} />} />
              <Area type="monotone" dataKey="upper_bound" stroke="none" fill="url(#gradSite)" legendType="none" activeDot={false} />
              <Area type="monotone" dataKey="lower_bound" stroke="none" fill="var(--bg-card)" legendType="none" activeDot={false} />
              <Line type="monotone" dataKey="forecast_value" stroke="var(--accent)" strokeWidth={2} dot={false} name="Forecast" />
              {metric === 'avg_prb_dl' && <ReferenceLine y={85} stroke="var(--red)" strokeDasharray="4 2" />}
            </AreaChart>
          </ResponsiveContainer>
        ) : <div className="fc-empty">No data.</div>
      }
    </div>
  );
}

// ── Main Page ────────────────────────────────────────────────────────────────
export default function Forecast() {
  const [techFilter,    setTechFilter]    = useState('both');
  const [metric,        setMetric]        = useState('avg_prb_dl');
  const [selectedSite,  setSelectedSite]  = useState(null);

  const handleSelectSite = useCallback((site) => {
    setSelectedSite(prev => prev?.entity_id === site.entity_id ? null : site);
  }, []);

  return (
    <div className="forecast-page">
      {/* ── Page header ── */}
      <div className="fc-header">
        <div className="fc-header-left">
          <h1 className="fc-page-title">Network Forecast</h1>
          <p className="fc-page-sub">48-hour seasonal baseline forecast -- technology + top-risk sites</p>
        </div>
        <TechPills value={techFilter} onChange={setTechFilter} />
      </div>

      {/* ── Metric selector ── */}
      <MetricSelector value={metric} onChange={setMetric} />

      {/* ── Technology chart ── */}
      <TechForecastChart techFilter={techFilter} metric={metric} />

      {/* ── Lower section: risk table + optional site drawer ── */}
      <div className={`fc-lower${selectedSite ? ' fc-lower--split' : ''}`}>
        <RiskSitesTable
          techFilter={techFilter}
          onSelectSite={handleSelectSite}
          selectedSite={selectedSite}
        />
        {selectedSite && (
          <SiteDetailDrawer
            site={selectedSite}
            metric={metric}
            onClose={() => setSelectedSite(null)}
          />
        )}
      </div>
    </div>
  );
}