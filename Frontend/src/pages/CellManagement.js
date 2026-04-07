import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import './CellManagement.css';

const API_URL = 'http://localhost:5000/api';

const CellManagement = () => {
  const { cellName } = useParams();
  const navigate = useNavigate();
  const [cellData, setCellData] = useState(null);
  const [originalConfig, setOriginalConfig] = useState(null);
  const [newConfig, setNewConfig] = useState({
    signal_power: 0,
    tilt: 0,
    frequency_band: ''
  });
  const [comparison, setComparison] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchCellData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cellName]);

  const fetchCellData = async () => {
    try {
      const response = await axios.get(`${API_URL}/cell-locations`);
      const cell = response.data.find(c => c.cell_name === cellName);
      
      if (cell) {
        setCellData(cell);
        const config = {
          signal_power: cell.signal_power || 20,
          tilt: cell.tilt || 6,
          frequency_band: cell.frequency_band || '1800'
        };
        setOriginalConfig(config);
        setNewConfig(config);
      }
      setLoading(false);
    } catch (error) {
      console.error('Error fetching cell data:', error);
      setLoading(false);
    }
  };

  const handleConfigChange = (param, value) => {
    setNewConfig(prev => ({
      ...prev,
      [param]: value
    }));
  };

  const calculateImpact = () => {
    if (!cellData || !originalConfig) return;

    const changes = [];
    let scoreChange = 0;

    // Signal Power Impact
    if (newConfig.signal_power !== originalConfig.signal_power) {
      const powerDiff = newConfig.signal_power - originalConfig.signal_power;
      if (powerDiff > 0) {
        changes.push(`Signal power increased by ${powerDiff} dBm - Coverage will improve`);
        scoreChange += 5;
      } else {
        changes.push(`Signal power decreased by ${Math.abs(powerDiff)} dBm - Coverage will reduce`);
        scoreChange -= 5;
      }
    }

    // Tilt Impact
    if (newConfig.tilt !== originalConfig.tilt) {
      const tiltDiff = newConfig.tilt - originalConfig.tilt;
      const absDiff = Math.abs(tiltDiff);
      
      if (tiltDiff > 0) {
        changes.push(`Tilt adjusted by ${absDiff}° downtilt - Coverage focused closer, improved signal at cell edge`);
        if (tiltDiff > 3) {
          changes.push('Significant downtilt may reduce coverage area');
          scoreChange -= 2;
        } else {
          scoreChange += 3;
        }
      } else {
        changes.push(`Tilt adjusted by ${absDiff}° uptilt - Coverage extended further, may impact nearby cells`);
        if (Math.abs(tiltDiff) > 3) {
          changes.push('Significant uptilt may cause interference with neighboring cells');
          scoreChange -= 2;
        } else {
          scoreChange += 2;
        }
      }
    }

    // Frequency Band Impact
    if (newConfig.frequency_band !== originalConfig.frequency_band) {
      changes.push(`Frequency band changed to ${newConfig.frequency_band} MHz`);
      const newFreq = parseInt(newConfig.frequency_band);
      const oldFreq = parseInt(originalConfig.frequency_band);
      
      if (newFreq > oldFreq) {
        changes.push('Higher frequency - Better capacity, shorter range');
        scoreChange += 2;
      } else {
        changes.push('Lower frequency - Better coverage, lower capacity');
        scoreChange += 3;
      }
    }

    // Calculate expected performance
    const currentPerformance = calculatePerformanceScore(cellData);
    const expectedPerformance = currentPerformance + scoreChange;

    setComparison({
      changes,
      currentScore: currentPerformance,
      expectedScore: expectedPerformance,
      recommendation: expectedPerformance > currentPerformance ? 'Better' : expectedPerformance < currentPerformance ? 'Worse' : 'Neutral'
    });
  };

  const calculatePerformanceScore = (cell) => {
    // Score calculation based on the same logic as cell state
    // State logic:
    // - POOR: resource_blocks > 90 OR active_users > 4 OR throughput < 4000
    // - WARNING: resource_blocks > 80 OR active_users > 1 OR throughput < 10000
    // - GOOD: otherwise
    
    let score = 100; // Start with perfect score
    
    // Throughput scoring (0-40 points deduction)
    if (cell.throughput < 4000) {
      score -= 40; // Critical - POOR state
    } else if (cell.throughput < 10000) {
      score -= 20; // WARNING state
    } else if (cell.throughput < 15000) {
      score -= 10; // Room for improvement
    }
    // else: Good throughput (>= 15000), no deduction

    // Resource blocks scoring (0-40 points deduction)
    if (cell.resource_blocks > 90) {
      score -= 40; // Critical - POOR state
    } else if (cell.resource_blocks > 80) {
      score -= 20; // WARNING state
    } else if (cell.resource_blocks > 70) {
      score -= 10; // Getting busy
    }
    // else: Good resource usage (<= 70), no deduction

    // Active users scoring (0-20 points deduction)
    if (cell.active_users > 4) {
      score -= 20; // Critical - POOR state
    } else if (cell.active_users > 1) {
      score -= 10; // WARNING state
    }
    // else: Low active users (<= 1), no deduction

    return Math.max(0, score); // Ensure score doesn't go below 0
  };

  if (loading) {
    return <div className="cell-management loading">Loading cell data...</div>;
  }

  if (!cellData) {
    return <div className="cell-management error">Cell not found</div>;
  }

  return (
    <div className="cell-management">
      <div className="management-header">
        <button className="back-button" onClick={() => navigate('/')}>
          ← Back to Dashboard
        </button>
        <h1>Manage Cell: {cellName}</h1>
      </div>

      <div className="management-content">
        {/* Current Status */}
        <div className="status-card">
          <h2>Current Status</h2>
          <div className="status-grid">
            <div className="status-item">
              <span className="label">State:</span>
              <span className={`value state-${cellData.state}`}>
                {cellData.state.toUpperCase()}
              </span>
            </div>
            <div className="status-item">
              <span className="label">Throughput:</span>
              <span className="value">{Math.round(cellData.throughput)} kbps</span>
            </div>
            <div className="status-item">
              <span className="label">Active Users:</span>
              <span className="value">{cellData.active_users}</span>
            </div>
            <div className="status-item">
              <span className="label">Resource Load:</span>
              <span className="value">{cellData.resource_blocks?.toFixed(1)}%</span>
            </div>
            <div className="status-item">
              <span className="label">Performance Score:</span>
              <span className="value score">{calculatePerformanceScore(cellData)}/100</span>
            </div>
          </div>
        </div>

        {/* Configuration and Comparison Grid */}
        <div className="config-comparison-grid">
          {/* Configuration Panel */}
          <div className="config-card">
            <h2>Adjust Configuration</h2>
            
            <div className="config-controls">
              <div className="control-group">
                <label>Signal Power (dBm)</label>
                <input
                  type="range"
                  min="10"
                  max="30"
                  value={newConfig.signal_power}
                  onChange={(e) => handleConfigChange('signal_power', parseFloat(e.target.value))}
                />
                <span className="value-display">{newConfig.signal_power} dBm</span>
              </div>

              <div className="control-group">
                <label>Antenna Tilt (degrees)</label>
                <div className="tilt-display">
                  <span className={`tilt-label ${newConfig.tilt < 6 ? 'uptilt' : newConfig.tilt > 6 ? 'downtilt' : 'neutral'}`}>
                    {newConfig.tilt < 6 ? `${(6 - newConfig.tilt).toFixed(1)}° Uptilt` : 
                     newConfig.tilt > 6 ? `${(newConfig.tilt - 6).toFixed(1)}° Downtilt` : 
                     'Neutral (6°)'}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="12"
                  step="0.5"
                  value={newConfig.tilt}
                  onChange={(e) => handleConfigChange('tilt', parseFloat(e.target.value))}
                />
                <div className="tilt-range-labels">
                  <span>0° (Max Uptilt)</span>
                  <span>6° (Neutral)</span>
                  <span>12° (Max Downtilt)</span>
                </div>
              </div>

              <div className="control-group">
                <label>Frequency Band (MHz)</label>
                <select
                  value={newConfig.frequency_band}
                  onChange={(e) => handleConfigChange('frequency_band', e.target.value)}
                >
                  <option value="800">800 (Band 20)</option>
                  <option value="1800">1800 (Band 3)</option>
                  <option value="2100">2100 (Band 1)</option>
                </select>
              </div>
            </div>

            <button className="analyze-button" onClick={calculateImpact}>
              Analyze Impact
            </button>
          </div>

          {/* Comparison Results */}
          {comparison ? (
            <div className="comparison-card">
              <h2>Impact Analysis</h2>
              
              <div className="comparison-scores">
                <div className="score-item">
                  <span className="label">Current Score</span>
                  <span className="score current">{comparison.currentScore}/100</span>
                </div>
                <div className="score-arrow">→</div>
                <div className="score-item">
                  <span className="label">Expected Score</span>
                  <span className={`score expected ${comparison.recommendation.toLowerCase()}`}>
                    {comparison.expectedScore}/100
                  </span>
                </div>
              </div>

              <div className={`recommendation ${comparison.recommendation.toLowerCase()}`}>
                <h3>Recommendation: {comparison.recommendation}</h3>
              </div>

              <div className="changes-list">
                <h4>Expected Changes:</h4>
                <ul>
                  {comparison.changes.map((change, index) => (
                    <li key={index}>{change}</li>
                  ))}
                </ul>
              </div>

              <button className="apply-button">
                Apply Configuration
              </button>
            </div>
          ) : (
            <div className="comparison-card empty">
              <h2>Impact Analysis</h2>
              <div className="empty-state">
                <p>Adjust configuration parameters and click "Analyze Impact" to see the predicted results.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default CellManagement;
