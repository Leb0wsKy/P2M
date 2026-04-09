import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import './CellsAnalysis.css';

const API_URL = 'http://localhost:5000/api';

// Lightweight markdown renderer for LLM output
const MarkdownBlock = ({ text }) => {
  if (!text) return null;
  const lines = text.split('\n');
  let key = 0;
  const elements = [];
  let listItems = [];

  const flushList = () => {
    if (listItems.length) {
      elements.push(<ul key={key++}>{listItems}</ul>);
      listItems = [];
    }
  };

  const renderInline = (str) => {
    // Bold: **text**
    const parts = str.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((p, i) =>
      p.startsWith('**') && p.endsWith('**')
        ? <strong key={i}>{p.slice(2, -2)}</strong>
        : p
    );
  };

  for (const line of lines) {
    if (/^### /.test(line)) {
      flushList();
      elements.push(<h4 key={key++} className="md-h4">{line.slice(4)}</h4>);
    } else if (/^## /.test(line)) {
      flushList();
      elements.push(<h3 key={key++} className="md-h3">{line.slice(3)}</h3>);
    } else if (/^# /.test(line)) {
      flushList();
      elements.push(<h2 key={key++} className="md-h2">{line.slice(2)}</h2>);
    } else if (/^[-*] /.test(line) || /^\d+\. /.test(line)) {
      listItems.push(<li key={key++}>{renderInline(line.replace(/^[-*] /, '').replace(/^\d+\. /, ''))}</li>);
    } else if (line.trim() === '') {
      flushList();
      elements.push(<br key={key++} />);
    } else {
      flushList();
      elements.push(<p key={key++} className="md-p">{renderInline(line)}</p>);
    }
  }
  flushList();
  return <div className="markdown-content">{elements}</div>;
};

// ── KPI helpers ──────────────────────────────────────────────────────────────
const kpiStatus = (value, high, low) => {
  if (value === null || value === undefined) return '';
  if (value >= high) return 'good';
  if (value >= low)  return 'warning';
  return 'bad';
};

const kpiStatusInv = (value, low, high) => {
  // Inverted: lower is better (e.g. congestion risk)
  if (value === null || value === undefined) return '';
  if (value <= low)  return 'good';
  if (value <= high) return 'warning';
  return 'bad';
};

const healthLabel = (v) => v >= 70 ? 'Good' : v >= 45 ? 'Watch' : 'Alert';

const KpiGrid = ({ cell }) => (
  <div className="performance-details">
    <h3>KPI Overview</h3>
    <div className="metrics-grid">
      {/* Composite Health — the overall score */}
      <div className={`metric-card kpi-health ${kpiStatus(cell.kpi_composite_health, 70, 45)}`}>
        <span className="metric-label">Overall Health</span>
        <span className="metric-value">{cell.kpi_composite_health ?? 'N/A'}<span className="metric-unit">/100</span></span>
        <span className={`metric-status ${kpiStatus(cell.kpi_composite_health, 70, 45)}`}>
          {cell.kpi_composite_health != null ? healthLabel(cell.kpi_composite_health) : '—'}
        </span>
      </div>
      {/* Congestion Risk — lower is better */}
      <div className="metric-card">
        <span className="metric-label">Congestion Risk</span>
        <span className="metric-value">{cell.kpi_congestion_risk ?? 'N/A'}<span className="metric-unit">/100</span></span>
        <span className={`metric-status ${kpiStatusInv(cell.kpi_congestion_risk, 40, 70)}`}>
          {cell.kpi_congestion_label ?? '—'}
        </span>
      </div>
      {/* User Experience Index */}
      <div className="metric-card">
        <span className="metric-label">User Experience (UEI)</span>
        <span className="metric-value">{cell.kpi_uei ?? 'N/A'}<span className="metric-unit">/100</span></span>
        <span className={`metric-status ${kpiStatus(cell.kpi_uei, 70, 45)}`}>
          {cell.kpi_uei != null ? healthLabel(cell.kpi_uei) : '—'}
        </span>
      </div>
      {/* Coverage Quality */}
      <div className="metric-card">
        <span className="metric-label">Coverage Quality</span>
        <span className="metric-value">{cell.kpi_coverage_quality ?? 'N/A'}<span className="metric-unit">/100</span></span>
        <span className={`metric-status ${kpiStatus(cell.kpi_coverage_quality, 70, 45)}`}>
          {cell.kpi_coverage_quality != null ? healthLabel(cell.kpi_coverage_quality) : '—'}
        </span>
      </div>
      {/* Cell Efficiency */}
      <div className="metric-card">
        <span className="metric-label">Cell Efficiency</span>
        <span className="metric-value">{cell.kpi_cell_efficiency ?? 'N/A'}<span className="metric-unit">/100</span></span>
        <span className={`metric-status ${kpiStatus(cell.kpi_cell_efficiency, 70, 45)}`}>
          {cell.kpi_cell_efficiency != null ? healthLabel(cell.kpi_cell_efficiency) : '—'}
        </span>
      </div>
      {/* TA Zone */}
      <div className="metric-card">
        <span className="metric-label">Coverage Zone</span>
        <span className="metric-value">{cell.kpi_ta_distance_m != null ? `${Math.round(cell.kpi_ta_distance_m)} m` : 'N/A'}</span>
        <span className="metric-status info">{cell.kpi_ta_zone ?? '—'}</span>
      </div>
    </div>
  </div>
);

const AvgKpiGrid = ({ cells }) => {
  const avg = (field) => {
    const vals = cells.map(c => c[field]).filter(v => v != null);
    if (!vals.length) return null;
    return Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 100) / 100;
  };
  const health   = avg('kpi_composite_health');
  const congRisk = avg('kpi_congestion_risk');
  const uei      = avg('kpi_uei');
  const coverage = avg('kpi_coverage_quality');
  const effic    = avg('kpi_cell_efficiency');
  const taM      = avg('kpi_ta_distance_m');
  return (
    <div className="performance-details">
      <h3>Avg KPI Overview ({cells.length} cells)</h3>
      <div className="metrics-grid">
        <div className={`metric-card kpi-health ${kpiStatus(health, 70, 45)}`}>
          <span className="metric-label">Avg Overall Health</span>
          <span className="metric-value">{health ?? 'N/A'}<span className="metric-unit">/100</span></span>
          <span className={`metric-status ${kpiStatus(health, 70, 45)}`}>{health != null ? healthLabel(health) : '—'}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Avg Congestion Risk</span>
          <span className="metric-value">{congRisk ?? 'N/A'}<span className="metric-unit">/100</span></span>
          <span className={`metric-status ${kpiStatusInv(congRisk, 40, 70)}`}>{congRisk != null ? (congRisk <= 40 ? 'Low' : congRisk <= 70 ? 'Moderate' : 'High') : '—'}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Avg UEI</span>
          <span className="metric-value">{uei ?? 'N/A'}<span className="metric-unit">/100</span></span>
          <span className={`metric-status ${kpiStatus(uei, 70, 45)}`}>{uei != null ? healthLabel(uei) : '—'}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Avg Coverage Quality</span>
          <span className="metric-value">{coverage ?? 'N/A'}<span className="metric-unit">/100</span></span>
          <span className={`metric-status ${kpiStatus(coverage, 70, 45)}`}>{coverage != null ? healthLabel(coverage) : '—'}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Avg Cell Efficiency</span>
          <span className="metric-value">{effic ?? 'N/A'}<span className="metric-unit">/100</span></span>
          <span className={`metric-status ${kpiStatus(effic, 70, 45)}`}>{effic != null ? healthLabel(effic) : '—'}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Avg Coverage Distance</span>
          <span className="metric-value">{taM != null ? `${Math.round(taM)} m` : 'N/A'}</span>
          <span className="metric-status info">Avg TA</span>
        </div>
      </div>
    </div>
  );
};

const CellsAnalysis = () => {
  const navigate = useNavigate();
  const [cells, setCells] = useState([]);
  const [selectedCells, setSelectedCells] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [aiAnalysis, setAiAnalysis] = useState(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiCellsKey, setAiCellsKey] = useState(''); // tracks which cells the last analysis is for
  const dropdownRef = useRef(null);

  useEffect(() => {
    fetchCells();
  }, []);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsDropdownOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const fetchCells = async () => {
    try {
      const [cellsRes, kpisRes] = await Promise.all([
        axios.get(`${API_URL}/cell-locations`),
        axios.get(`${API_URL}/cell-kpis`),
      ]);
      const kpiMap = kpisRes.data; // { cellName: { kpi_* } }
      const merged = cellsRes.data.map(cell => ({
        ...cell,
        ...(kpiMap[cell.cell_name] || {}),
      }));
      setCells(merged);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching cells:', error);
      setLoading(false);
    }
  };

  const calculatePerformanceScore = (cell) => {
    let score = 100;
    
    if (cell.throughput < 4000) score -= 40;
    else if (cell.throughput < 10000) score -= 20;
    else if (cell.throughput < 15000) score -= 10;

    if (cell.resource_blocks > 90) score -= 40;
    else if (cell.resource_blocks > 80) score -= 20;
    else if (cell.resource_blocks > 70) score -= 10;

    if (cell.active_users > 4) score -= 20;
    else if (cell.active_users > 1) score -= 10;

    return Math.max(0, score);
  };

  const getRecommendations = (cell) => {
    const recommendations = [];
    
    // Throughput recommendations
    if (cell.throughput < 4000) {
      recommendations.push({
        priority: 'high',
        issue: 'Critical: Very Low Throughput',
        recommendation: 'Increase signal power and check for interference. Consider frequency band change to higher capacity band.',
        impact: 'Will significantly improve user experience'
      });
    } else if (cell.throughput < 10000) {
      recommendations.push({
        priority: 'medium',
        issue: 'Low Throughput',
        recommendation: 'Optimize signal power settings and review azimuth alignment.',
        impact: 'Will improve data rates'
      });
    }

    // Resource blocks recommendations
    if (cell.resource_blocks > 90) {
      recommendations.push({
        priority: 'high',
        issue: 'Critical: Cell Overload',
        recommendation: 'Urgent: Add new cell or offload traffic to neighboring cells. Consider carrier aggregation.',
        impact: 'Will reduce congestion and improve performance'
      });
    } else if (cell.resource_blocks > 80) {
      recommendations.push({
        priority: 'medium',
        issue: 'High Resource Usage',
        recommendation: 'Monitor closely and prepare for capacity expansion. Optimize load balancing.',
        impact: 'Will prevent future congestion'
      });
    }

    // Active users recommendations
    if (cell.active_users > 4) {
      recommendations.push({
        priority: 'high',
        issue: 'Too Many Active Users',
        recommendation: 'Implement load balancing to distribute users across neighboring cells.',
        impact: 'Will improve per-user throughput'
      });
    } else if (cell.active_users > 1) {
      recommendations.push({
        priority: 'low',
        issue: 'Moderate User Load',
        recommendation: 'Current load is manageable but monitor during peak hours.',
        impact: 'Preventive monitoring'
      });
    }

    // Signal power recommendations
    if (cell.signal_power < 15) {
      recommendations.push({
        priority: 'medium',
        issue: 'Low Signal Power',
        recommendation: 'Increase signal power to improve coverage and throughput.',
        impact: 'Will improve signal quality'
      });
    }

    // If everything is good
    if (recommendations.length === 0) {
      recommendations.push({
        priority: 'info',
        issue: 'Cell Operating Optimally',
        recommendation: 'No immediate actions required. Continue regular monitoring.',
        impact: 'Maintain current configuration'
      });
    }

    return recommendations;
  };

  const handleCellSelect = (cell) => {
    setAiAnalysis(null);
    setAiError(null);
    setAiCellsKey('');
    setSelectedCells(prev => {
      const isSelected = prev.some(c => c.cell_name === cell.cell_name);
      if (isSelected) {
        return prev.filter(c => c.cell_name !== cell.cell_name);
      } else {
        return [...prev, cell];
      }
    });
  };

  const handleRemoveCell = (cellName) => {
    setSelectedCells(prev => prev.filter(c => c.cell_name !== cellName));
  };

  const runAiAnalysis = async () => {
    if (!selectedCells.length) return;
    const key = selectedCells.map(c => c.cell_name).sort().join(',');
    setAiLoading(true);
    setAiError(null);
    setAiAnalysis(null);
    setAiCellsKey(key);
    try {
      const res = await axios.post(`${API_URL}/cell-analysis`, {
        cells: selectedCells.map(c => c.cell_name),
      });
      setAiAnalysis(res.data);
    } catch (err) {
      setAiError(err.response?.data?.error || 'Analysis agent unavailable. Make sure it is running on port 5002.');
    } finally {
      setAiLoading(false);
    }
  };

  const filteredCells = cells.filter(cell => 
    cell.cell_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    cell.enodeb_name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const calculateAverageMetrics = (cells) => {
    if (cells.length === 0) return null;
    
    const sum = cells.reduce((acc, cell) => ({
      throughput: acc.throughput + cell.throughput,
      resource_blocks: acc.resource_blocks + cell.resource_blocks,
      active_users: acc.active_users + cell.active_users,
      signal_power: acc.signal_power + cell.signal_power
    }), { throughput: 0, resource_blocks: 0, active_users: 0, signal_power: 0 });

    return {
      throughput: sum.throughput / cells.length,
      resource_blocks: sum.resource_blocks / cells.length,
      active_users: sum.active_users / cells.length,
      signal_power: sum.signal_power / cells.length
    };
  };

  const getCombinedRecommendations = (cells) => {
    const allRecs = [];
    cells.forEach(cell => {
      const recs = getRecommendations(cell);
      recs.forEach(rec => {
        allRecs.push({ ...rec, cellName: cell.cell_name });
      });
    });
    
    // Sort by priority: high > medium > low > info
    const priorityOrder = { high: 0, medium: 1, low: 2, info: 3 };
    return allRecs.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
  };

  if (loading) {
    return (
      <div className="cells-analysis loading">
        <div className="spinner"></div>
        <p>Loading cells data...</p>
      </div>
    );
  }

  return (
    <div className="cells-analysis">
      <h1>Cell Analysis</h1>
      <div className="analysis-wrapper">
        <div className="analysis-header">
          <div className="multi-select-container" ref={dropdownRef}>
            <div className="search-input-wrapper">
              <input
                type="text"
                className="cell-search-input"
                placeholder="Search cells..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
              <span className="search-icon">⌕</span>
            </div>
          
            <div className="cells-list-scrollable">
              {filteredCells.length === 0 ? (
                <div className="cell-item empty">No cells found</div>
              ) : (
                filteredCells.map(cell => (
                  <div
                    key={cell.cell_name}
                    className={`cell-item ${selectedCells.some(c => c.cell_name === cell.cell_name) ? 'selected' : ''}`}
                    onClick={() => handleCellSelect(cell)}
                  >
                    <input 
                      type="checkbox" 
                      checked={selectedCells.some(c => c.cell_name === cell.cell_name)}
                      onChange={() => {}}
                    />
                    <div className="cell-item-content">
                      <div className="cell-item-header">
                        <span className="cell-name">{cell.cell_name}</span>
                        <span className={`state-badge-small ${cell.state}`}>
                          {cell.state.toUpperCase()}
                        </span>
                      </div>
                      <span className="enodeb-name">{cell.enodeb_name}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="analysis-container">

          {selectedCells.length > 0 ? (
            <div className="analysis-panel">
              <div className="panel-header">
                <h2>
                {selectedCells.length === 1 
                  ? `Analysis: ${selectedCells[0].cell_name}` 
                  : `Combined Analysis: ${selectedCells.length} Cells`}
              </h2>
              <div className="panel-header-actions">
                {selectedCells.length === 1 && (
                  <button 
                    className="manage-button"
                    onClick={() => navigate(`/manage/${selectedCells[0].cell_name}`)}
                  >
                    Manage Configuration
                  </button>
                )}
                <button
                  className="ai-analysis-button"
                  onClick={runAiAnalysis}
                  disabled={aiLoading}
                >
                  {aiLoading ? 'Analysing…' : 'AI Analysis'}
                </button>
              </div>
            </div>

            {selectedCells.length === 1 ? (
              // Single cell view
              <>
                <KpiGrid cell={selectedCells[0]} />
              </>
            ) : (
              // Multiple cells view
              <>
                <div className="selected-cells-overview">
                  <h3>Selected Cells Overview</h3>
                  <div className="cells-list-compact">
                    {selectedCells.map(cell => (
                      <div key={cell.cell_name} className="cell-compact-card">
                        <div className="cell-compact-header">
                          <span className="cell-compact-name">{cell.cell_name}</span>
                          <span className={`state-badge-small ${cell.state}`}>{cell.state.toUpperCase()}</span>
                        </div>
                        <div className="cell-compact-metrics">
                          <span>Health: {cell.kpi_composite_health ?? 'N/A'}/100</span>
                          <span>UEI: {cell.kpi_uei ?? 'N/A'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <AvgKpiGrid cells={selectedCells} />

              </>
            )}

            {/* AI Analysis */}
            {(aiLoading || aiError || aiAnalysis) && (
              <div className="ai-analysis-panel">
                <div className="ai-panel-header">
                  <span className="ai-panel-icon">🤖</span>
                  <h3>AI Analysis</h3>
                  {aiAnalysis && (
                    <span className="ai-model-badge">{aiAnalysis.model}</span>
                  )}
                </div>

                {aiLoading && (
                  <div className="ai-loading">
                    <div className="ai-spinner" />
                    <p>The LLM is analysing {selectedCells.length > 1 ? `${selectedCells.length} cells` : selectedCells[0]?.cell_name}…<br/>
                    <small>This may take 20–60 s depending on your hardware.</small></p>
                  </div>
                )}

                {aiError && (
                  <div className="ai-error">
                    <strong>⚠ Error:</strong> {aiError}
                  </div>
                )}

                {aiAnalysis && !aiLoading && (
                  <>
                    {aiAnalysis.missing_cells?.length > 0 && (
                      <div className="ai-warning">
                        No data found for: {aiAnalysis.missing_cells.join(', ')}
                      </div>
                    )}
                    <MarkdownBlock text={aiAnalysis.analysis} />
                  </>
                )}
              </div>
            )}
          </div>
        ) : (
          <div className="analysis-panel empty">
            <div className="empty-state">
              <h3>Select Cells to Analyze</h3>
              <p>Use the search bar to find and select one or more cells to view their performance metrics and optimization recommendations.</p>
            </div>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};

export default CellsAnalysis;
