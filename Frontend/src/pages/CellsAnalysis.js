import React, { useEffect, useState, useCallback, useRef } from 'react';
import axios from 'axios';
import Spinner from '../components/Spinner';
import { useLocation } from 'react-router-dom';

const API = 'http://localhost:5000/api';

function healthColor(s) {
  if (s == null) return 'var(--t2)';
  if (s >= 70) return 'var(--green)';
  if (s >= 45) return 'var(--yellow)';
  return 'var(--red)';
}

/* ── Lightweight markdown renderer ──────────────────────────────── */
function renderInline(text) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) =>
    p.startsWith('**') && p.endsWith('**')
      ? <strong key={i} style={{ color: 'var(--t1)', fontWeight: 700 }}>{p.slice(2, -2)}</strong>
      : p
  );
}

function MarkdownBlock({ text, streaming }) {
  if (!text) return null;
  const lines = text.split('\n');
  const out = [];
  let k = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('## ')) {
      out.push(
        <div key={k++} style={{
          fontSize: '0.9rem', fontWeight: 700, color: 'var(--accent)',
          borderBottom: '1px solid var(--border)', paddingBottom: '0.35rem',
          marginTop: '1.1rem', marginBottom: '0.4rem', letterSpacing: '0.01em'
        }}>{renderInline(line.slice(3))}</div>
      );
    } else if (line.startsWith('### ')) {
      out.push(
        <div key={k++} style={{
          fontSize: '0.82rem', fontWeight: 700, color: 'var(--t1)',
          marginTop: '0.85rem', marginBottom: '0.25rem'
        }}>{renderInline(line.slice(4))}</div>
      );
    } else if (/^\d+\.\s/.test(line)) {
      out.push(
        <div key={k++} style={{
          fontSize: '0.82rem', lineHeight: 1.7, color: 'var(--t2)',
          paddingLeft: '1rem', marginBottom: '0.15rem'
        }}>{renderInline(line)}</div>
      );
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      out.push(
        <div key={k++} style={{
          fontSize: '0.82rem', lineHeight: 1.7, color: 'var(--t2)',
          paddingLeft: '1rem', marginBottom: '0.1rem'
        }}>• {renderInline(line.slice(2))}</div>
      );
    } else if (line.trim() === '') {
      out.push(<div key={k++} style={{ height: '0.5rem' }} />);
    } else {
      out.push(
        <p key={k++} style={{
          fontSize: '0.82rem', lineHeight: 1.75, color: 'var(--t2)', marginBottom: '0.1rem'
        }}>{renderInline(line)}</p>
      );
    }
  }
  return (
    <div style={{ paddingTop: '0.25rem' }}>
      {out}
      {streaming && (
        <span style={{
          display: 'inline-block', width: 8, height: '1em',
          background: 'var(--accent)', marginLeft: 2, verticalAlign: 'text-bottom',
          animation: 'blink 0.9s step-start infinite'
        }} />
      )}
    </div>
  );
}

/* ── HTML report generator ──────────────────────────────────────── */
function mdToHtml(text) {
  if (!text) return '';
  const lines = text.split('\n');
  let html = '';
  let inUl = false, inOl = false;

  const closeList = () => {
    if (inUl) { html += '</ul>'; inUl = false; }
    if (inOl) { html += '</ol>'; inOl = false; }
  };

  const inlineBold = s => s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  for (const raw of lines) {
    const line = raw;
    if (line.startsWith('## ')) {
      closeList();
      html += `<h2>${inlineBold(line.slice(3))}</h2>`;
    } else if (line.startsWith('### ')) {
      closeList();
      html += `<h3>${inlineBold(line.slice(4))}</h3>`;
    } else if (/^\d+\.\s/.test(line)) {
      if (!inOl) { closeList(); html += '<ol>'; inOl = true; }
      html += `<li>${inlineBold(line.replace(/^\d+\.\s/, ''))}</li>`;
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inUl) { closeList(); html += '<ul>'; inUl = true; }
      html += `<li>${inlineBold(line.slice(2))}</li>`;
    } else if (line.trim() === '') {
      closeList();
      html += '<br>';
    } else {
      closeList();
      html += `<p>${inlineBold(line)}</p>`;
    }
  }
  closeList();
  return html;
}

function buildReport(d, analysis) {
  const now = new Date().toLocaleString();
  const hc  = s => s >= 70 ? '#10b981' : s >= 45 ? '#f59e0b' : '#ef4444';
  const score = v => `<span style="font-weight:700;color:${hc(v ?? 0)}">${v ?? '—'}</span>`;

  const flags = [
    d.severe_congestion_flag && 'Severe Congestion',
    d.high_congestion_flag   && 'High Congestion',
    d.high_drop_rate_flag    && 'High Drop Rate',
    d.low_throughput_flag    && 'Low Throughput',
    d.poor_quality_flag      && 'Poor Quality',
    d.low_data_quality_flag  && 'Low Data Quality',
  ].filter(Boolean);

  const kpis = [
    ['Avg PRB Load',       d.avg_prb_dl != null ? `${d.avg_prb_dl}%` : '—'],
    ['Avg Active Users',   d.avg_active_users ?? '—'],
    ['Avg DL Throughput',  d.avg_throughput_kbps != null ? `${Math.round(d.avg_throughput_kbps / 1000)} Mbps` : '—'],
    ['Avg CQI',            d.avg_cqi ?? '—'],
    ['Avg Drop Rate',      d.avg_drop_rate != null ? `${d.avg_drop_rate}%` : '—'],
    ['Avg Delay',          d.avg_delay_ms != null ? `${d.avg_delay_ms} ms` : '—'],
    ['Total Traffic',      d.sum_traffic_gb != null ? `${d.sum_traffic_gb} GB` : '—'],
    ['Congestion Label',   d.congestion_label ?? '—'],
  ];

  const scores = [
    ['Composite Health',  d.composite_health_score],
    ['Congestion Score',  d.congestion_score],
    ['User Experience',   d.user_experience_score],
    ['Efficiency Score',  d.efficiency_score],
    ['Reliability Score', d.reliability_score],
  ];

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>P2M Cell Report — ${d.cell_name}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;background:#f8fafc;color:#1e293b;padding:2.5rem 3rem;max-width:900px;margin:0 auto;font-size:14px}
  .header{border-bottom:3px solid #6366f1;padding-bottom:1.2rem;margin-bottom:1.8rem}
  .brand{font-size:0.7rem;font-weight:800;letter-spacing:0.15em;color:#6366f1;text-transform:uppercase;margin-bottom:0.6rem}
  .cell-name{font-size:1.6rem;font-weight:800;font-family:monospace;color:#0f172a;letter-spacing:-0.01em}
  .meta{font-size:0.8rem;color:#64748b;margin-top:0.35rem}
  .badge{display:inline-block;font-size:0.65rem;font-weight:700;padding:2px 8px;border-radius:20px;letter-spacing:0.04em;margin-right:4px;text-transform:uppercase}
  .b4g{background:#dbeafe;color:#1d4ed8} .b5g{background:#f3e8ff;color:#7e22ce}
  .bgood{background:#dcfce7;color:#166534} .bwatch{background:#fef9c3;color:#854d0e}
  .balert{background:#fee2e2;color:#991b1b} .bcritical{background:#fee2e2;color:#991b1b}
  .bflag{background:#fef3c7;color:#92400e;border:1px solid #fcd34d}
  .health{font-size:2.4rem;font-weight:900;line-height:1}
  .section{background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:1.2rem 1.4rem;margin-bottom:1.2rem;box-shadow:0 1px 3px rgba(0,0,0,0.04)}
  .section-title{font-size:0.65rem;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#94a3b8;margin-bottom:0.9rem;padding-bottom:0.5rem;border-bottom:1px solid #f1f5f9}
  table{width:100%;border-collapse:collapse}
  td{padding:0.45rem 0.6rem;font-size:0.82rem;border-bottom:1px solid #f1f5f9}
  td:first-child{color:#64748b;width:52%}
  td:last-child{font-weight:600;color:#0f172a;text-align:right}
  .score-row{display:flex;align-items:center;gap:0.75rem;margin-bottom:0.55rem}
  .score-label{font-size:0.78rem;color:#475569;width:160px;flex-shrink:0}
  .score-bar-wrap{flex:1;height:6px;background:#e2e8f0;border-radius:3px;overflow:hidden}
  .score-bar{height:100%;border-radius:3px}
  .score-val{font-size:0.82rem;font-weight:700;width:36px;text-align:right;flex-shrink:0}
  .ai-analysis h2{font-size:0.95rem;font-weight:700;color:#6366f1;border-bottom:1px solid #e2e8f0;padding-bottom:0.3rem;margin:1rem 0 0.4rem}
  .ai-analysis h3{font-size:0.85rem;font-weight:700;color:#1e293b;margin:0.85rem 0 0.25rem}
  .ai-analysis p{font-size:0.82rem;line-height:1.75;color:#334155;margin-bottom:0.1rem}
  .ai-analysis ul,.ai-analysis ol{padding-left:1.25rem;margin:0.25rem 0}
  .ai-analysis li{font-size:0.82rem;line-height:1.75;color:#334155;margin-bottom:0.1rem}
  .ai-analysis strong{color:#0f172a;font-weight:700}
  .footer{margin-top:2rem;padding-top:1rem;border-top:1px solid #e2e8f0;font-size:0.68rem;color:#94a3b8;display:flex;justify-content:space-between}
  @media print{body{background:#fff;padding:1.5rem} .section{box-shadow:none}}
</style>
</head>
<body>

<div class="header">
  <div class="brand">P2M — Radio Network Piloting Platform</div>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:1rem">
    <div>
      <div class="cell-name">${d.cell_name}</div>
      <div class="meta">
        ${d.site_name} &nbsp;·&nbsp;
        <span class="badge b${(d.technology||'').toLowerCase()}">${d.technology}</span>
        <span class="badge b${(d.health_status||'watch').toLowerCase()}">${d.health_status}</span>
      </div>
    </div>
    <div style="text-align:right">
      <div class="health" style="color:${hc(d.composite_health_score ?? 0)}">${d.composite_health_score ?? '—'}</div>
      <div style="font-size:0.72rem;color:#94a3b8;margin-top:2px">/ 100 Health Score</div>
    </div>
  </div>
</div>

${flags.length > 0 ? `
<div class="section">
  <div class="section-title">Active Alert Flags</div>
  ${flags.map(f => `<span class="badge bflag">${f}</span>`).join(' ')}
</div>` : ''}

<div class="section">
  <div class="section-title">Score Breakdown</div>
  ${scores.map(([label, val]) => {
    const v = val ?? 0;
    const color = hc(v);
    return `<div class="score-row">
      <div class="score-label">${label}</div>
      <div class="score-bar-wrap"><div class="score-bar" style="width:${Math.min(100, v)}%;background:${color}"></div></div>
      <div class="score-val" style="color:${color}">${val ?? '—'}</div>
    </div>`;
  }).join('')}
</div>

<div class="section">
  <div class="section-title">KPI Snapshot (31-day average)</div>
  <table>
    ${kpis.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}
  </table>
</div>

<div class="section">
  <div class="section-title">AI-Powered Diagnosis</div>
  <div class="ai-analysis">${mdToHtml(analysis)}</div>
</div>

<div class="footer">
  <span>Generated by P2M Platform — ${now}</span>
  <span>Model: gemma3:4b via Ollama &nbsp;·&nbsp; Data: cell_daily_kpis.parquet</span>
</div>

</body>
</html>`;
}

function exportReport(d, analysis) {
  const html = buildReport(d, analysis);
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  const safe = (d.cell_name || 'cell').replace(/[^a-zA-Z0-9_-]/g, '_');
  a.href     = url;
  a.download = `P2M_Report_${safe}_${new Date().toISOString().slice(0, 10)}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function KpiBar({ label, value, max, color }) {
  const pct = Math.min(100, Math.max(0, ((value || 0) / max) * 100));
  return (
    <div className="kpi-row">
      <div className="kpi-row-label">{label}</div>
      <div className="kpi-bar-wrap">
        <div className="kpi-bar" style={{ width: `${pct}%`, background: color || 'var(--accent)' }} />
      </div>
      <div className="kpi-val">{value ?? '—'}</div>
    </div>
  );
}

export default function CellsAnalysis() {
  const location = useLocation();
  const [cells,       setCells]       = useState([]);
  const [total,       setTotal]       = useState(0);
  const [pages,       setPages]       = useState(1);
  const [page,        setPage]        = useState(1);
  const [tech,        setTech]        = useState('all');
  const [health,      setHealth]      = useState('all');
  const [search,      setSearch]      = useState('');
  const [sort,        setSort]        = useState('health_asc');
  const [selected,    setSelected]    = useState(null);
  const [detail,      setDetail]      = useState(null);
  const [analysis,    setAnalysis]    = useState('');
  const [analyzing,   setAnalyzing]   = useState(false);
  const [streamDone,  setStreamDone]  = useState(true);
  const [listLoading, setListLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const readerRef = useRef(null);
  const handledQueryCellRef = useRef(null);

  const fetchList = useCallback(() => {
    setListLoading(true);
    const p = new URLSearchParams({ page, limit: 60, sort });
    if (tech   !== 'all') p.set('technology', tech);
    if (health !== 'all') p.set('health', health);
    if (search)           p.set('search', search);
    axios.get(`${API}/cells?${p}`)
      .then(r => { setCells(r.data.cells || []); setTotal(r.data.total || 0); setPages(r.data.pages || 1); })
      .catch(() => setCells([]))
      .finally(() => setListLoading(false));
  }, [page, tech, health, search, sort]);

  useEffect(() => { fetchList(); }, [fetchList]);

  const selectCell = useCallback((cellName) => {
    setSelected(cellName);
    setAnalysis('');
    setDetailError('');
    setDetailLoading(true);
    axios.get(`${API}/cells/${encodeURIComponent(cellName)}`)
      .then(r => setDetail(r.data))
      .catch(() => {
        setDetail(null);
        setDetailError('Cell not found in latest snapshot.');
      })
      .finally(() => setDetailLoading(false));
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const queryCell = q.get('cell');
    if (!queryCell) return;
    if (handledQueryCellRef.current === queryCell) return;

    handledQueryCellRef.current = queryCell;
    setSearch(queryCell);
    setPage(1);
    setTech('all');
    setHealth('all');
    selectCell(queryCell);
  }, [location.search, selectCell]);

  const runAnalysis = async () => {
    if (!selected) return;
    setAnalyzing(true);
    setAnalysis('');
    setStreamDone(false);
    try {
      const resp = await fetch(`${API}/cell-analysis-stream`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cells: [selected] }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const reader = resp.body.getReader();
      readerRef.current = reader;
      const decoder = new TextDecoder();
      let buffer = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop();
        for (const part of parts) {
          const line = part.trim();
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.token) setAnalysis(prev => prev + data.token);
            if (data.done)  setStreamDone(true);
            if (data.error) { setAnalysis('⚠️ ' + data.error); setStreamDone(true); }
          } catch {}
        }
      }
    } catch {
      setAnalysis('Analysis unavailable. Make sure the Python agent is running on port 5002.');
      setStreamDone(true);
    } finally {
      setAnalyzing(false);
      setStreamDone(true);
    }
  };

  const changeFilter = (fn) => { fn(); setPage(1); };

  const d = detail;

  return (
    <div className="page" style={{ display: 'grid', gridTemplateColumns: '340px 1fr', gap: '1.25rem', alignItems: 'start' }}>
      {/* ── Left: cell list ── */}
      <div>
        <div className="page-header" style={{ marginBottom: '1rem' }}>
          <h1 className="page-title">Cells Analysis</h1>
          <p className="page-sub">{total.toLocaleString()} cells · latest snapshot</p>
        </div>

        {/* Filters */}
        <div className="flex-col gap-05 mb-1">
          <input className="input" placeholder="Search cell or site…" value={search} onChange={e => changeFilter(() => setSearch(e.target.value))} />
          <div className="flex-center gap-05">
            <select className="select" style={{ flex: 1 }} value={tech} onChange={e => changeFilter(() => setTech(e.target.value))}>
              <option value="all">All Tech</option>
              <option value="4G">4G</option>
              <option value="5G">5G</option>
            </select>
            <select className="select" style={{ flex: 1 }} value={health} onChange={e => changeFilter(() => setHealth(e.target.value))}>
              <option value="all">All Health</option>
              <option value="Alert">Alert</option>
              <option value="Watch">Watch</option>
              <option value="Good">Good</option>
            </select>
          </div>
          <select className="select" value={sort} onChange={e => changeFilter(() => setSort(e.target.value))}>
            <option value="health_asc">Worst Health First</option>
            <option value="health_desc">Best Health First</option>
            <option value="congestion">Highest Congestion</option>
            <option value="throughput">Highest Throughput</option>
          </select>
        </div>

        {listLoading ? <Spinner /> : (
          <div className="cell-list">
            {cells.map(c => (
              <div
                key={c.cell_name}
                className={`cell-item${selected === c.cell_name ? ' active' : ''}`}
                onClick={() => selectCell(c.cell_name)}
              >
                <span className={`dot dot-${(c.health_status || 'watch').toLowerCase()}`} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="sm bold" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.cell_name}</div>
                  <div className="xs t2">{c.site_name} · <span className={`badge badge-${(c.technology || '').toLowerCase()}`} style={{ padding: '0 0.3rem', fontSize: '0.62rem' }}>{c.technology}</span></div>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div className="sm bold" style={{ color: healthColor(c.composite_health_score) }}>{c.composite_health_score ?? '—'}</div>
                  <div className="xs t3">health</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Pagination */}
        {pages > 1 && (
          <div className="pagination" style={{ justifyContent: 'flex-start', marginTop: '0.75rem' }}>
            <button className="pg-btn" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹</button>
            <span className="xs t2">Page {page} / {pages}</span>
            <button className="pg-btn" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>›</button>
          </div>
        )}
      </div>

      {/* ── Right: detail ── */}
      <div>
        {!selected ? (
          <div className="card" style={{ minHeight: 400 }}>
            <div className="empty-state">
              <span className="empty-icon">🔍</span>
              <span>Select a cell to view details</span>
            </div>
          </div>
        ) : detailLoading ? (
          <Spinner />
        ) : detailError ? (
          <div className="card" style={{ color: 'var(--red)' }}>{detailError}</div>
        ) : (
          <>
            {/* Header */}
            <div className="card mb-2">
              <div className="flex-between mb-1">
                <div>
                  <div className="bold" style={{ fontSize: '1.05rem', fontFamily: 'monospace' }}>{d.cell_name}</div>
                  <div className="xs t2 mt-1">{d.site_name} · <span className={`badge badge-${(d.technology || '').toLowerCase()}`}>{d.technology}</span></div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '2rem', fontWeight: 800, color: healthColor(d.composite_health_score) }}>{d.composite_health_score ?? '—'}</div>
                  <div className="xs t2">/100 · <span className={`badge badge-${(d.health_status || 'watch').toLowerCase()}`}>{d.health_status}</span></div>
                </div>
              </div>

              {/* Active flags */}
              <div className="flex-center flex-wrap gap-05 mb-1">
                {d.severe_congestion_flag && <span className="badge badge-critical">Severe Congestion</span>}
                {d.high_congestion_flag   && <span className="badge badge-high">High Congestion</span>}
                {d.high_drop_rate_flag    && <span className="badge badge-critical">High Drop Rate</span>}
                {d.low_throughput_flag    && <span className="badge badge-high">Low Throughput</span>}
                {d.poor_quality_flag      && <span className="badge badge-high">Poor Quality</span>}
                {d.low_data_quality_flag  && <span className="badge badge-medium">Low Data Quality</span>}
                {!d.severe_congestion_flag && !d.high_congestion_flag && !d.high_drop_rate_flag &&
                 !d.low_throughput_flag && !d.poor_quality_flag && !d.low_data_quality_flag &&
                  <span className="badge badge-good">No Active Alerts</span>}
              </div>
            </div>

            {/* KPI scores */}
            <div className="card mb-2">
              <div className="card-title">Score Breakdown</div>
              <KpiBar label="Composite Health"     value={d.composite_health_score}  color={healthColor(d.composite_health_score)} />
              <KpiBar label="Congestion Score"     value={d.congestion_score}        color={d.congestion_score >= 70 ? 'var(--red)' : d.congestion_score >= 45 ? 'var(--yellow)' : 'var(--green)'} />
              <KpiBar label="User Experience"      value={d.user_experience_score}   color="var(--c4g)" />
              <KpiBar label="Efficiency Score"     value={d.efficiency_score}        color="var(--c5g)" />
              <KpiBar label="Reliability Score"    value={d.reliability_score}       color="var(--accent)" />
            </div>

            {/* Raw KPIs */}
            <div className="card mb-2">
              <div className="card-title">KPI Snapshot</div>
              {[
                { label: 'Avg PRB Load',        val: `${d.avg_prb_dl ?? '—'}%` },
                { label: 'Avg Active Users',     val: d.avg_active_users ?? '—' },
                { label: 'Avg DL Throughput',    val: d.avg_throughput_kbps != null ? `${Math.round(d.avg_throughput_kbps / 1000)} Mbps` : '—' },
                { label: 'Avg CQI',              val: d.avg_cqi ?? '—' },
                { label: 'Avg Drop Rate',        val: d.avg_drop_rate != null ? `${d.avg_drop_rate}%` : '—' },
                { label: 'Avg Delay',            val: d.avg_delay_ms != null ? `${d.avg_delay_ms} ms` : '—' },
                { label: 'Total Traffic',        val: d.sum_traffic_gb != null ? `${d.sum_traffic_gb} GB` : '—' },
                { label: 'Congestion Label',     val: d.congestion_label ?? '—' },
              ].map(({ label, val }) => (
                <div key={label} className="info-row">
                  <span className="label">{label}</span>
                  <span className="val">{val}</span>
                </div>
              ))}
            </div>

            {/* AI Analysis */}
            <div className="card">
              <div className="flex-between mb-1">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <div className="card-title" style={{ marginBottom: 0 }}>AI Analysis</div>
                  {analyzing && (
                    <span style={{
                      fontSize: '0.68rem', color: 'var(--accent)', background: 'var(--accent-d)',
                      padding: '0.15rem 0.55rem', borderRadius: 20, letterSpacing: '0.04em'
                    }}>GENERATING…</span>
                  )}
                  {!analyzing && analysis && streamDone && (
                    <span style={{
                      fontSize: '0.68rem', color: 'var(--green)', background: 'var(--green-d)',
                      padding: '0.15rem 0.55rem', borderRadius: 20
                    }}>DONE</span>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <button
                    className="btn btn-primary btn-sm"
                    onClick={runAnalysis}
                    disabled={analyzing}
                    style={{ minWidth: 110 }}
                  >
                    {analyzing ? '⏹ Stop' : analysis ? '↺ Re-analyze' : '✦ Analyze Cell'}
                  </button>
                  {streamDone && analysis && !analyzing && (
                    <button
                      className="btn btn-sm"
                      onClick={() => exportReport(d, analysis)}
                      style={{ minWidth: 110, background: 'var(--green-d)', color: 'var(--green)', border: '1px solid rgba(16,185,129,0.3)', fontWeight: 700 }}
                    >
                      ↓ Export HTML
                    </button>
                  )}
                </div>
              </div>
              {analysis ? (
                <div style={{
                  background: 'var(--bg-page)', padding: '1rem 1.1rem',
                  borderRadius: 'var(--r-sm)', border: '1px solid var(--border)',
                  maxHeight: 520, overflowY: 'auto',
                }}
                >
                  <style>{`@keyframes blink { 0%,100%{opacity:1} 50%{opacity:0} }`}</style>
                  <MarkdownBlock text={analysis} streaming={analyzing && !streamDone} />
                </div>
              ) : (
                <div className="empty-state" style={{ padding: '1.75rem', gap: '0.6rem' }}>
                  <span style={{ fontSize: '2rem', opacity: 0.2 }}>✦</span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--t3)' }}>Click "Analyze Cell" for AI-powered 31-day diagnosis</span>
                  <span style={{ fontSize: '0.72rem', color: 'var(--t3)', opacity: 0.7 }}>Powered by gemma3:4b · streams in real-time</span>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
