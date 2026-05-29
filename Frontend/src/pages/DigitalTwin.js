import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  Tooltip as RTooltip, Legend, ResponsiveContainer,
} from 'recharts';

const API = 'http://localhost:5000/api';

/* helpers */
const hc  = s => !s ? 'var(--t2)' : s >= 70 ? 'var(--green)' : s >= 45 ? 'var(--yellow)' : 'var(--red)';
const dc  = (v, inv = false) => (v == null || Math.abs(v) < 0.05) ? 'var(--t3)' : ((inv ? v < 0 : v > 0) ? 'var(--green)' : 'var(--red)');
const ds  = (v, p = 1) => v == null ? '--' : (v > 0 ? '+' : '') + (Math.round(v * 10**p) / 10**p);
const r1  = v => Math.round((v ?? 0) * 10) / 10;
const svc = s => s === 'critical' ? 'var(--red)' : s === 'warning' ? 'var(--yellow)' : 'var(--accent)';
const svb = s => s === 'critical' ? 'var(--red-d)' : s === 'warning' ? 'var(--yellow-d)' : 'var(--accent-d)';
const svi = s => s === 'critical' ? 'X' : s === 'warning' ? '!' : 'i';

/* ImpactCard */
function ImpactCard({ label, base, sim, unit = '', invert = false, precision = 1 }) {
  if (base == null || sim == null) return null;
  const f     = 10 ** precision;
  const delta = Math.round((sim - base) * f) / f;
  const simR  = Math.round(sim * f) / f;
  const baseR = Math.round(base * f) / f;
  const color = dc(delta, invert);
  const sign  = Math.abs(delta) < 0.05 ? '' : delta > 0 ? '+' : '-';
  const abs   = Math.abs(delta) < 0.05 ? 0 : Math.abs(delta);
  return (
    <div style={{
      background: 'var(--bg-card)', border: '1px solid var(--border)',
      borderRadius: 'var(--r)', padding: '1rem 1.1rem', flex: 1, minWidth: 0,
      borderTop: '3px solid ' + color,
    }}>
      <div style={{ fontSize: '0.65rem', color: 'var(--t3)', letterSpacing: '0.07em', textTransform: 'uppercase', marginBottom: '0.5rem' }}>{label}</div>
      <div style={{ fontSize: '1.7rem', fontWeight: 800, color: color, lineHeight: 1, letterSpacing: '-0.02em' }}>
        {sign}{abs}{unit}
      </div>
      <div style={{ fontSize: '0.7rem', color: 'var(--t3)', marginTop: '0.35rem' }}>
        {baseR}{unit} {'->'} <span style={{ color: 'var(--t1)', fontWeight: 600 }}>{simR}{unit}</span>
      </div>
    </div>
  );
}

/* RadarTip */
function RadarTip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 'var(--r-sm)', padding: '0.5rem 0.75rem', fontSize: '0.78rem' }}>
      <div style={{ fontWeight: 700, color: 'var(--t1)', marginBottom: 4 }}>{label}</div>
      {payload.map((p, i) => (
        <div key={i} style={{ color: p.color, marginTop: 2 }}>{p.name}: <strong>{r1(p.value)}</strong></div>
      ))}
    </div>
  );
}

/* PARAMS */
const PARAMS = {
  tilt:    { label: 'Electrical Tilt',    sub: 'antenna downtilt',          color: 'var(--c4g)',    min: 0,  max: 20, step: 0.5, unit: 'deg',  desc: 'Each +1 deg focuses the beam downward: -0.5 %PRB/deg and -1.5 dBm RSRP at cell edge. Reduces inter-cell interference.' },
  rsPower: { label: 'RS Power Offset',    sub: 'EPRE delta, max +/-3 dBm',  color: 'var(--c5g)',   min: -6, max: 6,  step: 0.5, unit: ' dBm', desc: 'Direct RSRP boost (+0.35 CQI/dBm -> ~1.25 Mbps/dBm). Exceeding +/-3 dBm violates licensed EIRP limits and is rejected.' },
  a3:      { label: 'A3 Handover Offset', sub: 'load-balancing hysteresis', color: 'var(--accent)', min: -6, max: 6,  step: 0.5, unit: ' dB',  desc: 'Negative triggers earlier HO (offload): -0.15 users/dB, -1.2 %PRB/dB. Needs neighbour PRB < 70% to avoid congestion transfer.' },
};

function ParamSlider({ id, value, onChange, showDesc }) {
  const p = PARAMS[id];
  return (
    <div style={{ marginBottom: '1.15rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.3rem' }}>
        <div>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--t1)' }}>{p.label}</span>
          <span style={{ fontSize: '0.68rem', color: 'var(--t3)', marginLeft: '0.4rem' }}>{p.sub}</span>
        </div>
        <span style={{ fontSize: '0.88rem', fontWeight: 700, marginLeft: '0.5rem', flexShrink: 0, color: (id !== 'tilt' && value === 0) ? 'var(--t3)' : p.color }}>
          {value > 0 && p.min < 0 ? '+' : ''}{value}{p.unit}
        </span>
      </div>
      <input type="range" min={p.min} max={p.max} step={p.step} value={value}
        onChange={e => onChange(Number(e.target.value))}
        style={{ width: '100%', accentColor: p.color, cursor: 'pointer' }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.62rem', color: 'var(--t3)', marginTop: '0.1rem' }}>
        <span>{p.min}{p.unit}</span>
        {id !== 'tilt' && <span>0</span>}
        <span>{p.max}{p.unit}</span>
      </div>
      {showDesc && (
        <div style={{ marginTop: '0.45rem', fontSize: '0.72rem', color: 'var(--t3)', lineHeight: 1.65, borderLeft: '2px solid ' + p.color, paddingLeft: '0.6rem' }}>{p.desc}</div>
      )}
    </div>
  );
}

/* KpiRow */
function KpiRow({ label, base, sim, dv, unit = '', inv = false }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr 1fr 0.7fr', padding: '0.42rem 0.9rem', borderBottom: '1px solid var(--border)', fontSize: '0.79rem', alignItems: 'center' }}>
      <span style={{ color: 'var(--t3)' }}>{label}</span>
      <span style={{ color: 'var(--t2)' }}>{base ?? '--'}{typeof base === 'number' ? unit : ''}</span>
      <span style={{ color: 'var(--t1)', fontWeight: 600 }}>{sim ?? '--'}{typeof sim === 'number' ? unit : ''}</span>
      <span style={{ color: dv != null ? dc(dv, inv) : 'var(--t3)', fontWeight: 700, textAlign: 'right', fontSize: '0.82rem' }}>
        {dv != null ? ds(dv) + (typeof dv === 'number' && unit ? unit : '') : '--'}
      </span>
    </div>
  );
}

/* Main */
export default function DigitalTwin() {
  const [techFilter,   setTechFilter]   = useState('ALL');
  const [cellSearch,   setCellSearch]   = useState('');
  const [cellList,     setCellList]     = useState([]);
  const [listLoading,  setListLoading]  = useState(false);
  const [cellName,     setCellName]     = useState('');
  const [cellKpis,     setCellKpis]     = useState(null);
  const [tilt,         setTilt]         = useState(6);
  const [baselineTilt, setBaselineTilt] = useState(6);
  const [rsPower,      setRsPower]      = useState(0);
  const [a3,           setA3]           = useState(0);
  const [nbrPrb,           setNbrPrb]           = useState('');
  const [showDesc,         setShowDesc]         = useState(false);
  const [result,           setResult]           = useState(null);
  const [loading,          setLoading]          = useState(false);
  const [error,            setError]            = useState('');
  const [approvalOpen,     setApprovalOpen]     = useState(false);
  const [approvalNote,     setApprovalNote]     = useState('');
  const [approvalLog,      setApprovalLog]      = useState([]);
  const [approvedResult,   setApprovedResult]   = useState(null); // last approved sim
  const debRef = useRef(null);

  /* load cell list when tech filter or search changes */
  useEffect(() => {
    setListLoading(true);
    clearTimeout(debRef.current);
    debRef.current = setTimeout(() => {
      const params = new URLSearchParams({ limit: 80, sort: 'health_asc' });
      if (techFilter !== 'ALL') params.set('technology', techFilter);
      if (cellSearch.trim()) params.set('search', cellSearch.trim());
      axios.get(API + '/cells?' + params.toString())
        .then(r => setCellList(r.data.cells || []))
        .catch(() => setCellList([]))
        .finally(() => setListLoading(false));
    }, cellSearch ? 300 : 0);
  }, [techFilter, cellSearch]);

  const selectCell = c => {
    setCellName(c.cell_name);
    setCellKpis(c);
    setResult(null);
    setError('');
    setApprovalOpen(false);
    setApprovalNote('');
    setApprovedResult(null);
    setTilt(6);
    setBaselineTilt(6);
    setRsPower(0);
    setA3(0);
  };

  const run = async () => {
    if (!cellName) return;
    setLoading(true); setError(''); setResult(null); setApprovalOpen(false); setApprovedResult(null);
    try {
      const { data } = await axios.post(API + '/simulate', {
        cell_name: cellName, tilt_new: tilt, baseline_tilt: baselineTilt,
        rs_power_delta: rsPower, a3_offset: a3,
        neighbour_prb: nbrPrb !== '' ? Number(nbrPrb) : null,
      });
      setResult(data);
    } catch (e) {
      setError(e.response?.data?.error || 'Simulation failed. Ensure backend is running on port 5000.');
    } finally { setLoading(false); }
  };

  const handleApprove = () => {
    const entry = {
      id:         Date.now(),
      timestamp:  new Date().toLocaleString(),
      cell_name:  result.cell_name,
      technology: result.technology,
      site_name:  result.site_name,
      confidence: result.confidence,
      params: {
        tilt_delta: result.inputs?.tilt_delta,
        rs_power:   rsPower,
        a3_offset:  a3,
      },
      delta_health:   result.delta?.composite_health,
      delta_prb:      result.delta?.prb_load,
      note:           approvalNote.trim(),
      status:         'approved',
    };
    setApprovalLog(prev => [entry, ...prev]);
    setApprovedResult(result);
    setApprovalOpen(false);
    setApprovalNote('');
  };

  const handleDismiss = () => {
    const entry = {
      id:         Date.now(),
      timestamp:  new Date().toLocaleString(),
      cell_name:  result.cell_name,
      technology: result.technology,
      confidence: result.confidence,
      note:       approvalNote.trim() || 'Dismissed without approval.',
      status:     'dismissed',
    };
    setApprovalLog(prev => [entry, ...prev]);
    setApprovalOpen(false);
    setApprovalNote('');
    setResult(null);
  };

  const b  = result?.baseline;
  const s  = result?.simulated;
  const d  = result?.delta;
  const ri = result?.real_inputs;

  const radarData = (b && s) ? [
    { axis: 'Health',     base: r1(b.composite_health),  sim: r1(s.composite_health) },
    { axis: 'User Exp',   base: r1(b.uei),               sim: r1(s.uei) },
    { axis: 'Efficiency', base: r1(b.cell_efficiency),   sim: r1(s.cell_efficiency) },
    { axis: 'Coverage',   base: r1(b.coverage_quality),  sim: r1(s.coverage_quality) },
    { axis: 'PRB Room',   base: r1(100 - b.prb_load),    sim: r1(100 - s.prb_load) },
  ] : [];

  return (
    <div className="page">
      <div className="page-header" style={{ marginBottom: '1.5rem' }}>
        <h1 className="page-title">Digital Twin</h1>
        <p className="page-sub">Simulate radio parameter changes before deploying to the live network</p>
      </div>

      {/* ── HUMAN APPROVAL MODAL ── */}
      {approvalOpen && result && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            background: 'var(--bg-card)', border: '1px solid var(--yellow)', borderRadius: 'var(--r)',
            padding: '1.75rem 2rem', maxWidth: 540, width: '90%', boxShadow: '0 12px 48px rgba(0,0,0,0.5)',
          }}>
            {/* Modal header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <span style={{ fontSize: '1.4rem' }}>⚠</span>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1rem', color: 'var(--yellow)' }}>Human Approval Required</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--t3)' }}>Confidence is LOW — manual review before acting is required</div>
              </div>
            </div>

            {/* Cell summary */}
            <div style={{ padding: '0.6rem 0.85rem', background: 'var(--bg-hover)', borderRadius: 'var(--r-sm)', marginBottom: '1rem', fontSize: '0.8rem' }}>
              <div style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--t1)', marginBottom: 4 }}>
                {result.cell_name} &middot; <span className={'badge badge-' + (result.technology||'').toLowerCase()}>{result.technology}</span>
              </div>
              <div style={{ display: 'flex', gap: '1.2rem', flexWrap: 'wrap', color: 'var(--t3)', fontSize: '0.72rem' }}>
                <span>Tilt delta: <b style={{ color: 'var(--t1)' }}>{result.inputs?.tilt_delta > 0 ? '+' : ''}{result.inputs?.tilt_delta ?? 0} deg</b></span>
                <span>RS Power: <b style={{ color: 'var(--t1)' }}>{rsPower > 0 ? '+' : ''}{rsPower} dBm</b></span>
                <span>A3 Offset: <b style={{ color: 'var(--t1)' }}>{a3 > 0 ? '+' : ''}{a3} dB</b></span>
              </div>
              <div style={{ display: 'flex', gap: '1.2rem', flexWrap: 'wrap', marginTop: 6, fontSize: '0.72rem' }}>
                <span>Health: <b style={{ color: 'var(--t1)' }}>{result.baseline?.composite_health} -&gt; {result.simulated?.composite_health}</b></span>
                <span>PRB: <b style={{ color: 'var(--t1)' }}>{result.baseline?.prb_load}% -&gt; {result.simulated?.prb_load}%</b></span>
              </div>
            </div>

            {/* Warnings list */}
            {result.warnings?.length > 0 && (
              <div style={{ marginBottom: '1rem' }}>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.06em', color: 'var(--t3)', marginBottom: '0.4rem' }}>ENGINEERING WARNINGS</div>
                {result.warnings.map((w, i) => (
                  <div key={i} style={{
                    padding: '0.4rem 0.65rem', borderRadius: 'var(--r-sm)', marginBottom: 4,
                    background: svb(w.severity), borderLeft: '3px solid ' + svc(w.severity), fontSize: '0.76rem',
                  }}>
                    <span style={{ color: svc(w.severity), fontWeight: 700, marginRight: 6 }}>{svi(w.severity)}</span>
                    <span style={{ color: 'var(--t2)' }}>{w.message}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Optional reviewer note */}
            <div style={{ marginBottom: '1.25rem' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--t2)', marginBottom: '0.35rem' }}>Reviewer Note <span style={{ fontWeight: 400, color: 'var(--t3)' }}>(optional)</span></div>
              <textarea
                className="input"
                placeholder="Add context or justification for the action log..."
                value={approvalNote}
                onChange={e => setApprovalNote(e.target.value)}
                rows={2}
                style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit', fontSize: '0.8rem' }}
              />
            </div>

            {/* Buttons */}
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button onClick={handleDismiss}
                style={{ padding: '0.5rem 1.1rem', borderRadius: 'var(--r-sm)', background: 'transparent', border: '1px solid var(--border)', color: 'var(--t2)', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600 }}>
                Dismiss
              </button>
              <button onClick={handleApprove}
                style={{ padding: '0.5rem 1.25rem', borderRadius: 'var(--r-sm)', background: 'var(--yellow)', border: 'none', color: '#000', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700 }}>
                Approve &amp; Apply
              </button>
            </div>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '260px 260px 1fr', gap: '1rem', alignItems: 'start' }}>

        {/* COL 1 – TARGET CELL */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

          {/* Cell browser */}
          <div className="card" style={{ padding: '0.85rem' }}>
            <div className="card-title">Target Cell</div>

            {/* Tech filter pills */}
            <div style={{ display: 'flex', gap: '0.35rem', marginBottom: '0.6rem' }}>
              {['ALL', '4G', '5G'].map(t => (
                <button key={t} onClick={() => setTechFilter(t)}
                  style={{
                    flex: 1, padding: '0.3rem 0', fontSize: '0.72rem', fontWeight: 700,
                    border: '1px solid ' + (techFilter === t ? (t === '4G' ? 'var(--c4g)' : t === '5G' ? 'var(--c5g)' : 'var(--accent)') : 'var(--border)'),
                    borderRadius: 6, cursor: 'pointer',
                    background: techFilter === t ? (t === '4G' ? 'var(--c4g-d)' : t === '5G' ? 'var(--c5g-d)' : 'var(--accent-d)') : 'transparent',
                    color: techFilter === t ? (t === '4G' ? 'var(--c4g)' : t === '5G' ? 'var(--c5g)' : 'var(--accent)') : 'var(--t3)',
                  }}>
                  {t}
                </button>
              ))}
            </div>

            {/* Search filter */}
            <input className="input" placeholder="Filter by name or site..."
              value={cellSearch} onChange={e => setCellSearch(e.target.value)}
              style={{ width: '100%', marginBottom: '0.5rem' }} />

            {/* Scrollable cell list */}
            <div style={{ maxHeight: 240, overflowY: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-sm)' }}>
              {listLoading && (
                <div style={{ padding: '1.2rem', textAlign: 'center', fontSize: '0.78rem', color: 'var(--t3)' }}>Loading...</div>
              )}
              {!listLoading && cellList.length === 0 && (
                <div style={{ padding: '1.2rem', textAlign: 'center', fontSize: '0.78rem', color: 'var(--t3)' }}>No cells found</div>
              )}
              {!listLoading && cellList.map(c => {
                const selected = c.cell_name === cellName;
                return (
                  <div key={c.cell_name} onClick={() => selectCell(c)}
                    style={{
                      padding: '0.45rem 0.65rem', cursor: 'pointer', fontSize: '0.78rem',
                      borderBottom: '1px solid var(--border)',
                      background: selected ? 'var(--accent-d)' : 'transparent',
                      borderLeft: selected ? '3px solid var(--accent)' : '3px solid transparent',
                    }}
                    onMouseEnter={e => { if (!selected) e.currentTarget.style.background = 'var(--bg-hover)'; }}
                    onMouseLeave={e => { if (!selected) e.currentTarget.style.background = 'transparent'; }}
                  >
                    <div style={{ fontWeight: 600, color: selected ? 'var(--accent)' : 'var(--t1)', fontSize: '0.75rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {c.cell_name}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: 2 }}>
                      <span className={'badge badge-' + (c.technology || '').toLowerCase()} style={{ fontSize: '0.6rem', padding: '1px 5px' }}>{c.technology}</span>
                      <span style={{ fontSize: '0.67rem', color: 'var(--t3)' }}>{c.site_name}</span>
                      <span style={{ marginLeft: 'auto', fontSize: '0.67rem', fontWeight: 700, color: hc(c.composite_health_score) }}>{c.composite_health_score}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected cell KPI inputs */}
            {cellKpis && (
              <div style={{ marginTop: '0.75rem' }}>
                <div style={{ fontSize: '0.63rem', fontWeight: 700, letterSpacing: '0.07em', color: 'var(--t3)', textTransform: 'uppercase', marginBottom: '0.4rem' }}>
                  Cell KPI Inputs
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.3rem' }}>
                  {[
                    { k: 'PRB Load',   v: cellKpis.avg_prb_dl + '%',                          real: true  },
                    { k: 'Users',      v: cellKpis.avg_active_users,                           real: true  },
                    { k: 'Throughput', v: r1((cellKpis.avg_throughput_kbps||0)/1000) + ' Mbps', real: true  },
                    { k: 'CQI',        v: cellKpis.avg_cqi,                                    real: true  },
                    { k: 'Base Tilt',  v: baselineTilt + ' deg',                               real: false },
                    { k: 'RS Pwr',     v: '17 dBm',                                            real: false },
                  ].map(({ k, v, real }) => (
                    <div key={k} style={{
                      padding: '0.28rem 0.4rem', borderRadius: 6,
                      background: real ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)',
                      border: '1px solid ' + (real ? 'rgba(16,185,129,0.18)' : 'rgba(245,158,11,0.18)'),
                    }}>
                      <div style={{ fontSize: '0.58rem', color: real ? 'var(--green)' : 'var(--yellow)', fontWeight: 700 }}>
                        {real ? 'REAL' : 'DEFAULT'}
                      </div>
                      <div style={{ fontWeight: 700, color: 'var(--t1)', fontSize: '0.8rem' }}>{v}</div>
                      <div style={{ fontSize: '0.58rem', color: 'var(--t3)' }}>{k}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

        </div>

        {/* COL 2 – PARAMETER CHANGES */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Parameter sliders */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
              <div className="card-title" style={{ marginBottom: 0 }}>Parameter Changes</div>
              <button onClick={() => setShowDesc(v => !v)}
                style={{ fontSize: '0.72rem', color: 'var(--accent)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
                {showDesc ? 'hide info' : 'show info'}
              </button>
            </div>
            <ParamSlider id="tilt"    value={tilt}    onChange={setTilt}    showDesc={showDesc} />
            <ParamSlider id="rsPower" value={rsPower} onChange={setRsPower} showDesc={showDesc} />
            <ParamSlider id="a3"      value={a3}      onChange={setA3}      showDesc={showDesc} />

            {/* Baseline tilt */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.8rem', marginTop: '0.2rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--t2)', marginBottom: '0.35rem' }}>
                Current Site Tilt (baseline)
                <span style={{ fontSize: '0.63rem', color: 'var(--yellow)', marginLeft: '0.4rem' }}>editable default</span>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input type="range" min={0} max={15} step={0.5} value={baselineTilt}
                  onChange={e => setBaselineTilt(Number(e.target.value))}
                  style={{ flex: 1, accentColor: 'var(--t2)', cursor: 'pointer' }} />
                <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--t2)', minWidth: 40 }}>{baselineTilt} deg</span>
              </div>
            </div>

            {/* Neighbour PRB */}
            <div style={{ marginTop: '0.8rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--t2)', marginBottom: '0.35rem' }}>
                Neighbour PRB Load <span style={{ fontSize: '0.63rem', color: 'var(--t3)' }}>for A3 validation</span>
              </div>
              <input className="input" type="number" min={0} max={100} placeholder="e.g. 65 (%)"
                value={nbrPrb} onChange={e => setNbrPrb(e.target.value)} style={{ width: '100%' }} />
            </div>
          </div>

          <button className="btn btn-primary"
            style={{ padding: '0.75rem', fontWeight: 700, letterSpacing: '0.03em', width: '100%' }}
            onClick={run} disabled={!cellName || loading}>
            {loading ? 'Computing...' : 'Run Simulation'}
          </button>

          {/* Methodology + approval trigger guide */}
          <div className="card" style={{ fontSize: '0.72rem', color: 'var(--t3)', lineHeight: 1.85 }}>
            <div style={{ fontWeight: 700, color: 'var(--t2)', marginBottom: '0.3rem', fontSize: '0.74rem' }}>Simulation Model</div>
            <div>Tilt -&gt; RSRP (-1.5 dBm/deg) -&gt; CQI (x0.35) -&gt; Throughput</div>
            <div>RS Power -&gt; RSRP -&gt; CQI (+0.35/dBm) -&gt; Throughput</div>
            <div>A3 -&gt; users (-0.15/dB) + PRB (-1.2 %/dB)</div>
            <div style={{ marginTop: '0.35rem', opacity: 0.65 }}>3GPP TS 36.331 / 38.331 empirical coefficients</div>
            <div style={{ marginTop: '0.75rem', borderTop: '1px solid var(--border)', paddingTop: '0.6rem' }}>
              <div style={{ fontWeight: 700, color: 'var(--yellow)', fontSize: '0.7rem', marginBottom: '0.3rem' }}>
                ⚠ Human Approval triggers when:
              </div>
              <div style={{ color: 'var(--t3)', fontSize: '0.68rem', lineHeight: 1.7 }}>
                <div>• RS Power change &gt; ±2 dBm</div>
                <div>• A3 offset ≤ −3 dB (aggressive HO)</div>
                <div>• Tilt delta &gt; 10° from baseline</div>
                <div>• Two or more sliders changed at once</div>
                <div>• Neighbour PRB load ≥ 70%</div>
              </div>
            </div>
          </div>
        </div>

        {/* COL 3 – RESULTS */}
        <div>
          {!result && !loading && !error && (
            <div className="card" style={{ minHeight: 460 }}>
              <div className="empty-state" style={{ gap: '0.8rem' }}>
                <div style={{ fontSize: '3rem', opacity: 0.08, lineHeight: 1 }}>[ ]</div>
                <div style={{ fontWeight: 600, color: 'var(--t2)', fontSize: '0.95rem' }}>No simulation running</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--t3)', maxWidth: 300, textAlign: 'center', lineHeight: 1.7 }}>
                  Select a cell from the list, set the baseline tilt, adjust parameters and run.
                </div>
              </div>
            </div>
          )}

          {loading && (
            <div className="card" style={{ minHeight: 200 }}>
              <div className="empty-state" style={{ gap: '0.75rem' }}>
                <div style={{ width: 30, height: 30, border: '3px solid var(--border)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'dt-spin 0.7s linear infinite' }} />
                <span style={{ color: 'var(--accent)', fontSize: '0.85rem' }}>Running cause-effect simulation...</span>
              </div>
            </div>
          )}

          {error && (
            <div className="card" style={{ border: '1px solid var(--red)' }}>
              <span style={{ color: 'var(--red)', fontSize: '0.82rem' }}>Error: {error}</span>
            </div>
          )}

          {result && !loading && (() => {
            const isApproved = approvedResult?.cell_name === result.cell_name;
            const hasSignificantWarning = result.warnings?.some(w => w.severity === 'warning' || w.severity === 'critical');
            const needsApproval = (result.human_approval || hasSignificantWarning) && !isApproved;
            const tpBase = b?.throughput_kbps != null ? r1(b.throughput_kbps / 1000) : null;
            const tpSim  = s?.throughput_kbps != null ? r1(s.throughput_kbps / 1000) : null;
            const tpDv   = d?.throughput_kbps != null ? r1(d.throughput_kbps / 1000) : null;
            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <style>{`@keyframes dt-spin { to { transform: rotate(360deg); } }`}</style>

                {/* Approval required banner */}
                {needsApproval && (
                  <div style={{
                    padding: '0.85rem 1.1rem', borderRadius: 'var(--r)',
                    background: 'rgba(245,158,11,0.08)', border: '1px solid var(--yellow)',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem',
                  }}>
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--yellow)', fontSize: '0.85rem' }}>⚠ Human Approval Required</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--t3)', marginTop: 2 }}>
                        Confidence is LOW. Review the simulation results below, then approve or dismiss before acting on the network.
                      </div>
                    </div>
                    <button onClick={() => setApprovalOpen(true)}
                      style={{ padding: '0.45rem 1.1rem', borderRadius: 'var(--r-sm)', background: 'var(--yellow)', border: 'none', color: '#000', cursor: 'pointer', fontSize: '0.8rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      Review &amp; Approve
                    </button>
                  </div>
                )}

                {/* Header */}
                <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div>
                    <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.98rem' }}>{result.cell_name}</div>
                    <div style={{ fontSize: '0.72rem', color: 'var(--t3)', marginTop: 2 }}>
                      {result.site_name} &middot; <span className={'badge badge-' + (result.technology||'').toLowerCase()}>{result.technology}</span>
                      {result.inputs?.tilt_delta !== 0 && (
                        <span style={{ marginLeft: '0.5rem' }}>
                          Tilt {result.inputs.baseline_tilt} deg -&gt; {result.inputs.tilt_new} deg
                          ({result.inputs.tilt_delta > 0 ? '+' : ''}{result.inputs.tilt_delta} deg)
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span style={{
                      padding: '0.28rem 0.75rem', borderRadius: 20, fontSize: '0.7rem', fontWeight: 700, letterSpacing: '0.05em',
                      background: result.confidence === 'HIGH' ? 'var(--green-d)' : 'var(--red-d)',
                      color: result.confidence === 'HIGH' ? 'var(--green)' : 'var(--red)',
                    }}>CONFIDENCE: {result.confidence}</span>
                    <span style={{ padding: '0.28rem 0.75rem', borderRadius: 20, fontSize: '0.7rem', fontWeight: 700, background: 'var(--accent-d)', color: 'var(--accent)' }}>REVERSIBLE</span>
                    {result.human_approval && !isApproved && (
                      <span style={{ padding: '0.28rem 0.75rem', borderRadius: 20, fontSize: '0.7rem', fontWeight: 700, background: 'rgba(245,158,11,0.15)', color: 'var(--yellow)' }}>PENDING APPROVAL</span>
                    )}
                    {isApproved && (
                      <span style={{ padding: '0.28rem 0.75rem', borderRadius: 20, fontSize: '0.7rem', fontWeight: 700, background: 'var(--green-d)', color: 'var(--green)' }}>HUMAN APPROVED</span>
                    )}
                  </div>
                </div>

                {/* Impact cards */}
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                  <ImpactCard label="Health Score"   base={b?.composite_health} sim={s?.composite_health} />
                  <ImpactCard label="PRB Load"       base={b?.prb_load}         sim={s?.prb_load}         unit="%" invert />
                  <ImpactCard label="DL Throughput"  base={tpBase}              sim={tpSim}               unit=" Mbps" />
                  <ImpactCard label="User Exp Score" base={b?.uei}              sim={s?.uei} />
                </div>

                {/* Radar + KPI table */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>

                  <div className="card">
                    <div className="card-title">5-Axis Performance Profile</div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--t3)', marginBottom: '0.4rem' }}>
                      All axes 0-100 &middot; PRB Room = 100 - PRB (higher = less congested)
                    </div>
                    <ResponsiveContainer width="100%" height={220}>
                      <RadarChart data={radarData} margin={{ top: 5, right: 20, bottom: 5, left: 20 }}>
                        <PolarGrid stroke="var(--border)" strokeDasharray="3 3" />
                        <PolarAngleAxis dataKey="axis" tick={{ fill: 'var(--t3)', fontSize: 11 }} />
                        <PolarRadiusAxis domain={[0, 100]} axisLine={false} tick={false} />
                        <Radar name="Baseline"  dataKey="base" stroke="#0ea5e9" fill="#0ea5e9" fillOpacity={0.10} strokeWidth={2} dot={{ fill: '#0ea5e9', r: 3 }} />
                        <Radar name="Simulated" dataKey="sim"  stroke="#10b981" fill="#10b981" fillOpacity={0.20} strokeWidth={2} dot={{ fill: '#10b981', r: 3 }} />
                        <RTooltip content={<RadarTip />} />
                        <Legend wrapperStyle={{ fontSize: '0.72rem' }}
                          formatter={v => <span style={{ color: v === 'Baseline' ? '#0ea5e9' : '#10b981' }}>{v}</span>} />
                      </RadarChart>
                    </ResponsiveContainer>
                    {b?.cell_status !== s?.cell_status && (
                      <div style={{ marginTop: '0.5rem', padding: '0.45rem 0.7rem', background: 'var(--accent-d)', borderRadius: 'var(--r-sm)', fontSize: '0.78rem', textAlign: 'center' }}>
                        <span style={{ color: hc(b?.composite_health) }}>{b?.cell_status}</span>
                        {' -> '}
                        <span style={{ color: hc(s?.composite_health), fontWeight: 700 }}>{s?.cell_status}</span> status transition
                      </div>
                    )}
                  </div>

                  <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1fr 1fr 0.7fr', padding: '0.45rem 0.9rem', background: 'var(--bg-hover)', fontSize: '0.66rem', fontWeight: 700, letterSpacing: '0.06em', color: 'var(--t3)', borderBottom: '1px solid var(--border)' }}>
                      <span>KPI</span><span>BASE</span><span>SIM</span><span style={{ textAlign: 'right' }}>DELTA</span>
                    </div>
                    <KpiRow label="PRB Load"        base={b?.prb_load}         sim={s?.prb_load}         dv={d?.prb_load}         unit="%" inv />
                    <KpiRow label="Active Users"    base={b?.active_users}     sim={s?.active_users}     dv={d?.active_users} />
                    <KpiRow label="Throughput"      base={tpBase}              sim={tpSim}               dv={tpDv}               unit=" Mbps" />
                    <KpiRow label="CQI"             base={b?.cqi}              sim={s?.cqi}              dv={d?.cqi} />
                    <KpiRow label="Congestion Risk" base={b?.congestion_risk}  sim={s?.congestion_risk}  dv={d?.congestion_risk}  inv />
                    <KpiRow label="Cong. Label"     base={b?.congestion_label} sim={s?.congestion_label} dv={null} />
                    <KpiRow label="User Exp (UEI)"  base={b?.uei}              sim={s?.uei}              dv={d?.uei} />
                    <KpiRow label="Coverage"        base={b?.coverage_quality} sim={s?.coverage_quality} dv={d?.coverage_quality} />
                    <KpiRow label="Efficiency"      base={b?.cell_efficiency}  sim={s?.cell_efficiency}  dv={d?.cell_efficiency} />
                    <KpiRow label="Health Score"    base={b?.composite_health} sim={s?.composite_health} dv={d?.composite_health} />
                    <KpiRow label="Status"          base={b?.cell_status}      sim={s?.cell_status}      dv={null} />
                    <KpiRow label="Modulation"      base={b?.cqi_modulation}   sim={s?.cqi_modulation}   dv={null} />
                  </div>
                </div>

                {/* Real inputs */}
                {ri && (
                  <div className="card">
                    <div className="card-title">Data Used in Simulation</div>
                    <div style={{ display: 'flex', gap: '2rem', flexWrap: 'wrap', fontSize: '0.8rem' }}>
                      {[
                        { k: 'PRB Load',     v: ri.avg_prb + '%',              real: true  },
                        { k: 'Active Users', v: ri.avg_users,                  real: true  },
                        { k: 'Throughput',   v: ri.avg_throughput_mbps + ' Mbps', real: true },
                        { k: 'CQI',          v: ri.avg_cqi,                    real: true  },
                        { k: 'Base Tilt',    v: result.inputs?.baseline_tilt + ' deg', real: false },
                        { k: 'RS Pwr Base',  v: '17 dBm',                      real: false },
                      ].map(({ k, v, real }) => (
                        <div key={k}>
                          <div style={{ fontSize: '0.63rem', color: real ? 'var(--green)' : 'var(--yellow)', letterSpacing: '0.04em', marginBottom: 2 }}>{real ? 'REAL' : 'DEFAULT'}</div>
                          <div style={{ fontWeight: 700, color: 'var(--t1)' }}>{v}</div>
                          <div style={{ fontSize: '0.63rem', color: 'var(--t3)' }}>{k}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{ marginTop: '0.6rem', fontSize: '0.67rem', color: 'var(--t3)' }}>
                      REAL = loaded from <code style={{ color: 'var(--accent)' }}>cell_daily_kpis.parquet</code> (31-day avg) &middot;
                      DEFAULT = industry default (adjust baseline tilt above if known)
                    </div>
                  </div>
                )}

                {/* Engineering checks */}
                {result.warnings?.length > 0 && (
                  <div className="card">
                    <div className="card-title">Engineering Checks ({result.warnings.length})</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {result.warnings.map((w, i) => (
                        <div key={i} style={{ padding: '0.6rem 0.9rem', borderRadius: 'var(--r-sm)', background: svb(w.severity), borderLeft: '3px solid ' + svc(w.severity), display: 'flex', gap: '0.65rem', alignItems: 'flex-start' }}>
                          <span style={{ color: svc(w.severity), fontWeight: 700, flexShrink: 0 }}>{svi(w.severity)}</span>
                          <div>
                            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: svc(w.severity), letterSpacing: '0.04em', marginBottom: 2 }}>{w.rule}</div>
                            <div style={{ fontSize: '0.79rem', color: 'var(--t2)', lineHeight: 1.65 }}>{w.message}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              </div>
            );
          })()}
        </div>
      </div>

      {/* ── APPROVAL ACTION LOG ── */}
      {approvalLog.length > 0 && (
        <div className="card" style={{ marginTop: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <div className="card-title" style={{ marginBottom: 0 }}>Approval Action Log</div>
            <button onClick={() => setApprovalLog([])}
              style={{ fontSize: '0.7rem', color: 'var(--t3)', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}>
              Clear log
            </button>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)' }}>
                  {['Timestamp', 'Cell', 'Tech', 'Confidence', 'Tilt \u0394', 'RS Pwr', 'A3', 'Health \u0394', 'PRB \u0394', 'Status', 'Note'].map(h => (
                    <th key={h} style={{ padding: '0.4rem 0.65rem', textAlign: 'left', fontWeight: 700, color: 'var(--t3)', fontSize: '0.65rem', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {approvalLog.map(entry => (
                  <tr key={entry.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    <td style={{ padding: '0.4rem 0.65rem', color: 'var(--t3)', whiteSpace: 'nowrap' }}>{entry.timestamp}</td>
                    <td style={{ padding: '0.4rem 0.65rem', fontFamily: 'monospace', fontWeight: 600, color: 'var(--t1)', whiteSpace: 'nowrap' }}>{entry.cell_name}</td>
                    <td style={{ padding: '0.4rem 0.65rem' }}><span className={'badge badge-' + (entry.technology||'').toLowerCase()} style={{ fontSize: '0.6rem' }}>{entry.technology}</span></td>
                    <td style={{ padding: '0.4rem 0.65rem', color: entry.confidence === 'HIGH' ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>{entry.confidence}</td>
                    <td style={{ padding: '0.4rem 0.65rem', color: 'var(--t2)' }}>{entry.params?.tilt_delta != null ? (entry.params.tilt_delta >= 0 ? '+' : '') + entry.params.tilt_delta + ' \u00b0' : '\u2014'}</td>
                    <td style={{ padding: '0.4rem 0.65rem', color: 'var(--t2)' }}>{entry.params?.rs_power != null ? (entry.params.rs_power >= 0 ? '+' : '') + entry.params.rs_power + ' dBm' : '\u2014'}</td>
                    <td style={{ padding: '0.4rem 0.65rem', color: 'var(--t2)' }}>{entry.params?.a3_offset != null ? (entry.params.a3_offset >= 0 ? '+' : '') + entry.params.a3_offset + ' dB' : '\u2014'}</td>
                    <td style={{ padding: '0.4rem 0.65rem', color: entry.delta_health >= 0 ? 'var(--green)' : 'var(--red)' }}>{entry.delta_health != null ? (entry.delta_health >= 0 ? '+' : '') + r1(entry.delta_health) : '\u2014'}</td>
                    <td style={{ padding: '0.4rem 0.65rem', color: entry.delta_prb <= 0 ? 'var(--green)' : 'var(--red)' }}>{entry.delta_prb != null ? (entry.delta_prb >= 0 ? '+' : '') + r1(entry.delta_prb) + '%' : '\u2014'}</td>
                    <td style={{ padding: '0.4rem 0.65rem' }}>
                      <span style={{
                        padding: '2px 8px', borderRadius: 10, fontSize: '0.65rem', fontWeight: 700,
                        background: entry.status === 'approved' ? 'var(--green-d)' : 'rgba(239,68,68,0.12)',
                        color: entry.status === 'approved' ? 'var(--green)' : 'var(--red)',
                      }}>{entry.status === 'approved' ? 'APPROVED' : 'DISMISSED'}</span>
                    </td>
                    <td style={{ padding: '0.4rem 0.65rem', color: 'var(--t3)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={entry.note}>{entry.note || '\u2014'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}