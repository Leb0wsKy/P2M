import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import './CellsAnalysis.css';

const API_URL = 'http://localhost:5000/api';

const CellsAnalysis = () => {
  const navigate = useNavigate();
  const [cells, setCells] = useState([]);
  const [selectedCells, setSelectedCells] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [loading, setLoading] = useState(true);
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
      const response = await axios.get(`${API_URL}/cell-locations`);
      setCells(response.data);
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
              {selectedCells.length === 1 && (
                <button 
                  className="manage-button"
                  onClick={() => navigate(`/manage/${selectedCells[0].cell_name}`)}
                >
                  Manage Configuration
                </button>
              )}
            </div>

            {selectedCells.length === 1 ? (
              // Single cell view
              <>
                <div className="performance-details">
                  <h3>Performance Metrics</h3>
                  <div className="metrics-grid">
                    <div className="metric-card">
                      <span className="metric-label">Throughput</span>
                      <span className="metric-value">{Math.round(selectedCells[0].throughput)} kbps</span>
                      <span className={`metric-status ${selectedCells[0].throughput < 4000 ? 'bad' : selectedCells[0].throughput < 10000 ? 'warning' : 'good'}`}>
                        {selectedCells[0].throughput < 4000 ? 'Critical' : selectedCells[0].throughput < 10000 ? 'Warning' : 'Good'}
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-label">Resource Load</span>
                      <span className="metric-value">{selectedCells[0].resource_blocks.toFixed(1)}%</span>
                      <span className={`metric-status ${selectedCells[0].resource_blocks > 90 ? 'bad' : selectedCells[0].resource_blocks > 80 ? 'warning' : 'good'}`}>
                        {selectedCells[0].resource_blocks > 90 ? 'Critical' : selectedCells[0].resource_blocks > 80 ? 'Warning' : 'Good'}
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-label">Active Users</span>
                      <span className="metric-value">{selectedCells[0].active_users}</span>
                      <span className={`metric-status ${selectedCells[0].active_users > 4 ? 'bad' : selectedCells[0].active_users > 1 ? 'warning' : 'good'}`}>
                        {selectedCells[0].active_users > 4 ? 'Critical' : selectedCells[0].active_users > 1 ? 'Warning' : 'Good'}
                      </span>
                    </div>
                    <div className="metric-card">
                      <span className="metric-label">Performance Score</span>
                      <span className="metric-value">{calculatePerformanceScore(selectedCells[0])}/100</span>
                      <span className={`metric-status ${calculatePerformanceScore(selectedCells[0]) < 60 ? 'bad' : calculatePerformanceScore(selectedCells[0]) < 80 ? 'warning' : 'good'}`}>
                        {calculatePerformanceScore(selectedCells[0]) < 60 ? 'Poor' : calculatePerformanceScore(selectedCells[0]) < 80 ? 'Fair' : 'Excellent'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="recommendations-section">
                  <h3>Optimization Recommendations</h3>
                  <div className="recommendations-list">
                    {getRecommendations(selectedCells[0]).map((rec, index) => (
                      <div key={index} className={`recommendation-card ${rec.priority}`}>
                        <div className="rec-header">
                          <span className={`priority-badge ${rec.priority}`}>
                            {rec.priority === 'high' ? 'HIGH' : rec.priority === 'medium' ? 'MEDIUM' : rec.priority === 'low' ? 'LOW' : 'INFO'}
                          </span>
                          <h4>{rec.issue}</h4>
                        </div>
                        <p className="rec-description">{rec.recommendation}</p>
                        <p className="rec-impact"><strong>Expected Impact:</strong> {rec.impact}</p>
                      </div>
                    ))}
                  </div>
                </div>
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
                          <span>Score: {calculatePerformanceScore(cell)}/100</span>
                          <span>Throughput: {Math.round(cell.throughput)} kbps</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="performance-details">
                  <h3>Average Performance Metrics</h3>
                  <div className="metrics-grid">
                    {(() => {
                      const avg = calculateAverageMetrics(selectedCells);
                      return (
                        <>
                          <div className="metric-card">
                            <span className="metric-label">Avg Throughput</span>
                            <span className="metric-value">{Math.round(avg.throughput)} kbps</span>
                            <span className={`metric-status ${avg.throughput < 4000 ? 'bad' : avg.throughput < 10000 ? 'warning' : 'good'}`}>
                              {avg.throughput < 4000 ? 'Critical' : avg.throughput < 10000 ? 'Warning' : 'Good'}
                            </span>
                          </div>
                          <div className="metric-card">
                            <span className="metric-label">Avg Resource Load</span>
                            <span className="metric-value">{avg.resource_blocks.toFixed(1)}%</span>
                            <span className={`metric-status ${avg.resource_blocks > 90 ? 'bad' : avg.resource_blocks > 80 ? 'warning' : 'good'}`}>
                              {avg.resource_blocks > 90 ? 'Critical' : avg.resource_blocks > 80 ? 'Warning' : 'Good'}
                            </span>
                          </div>
                          <div className="metric-card">
                            <span className="metric-label">Avg Active Users</span>
                            <span className="metric-value">{avg.active_users.toFixed(1)}</span>
                            <span className={`metric-status ${avg.active_users > 4 ? 'bad' : avg.active_users > 1 ? 'warning' : 'good'}`}>
                              {avg.active_users > 4 ? 'Critical' : avg.active_users > 1 ? 'Warning' : 'Good'}
                            </span>
                          </div>
                          <div className="metric-card">
                            <span className="metric-label">Avg Performance Score</span>
                            <span className="metric-value">
                              {Math.round(selectedCells.reduce((sum, cell) => sum + calculatePerformanceScore(cell), 0) / selectedCells.length)}/100
                            </span>
                            <span className={`metric-status ${
                              (selectedCells.reduce((sum, cell) => sum + calculatePerformanceScore(cell), 0) / selectedCells.length) < 60 ? 'bad' : 
                              (selectedCells.reduce((sum, cell) => sum + calculatePerformanceScore(cell), 0) / selectedCells.length) < 80 ? 'warning' : 'good'
                            }`}>
                              {(selectedCells.reduce((sum, cell) => sum + calculatePerformanceScore(cell), 0) / selectedCells.length) < 60 ? 'Poor' : 
                               (selectedCells.reduce((sum, cell) => sum + calculatePerformanceScore(cell), 0) / selectedCells.length) < 80 ? 'Fair' : 'Excellent'}
                            </span>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>

                <div className="recommendations-section">
                  <h3>Combined Optimization Recommendations</h3>
                  <div className="recommendations-list">
                    {getCombinedRecommendations(selectedCells).map((rec, index) => (
                      <div key={index} className={`recommendation-card ${rec.priority}`}>
                        <div className="rec-header">
                          <span className={`priority-badge ${rec.priority}`}>
                            {rec.priority === 'high' ? 'HIGH' : rec.priority === 'medium' ? 'MEDIUM' : rec.priority === 'low' ? 'LOW' : 'INFO'}
                          </span>
                          <div>
                            <h4>{rec.issue}</h4>
                            <span className="cell-tag">{rec.cellName}</span>
                          </div>
                        </div>
                        <p className="rec-description">{rec.recommendation}</p>
                        <p className="rec-impact"><strong>Expected Impact:</strong> {rec.impact}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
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
