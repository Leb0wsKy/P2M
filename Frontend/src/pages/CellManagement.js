import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import './CellManagement.css';

const API_URL = 'http://localhost:5000/api';

const CONFIDENCE_BADGE = {
  HIGH: { label: 'HIGH', cls: 'confidence-high' },
  LOW:  { label: 'LOW — Human Review Required', cls: 'confidence-low' },
};

const SEVERITY_ICON = {
  critical: '',
  warning:  '',
  info:     '',
};

const CellManagement = () => {
  const { cellName } = useParams();
  const navigate = useNavigate();

  const [cellData, setCellData] = useState(null);
  const [loading, setLoading] = useState(true);

  // Digital Twin parameters
  const [params, setParams] = useState({
    tilt_new:       6,
    rs_power_delta: 0,
    a3_offset:      0,
  });

  // Simulation result
  const [simResult, setSimResult]     = useState(null);
  const [simLoading, setSimLoading]   = useState(false);
  const [simError, setSimError]       = useState(null);

  // ── fetch cell data ──────────────────────────────────────────────────
  const fetchCellData = useCallback(async () => {
    try {
      const response = await axios.get(`${API_URL}/cell-locations`);
      const cell = response.data.find(c => c.cell_name === cellName);
      if (cell) {
        setCellData(cell);
      }
      setLoading(false);
    } catch {
      setLoading(false);
    }
  }, [cellName]);

  useEffect(() => {
    fetchCellData();
  }, [fetchCellData]);

  // ── parameter handlers ───────────────────────────────────────────────
  const handleParam = (key, value) => {
    setParams(prev => ({ ...prev, [key]: value }));
    setSimResult(null);
    setSimError(null);
  };

  // ── run Digital Twin simulation ───────────────────────────────────────
  const runSimulation = async () => {
    setSimLoading(true);
    setSimError(null);
    setSimResult(null);
    try {
      const response = await axios.post(`${API_URL}/digital-twin/simulate`, {
        cell_name: cellName,
        params,
      });
      setSimResult(response.data);
    } catch (err) {
      setSimError(
        err.response?.data?.error || 'Simulation failed — check that the backend is running.'
      );
    } finally {
      setSimLoading(false);
    }
  };

  // ── reset parameters ─────────────────────────────────────────────────
  const resetParams = () => {
    setParams({ tilt_new: 6, rs_power_delta: 0, a3_offset: 0 });
    setSimResult(null);
    setSimError(null);
  };

  // ── helpers ──────────────────────────────────────────────────────────
  const deltaClass = (val) => {
    if (val === 0) return '';
    return val > 0 ? 'delta-pos' : 'delta-neg';
  };

  const deltaSign = (val) => (val > 0 ? '+' : '');

  // For health/UEI/coverage/efficiency: positive delta = improvement
  const healthDeltaClass = (val) => {
    if (val === 0) return '';
    return val > 0 ? 'delta-improvement' : 'delta-degradation';
  };

  // For congestion/PRB: positive delta = degradation
  const congestionDeltaClass = (val) => {
    if (val === 0) return '';
    return val > 0 ? 'delta-degradation' : 'delta-improvement';
  };

  const statusClass = (status) => {
    switch ((status || '').toLowerCase()) {
      case 'good':  return 'status-good';
      case 'watch': return 'status-watch';
      case 'alert': return 'status-alert';
      default:      return '';
    }
  };

  if (loading) return <div className="cell-management loading">Loading cell data…</div>;
  if (!cellData) return <div className="cell-management error">Cell not found</div>;

  const tiltLabel = () => {
    const d = params.tilt_new - 6;
    if (Math.abs(d) < 0.05) return 'Neutral (6°)';
    if (d > 0) return `${d.toFixed(1)}° extra Downtilt`;
    return `${Math.abs(d).toFixed(1)}° Uptilt`;
  };

  const tiltLabelCls = () => {
    const d = params.tilt_new - 6;
    if (Math.abs(d) < 0.05) return 'neutral';
    return d > 0 ? 'downtilt' : 'uptilt';
  };

  return (
    <div className="cell-management">
      {/* ── Header ──────────────────────────────────────────────────── */}
      <div className="management-header">
        <button className="back-button" onClick={() => navigate('/')}>
          ← Back to Dashboard
        </button>
        <div className="header-title-row">
          <h1>Digital Twin — {cellName}</h1>
          <span className="dt-badge">SIMULATION MODE</span>
        </div>
        <p className="header-subtitle">
          Adjust parameters below and run the simulation to preview KPI impact
          before applying any change to the live network.
        </p>
      </div>

      <div className="management-content">
        {/* ── Current Status ──────────────────────────────────────── */}
        <div className="status-card">
          <div className="status-card-header">
            <h2>Live Cell KPIs</h2>
            <div className={`overall-health-badge ${statusClass(cellData.kpi_cell_status)}`}>
              <span className="health-score">{cellData.kpi_composite_health ?? '—'}</span>
              <span className="health-label">/ 100 — {cellData.kpi_cell_status ?? cellData.state.charAt(0).toUpperCase() + cellData.state.slice(1)}</span>
            </div>
          </div>
          <div className="status-grid">
            <div className="status-item">
              <span className="label">Congestion Risk</span>
              <span className={`value kpi-score ${cellData.kpi_congestion_label === 'High' ? 'kpi-bad' : cellData.kpi_congestion_label === 'Medium' ? 'kpi-warn' : 'kpi-good'}`}>
                {cellData.kpi_congestion_risk ?? '—'}
              </span>
              <span className="kpi-sub">{cellData.kpi_congestion_label ?? '—'}</span>
            </div>
            <div className="status-item">
              <span className="label">User Experience Index</span>
              <span className={`value kpi-score ${(cellData.kpi_uei ?? 0) >= 70 ? 'kpi-good' : (cellData.kpi_uei ?? 0) >= 45 ? 'kpi-warn' : 'kpi-bad'}`}>
                {cellData.kpi_uei ?? '—'}
              </span>
              <span className="kpi-sub">{cellData.cqi_modulation ?? cellData.kpi_cqi_modulation ?? '—'}</span>
            </div>
            <div className="status-item">
              <span className="label">Coverage Quality</span>
              <span className={`value kpi-score ${(cellData.kpi_coverage_quality ?? 0) >= 70 ? 'kpi-good' : (cellData.kpi_coverage_quality ?? 0) >= 45 ? 'kpi-warn' : 'kpi-bad'}`}>
                {cellData.kpi_coverage_quality ?? '—'}
              </span>
              <span className="kpi-sub">TA zone: {cellData.kpi_ta_zone ?? '—'} · {cellData.kpi_ta_distance_m != null ? `${Math.round(cellData.kpi_ta_distance_m)} m` : '—'}</span>
            </div>
            <div className="status-item">
              <span className="label">Cell Efficiency</span>
              <span className={`value kpi-score ${(cellData.kpi_cell_efficiency ?? 0) >= 70 ? 'kpi-good' : (cellData.kpi_cell_efficiency ?? 0) >= 45 ? 'kpi-warn' : 'kpi-bad'}`}>
                {cellData.kpi_cell_efficiency ?? '—'}
              </span>
              <span className="kpi-sub">Throughput / PRB ratio</span>
            </div>
            <div className="status-item">
              <span className="label">PRB Load</span>
              <span className={`value kpi-score ${(cellData.resource_blocks ?? 0) > 80 ? 'kpi-bad' : (cellData.resource_blocks ?? 0) > 60 ? 'kpi-warn' : 'kpi-good'}`}>
                {cellData.resource_blocks?.toFixed(1) ?? '—'}%
              </span>
              <span className="kpi-sub">Avg active users: {cellData.active_users}</span>
            </div>
            <div className="status-item">
              <span className="label">Throughput</span>
              <span className={`value kpi-score ${(cellData.throughput ?? 0) >= 15000 ? 'kpi-good' : (cellData.throughput ?? 0) >= 10000 ? 'kpi-warn' : 'kpi-bad'}`}>
                {Math.round(cellData.throughput ?? 0).toLocaleString()}
              </span>
              <span className="kpi-sub">kbps · CQI {cellData.cqi} ({cellData.kpi_cqi_modulation ?? '—'})</span>
            </div>
          </div>
        </div>

        {/* ── Parameter + Simulation grid ─────────────────────────── */}
        <div className="config-comparison-grid">
          {/* ── Left: Parameter Controls ─────────────────────────── */}
          <div className="config-card">
            <h2>Parameter Configuration</h2>

            <div className="config-controls">
              {/* ── Parameter 1: Electrical Tilt ──────────────────── */}
              <div className="control-group">
                <div className="param-header">
                  <label>Parameter 1 — Electrical Tilt</label>
                  <span className="param-unit">{params.tilt_new.toFixed(1)}°</span>
                </div>
                <p className="param-desc">
                  Controls vertical antenna beam orientation. Most impactful parameter — affects
                  coverage footprint and inter-cell interference.
                </p>
                <div className="tilt-badge-row">
                  <span className={`tilt-label ${tiltLabelCls()}`}>{tiltLabel()}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="20"
                  step="0.5"
                  value={params.tilt_new}
                  onChange={e => handleParam('tilt_new', parseFloat(e.target.value))}
                />
                <div className="range-labels">
                  <span>0° (Max Uptilt)</span>
                  <span>6° (Baseline)</span>
                  <span>20° (Max Downtilt)</span>
                </div>
              </div>

              {/* ── Parameter 2: RS Power Offset ──────────────────── */}
              <div className="control-group">
                <div className="param-header">
                  <label>Parameter 2 — Reference Signal Power Offset</label>
                  <span className={`param-unit ${params.rs_power_delta > 0 ? 'val-positive' : params.rs_power_delta < 0 ? 'val-negative' : ''}`}>
                    {params.rs_power_delta > 0 ? '+' : ''}{params.rs_power_delta} dBm
                  </span>
                </div>
                <p className="param-desc">
                  Scales received signal strength. Higher power improves RSRP, CQI, and throughput,
                  but increases neighbour interference. Range limited to ±3 dBm (EIRP budget).
                </p>
                <input
                  type="range"
                  min="-6"
                  max="6"
                  step="0.5"
                  value={params.rs_power_delta}
                  onChange={e => handleParam('rs_power_delta', parseFloat(e.target.value))}
                />
                <div className="range-labels">
                  <span>−6 dBm</span>
                  <span>0 (No change)</span>
                  <span>+6 dBm</span>
                </div>
              </div>

              {/* ── Parameter 3: A3 Handover Offset ───────────────── */}
              <div className="control-group">
                <div className="param-header">
                  <label>Parameter 3 — A3 Handover Offset</label>
                  <span className={`param-unit ${params.a3_offset < 0 ? 'val-positive' : params.a3_offset > 0 ? 'val-negative' : ''}`}>
                    {params.a3_offset > 0 ? '+' : ''}{params.a3_offset} dB
                  </span>
                </div>
                <p className="param-desc">
                  Load-balancing threshold. Negative offset triggers earlier handover (offloads traffic).
                  Positive offset retains users longer. Offload is only safe if neighbour PRB &lt; 70%.
                </p>
                <input
                  type="range"
                  min="-6"
                  max="6"
                  step="1"
                  value={params.a3_offset}
                  onChange={e => handleParam('a3_offset', parseInt(e.target.value))}
                />
                <div className="range-labels">
                  <span>−6 dB (Offload)</span>
                  <span>0 (Neutral)</span>
                  <span>+6 dB (Retain)</span>
                </div>
              </div>
            </div>

            <div className="action-buttons">
              <button className="simulate-button" onClick={runSimulation} disabled={simLoading}>
                {simLoading ? 'Running Simulation…' : '▶  Run Digital Twin Simulation'}
              </button>
              <button className="reset-button" onClick={resetParams}>
                Reset
              </button>
            </div>
          </div>

          {/* ── Right: Simulation Results ─────────────────────────── */}
          {simError ? (
            <div className="comparison-card error-card">
              <h2>Simulation Error</h2>
              <div className="error-message">{simError}</div>
            </div>
          ) : simResult ? (
            <div className="comparison-card">
              <div className="result-header">
                <h2>Simulation Results</h2>
                <div className="confidence-row">
                  <span className={`confidence-badge ${CONFIDENCE_BADGE[simResult.confidence]?.cls}`}>
                    Confidence: {CONFIDENCE_BADGE[simResult.confidence]?.label}
                  </span>
                  {simResult.human_approval && (
                    <span className="approval-badge">⚠ Human Approval Required</span>
                  )}
                </div>
              </div>

              {/* KPI comparison table */}
              <div className="kpi-table-wrapper">
                <table className="kpi-table">
                  <thead>
                    <tr>
                      <th>KPI</th>
                      <th>Baseline</th>
                      <th>Simulated</th>
                      <th>Delta</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Composite Health</td>
                      <td><span className={statusClass(simResult.baseline.cell_status)}>{simResult.baseline.composite_health}</span></td>
                      <td><span className={statusClass(simResult.simulated.cell_status)}>{simResult.simulated.composite_health}</span></td>
                      <td><span className={healthDeltaClass(simResult.delta.composite_health)}>{deltaSign(simResult.delta.composite_health)}{simResult.delta.composite_health}</span></td>
                    </tr>
                    <tr>
                      <td>Cell Status</td>
                      <td><span className={statusClass(simResult.baseline.cell_status)}>{simResult.baseline.cell_status}</span></td>
                      <td><span className={statusClass(simResult.simulated.cell_status)}>{simResult.simulated.cell_status}</span></td>
                      <td>—</td>
                    </tr>
                    <tr>
                      <td>Congestion Risk</td>
                      <td>{simResult.baseline.congestion_risk} <em>({simResult.baseline.congestion_label})</em></td>
                      <td>{simResult.simulated.congestion_risk} <em>({simResult.simulated.congestion_label})</em></td>
                      <td><span className={congestionDeltaClass(simResult.delta.congestion_risk)}>{deltaSign(simResult.delta.congestion_risk)}{simResult.delta.congestion_risk}</span></td>
                    </tr>
                    <tr>
                      <td>User Experience Index</td>
                      <td>{simResult.baseline.uei}</td>
                      <td>{simResult.simulated.uei}</td>
                      <td><span className={healthDeltaClass(simResult.delta.uei)}>{deltaSign(simResult.delta.uei)}{simResult.delta.uei}</span></td>
                    </tr>
                    <tr>
                      <td>Coverage Quality</td>
                      <td>{simResult.baseline.coverage_quality}</td>
                      <td>{simResult.simulated.coverage_quality}</td>
                      <td><span className={healthDeltaClass(simResult.delta.coverage_quality)}>{deltaSign(simResult.delta.coverage_quality)}{simResult.delta.coverage_quality}</span></td>
                    </tr>
                    <tr>
                      <td>Cell Efficiency</td>
                      <td>{simResult.baseline.cell_efficiency}</td>
                      <td>{simResult.simulated.cell_efficiency}</td>
                      <td><span className={healthDeltaClass(simResult.delta.cell_efficiency)}>{deltaSign(simResult.delta.cell_efficiency)}{simResult.delta.cell_efficiency}</span></td>
                    </tr>
                    <tr>
                      <td>PRB Load (%)</td>
                      <td>{simResult.baseline.prb_load}</td>
                      <td>{simResult.simulated.prb_load}</td>
                      <td><span className={congestionDeltaClass(simResult.delta.prb_load)}>{deltaSign(simResult.delta.prb_load)}{simResult.delta.prb_load}</span></td>
                    </tr>
                    <tr>
                      <td>Active Users</td>
                      <td>{simResult.baseline.active_users}</td>
                      <td>{simResult.simulated.active_users}</td>
                      <td><span className={deltaClass(simResult.delta.active_users)}>{deltaSign(simResult.delta.active_users)}{simResult.delta.active_users}</span></td>
                    </tr>
                    <tr>
                      <td>Throughput (kbps)</td>
                      <td>{simResult.baseline.throughput_kbps.toLocaleString()}</td>
                      <td>{simResult.simulated.throughput_kbps.toLocaleString()}</td>
                      <td><span className={healthDeltaClass(simResult.delta.throughput_kbps)}>{deltaSign(simResult.delta.throughput_kbps)}{simResult.delta.throughput_kbps.toLocaleString()}</span></td>
                    </tr>
                    <tr>
                      <td>CQI</td>
                      <td>{simResult.baseline.cqi} <em>({simResult.baseline.cqi_modulation})</em></td>
                      <td>{simResult.simulated.cqi} <em>({simResult.simulated.cqi_modulation})</em></td>
                      <td><span className={healthDeltaClass(simResult.delta.cqi)}>{deltaSign(simResult.delta.cqi)}{simResult.delta.cqi}</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Applied params summary */}
              <div className="params-summary">
                <h3>Applied Parameters</h3>
                <div className="params-chips">
                  <span className="chip">Tilt: {simResult.inputs.tilt_new}° ({simResult.inputs.tilt_delta > 0 ? '+' : ''}{simResult.inputs.tilt_delta}° from baseline)</span>
                  <span className="chip">RS Power: {simResult.inputs.rs_power_delta > 0 ? '+' : ''}{simResult.inputs.rs_power_delta} dBm</span>
                  <span className="chip">A3 Offset: {simResult.inputs.a3_offset > 0 ? '+' : ''}{simResult.inputs.a3_offset} dB</span>
                  {simResult.reversible && (
                    <span className="chip reversible">✓ Reversible</span>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="comparison-card empty">
              <h2>Simulation Results</h2>
              <div className="empty-state">
                <div className="empty-icon">📡</div>
                <p>
                  Configure the three modifiable parameters (Electrical Tilt, Reference Signal Power,
                  A3 Handover Offset) and click <strong>Run Digital Twin Simulation</strong> to preview
                  the predicted KPI impact before applying any change to the live network.
                </p>
                <div className="empty-params-guide">
                  <div className="guide-item">
                    <strong>Electrical Tilt</strong> — Most impactful; controls beam focus and coverage area
                  </div>
                  <div className="guide-item">
                    <strong>RS Power Offset</strong> — Directly scales RSRP, CQI, and throughput
                  </div>
                  <div className="guide-item">
                    <strong>A3 Handover Offset</strong> — Indirectly controls PRB load via traffic offload
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ── Engineering Rules & Side Effects (full width) ─────── */}
        {simResult && simResult.warnings.length > 0 && (
          <div className="engineering-rules-card">
            <h2>Engineering Rules &amp; Side Effects</h2>
            <ul className="warnings-list">
              {simResult.warnings.map((w, i) => (
                <li key={i} className={`warning-item severity-${w.severity}`}>
                  <span className="warning-icon">{SEVERITY_ICON[w.severity]}</span>
                  <div className="warning-text">
                    <span className="warning-rule">[{w.rule.replace(/_/g, ' ')}]</span>
                    {' '}{w.message}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};

export default CellManagement;
