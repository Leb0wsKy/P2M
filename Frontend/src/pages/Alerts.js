import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import './Alerts.css';

const API_URL = 'http://localhost:5000/api';

const Alerts = () => {
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState('all');

  useEffect(() => {
    fetchAlerts();
  }, []);

  const fetchAlerts = async () => {
    try {
      const response = await axios.get(`${API_URL}/alerts`);
      setAlerts(response.data);
      setLoading(false);
    } catch (error) {
      console.error('Error fetching alerts:', error);
      setLoading(false);
    }
  };

  const getFilteredAlerts = () => {
    if (filterType === 'all') return alerts;
    return alerts.filter(alert => alert.severity === filterType);
  };

  const getSeverityColor = (severity) => {
    switch (severity) {
      case 'critical':
        return '#dc2626';
      case 'high':
        return '#f59e0b';
      case 'medium':
        return '#3b82f6';
      case 'low':
        return '#10b981';
      default:
        return '#6b7280';
    }
  };

  const getSeverityIcon = (severity) => {
    switch (severity) {
      case 'critical':
        return '!';
      case 'high':
        return '!';
      case 'medium':
        return 'i';
      case 'low':
        return 'i';
      default:
        return '';
    }
  };

  const formatTimestamp = (timestamp) => {
    const date = new Date(timestamp);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} min ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
    return date.toLocaleDateString();
  };

  const handleCellClick = (cellName) => {
    navigate(`/manage/${cellName}`);
  };

  if (loading) {
    return (
      <div className="alerts loading">
        <div className="spinner"></div>
        <p>Loading alerts...</p>
      </div>
    );
  }

  const filteredAlerts = getFilteredAlerts();
  const alertCounts = {
    all: alerts.length,
    critical: alerts.filter(a => a.severity === 'critical').length,
    high: alerts.filter(a => a.severity === 'high').length,
    medium: alerts.filter(a => a.severity === 'medium').length,
    low: alerts.filter(a => a.severity === 'low').length
  };

  return (
    <div className="alerts">
      <div className="alerts-container">
        <div className="page-header">
          <h1>Network Alerts</h1>
          <p>Recent alerts and optimization recommendations</p>
        </div>

        {/* Alert Summary */}
        <div className="alert-summary">
          <div className="summary-card critical">
            <div className="summary-info">
              <span className="summary-count">{alertCounts.critical}</span>
              <span className="summary-label">Critical</span>
            </div>
          </div>
          <div className="summary-card high">
            <div className="summary-info">
              <span className="summary-count">{alertCounts.high}</span>
              <span className="summary-label">High</span>
            </div>
          </div>
          <div className="summary-card medium">
            <div className="summary-info">
              <span className="summary-count">{alertCounts.medium}</span>
              <span className="summary-label">Medium</span>
            </div>
          </div>
          <div className="summary-card low">
            <div className="summary-info">
              <span className="summary-count">{alertCounts.low}</span>
              <span className="summary-label">Low</span>
            </div>
          </div>
        </div>

        {/* Filter Buttons */}
        <div className="filter-section">
          <button
            className={filterType === 'all' ? 'active' : ''}
            onClick={() => setFilterType('all')}
          >
            All Alerts ({alertCounts.all})
          </button>
          <button
            className={filterType === 'critical' ? 'active' : ''}
            onClick={() => setFilterType('critical')}
          >
            Critical ({alertCounts.critical})
          </button>
          <button
            className={filterType === 'high' ? 'active' : ''}
            onClick={() => setFilterType('high')}
          >
            High ({alertCounts.high})
          </button>
          <button
            className={filterType === 'medium' ? 'active' : ''}
            onClick={() => setFilterType('medium')}
          >
            Medium ({alertCounts.medium})
          </button>
          <button
            className={filterType === 'low' ? 'active' : ''}
            onClick={() => setFilterType('low')}
          >
            Low ({alertCounts.low})
          </button>
        </div>

        {/* Alerts List */}
        <div className="alerts-list">
          {filteredAlerts.length === 0 ? (
            <div className="no-alerts">
              <h3>No {filterType !== 'all' ? filterType : ''} alerts</h3>
              <p>Everything is running smoothly!</p>
            </div>
          ) : (
            filteredAlerts.map((alert) => (
              <div key={alert.id} className={`alert-card ${alert.severity}`}>
                <div className="alert-header">
                  <div className="alert-title-section">
                    <span className="alert-icon" style={{ color: getSeverityColor(alert.severity) }}>
                      {getSeverityIcon(alert.severity)}
                    </span>
                    <div>
                      <h3>{alert.title}</h3>
                      <div className="alert-categories">
                        {alert.categories && alert.categories.map((category, idx) => (
                          <span key={idx} className="category-badge">{category}</span>
                        ))}
                      </div>
                      <span className="alert-timestamp">{formatTimestamp(alert.timestamp)}</span>
                    </div>
                  </div>
                  <span className={`severity-badge ${alert.severity}`}>
                    {alert.severity.toUpperCase()}
                  </span>
                </div>

                <div className="alert-body">
                  <p className="alert-description">{alert.description}</p>
                  
                  <div className="alert-details">
                    <div className="detail-item">
                      <span className="detail-label">Affected Cell:</span>
                      <button 
                        className="cell-link"
                        onClick={() => handleCellClick(alert.cell_name)}
                      >
                        {alert.cell_name}
                      </button>
                    </div>
                    <div className="detail-item">
                      <span className="detail-label">eNodeB:</span>
                      <span className="detail-value">{alert.enodeb_name}</span>
                    </div>
                    {alert.metric_value && (
                      <div className="detail-item">
                        <span className="detail-label">Current Value:</span>
                        <span className="detail-value metric">{alert.metric_value}</span>
                      </div>
                    )}
                  </div>

                  <div className="optimization-section">
                    <h4>Recommended Optimization</h4>
                    <p className="optimization-method">{alert.optimization_method}</p>
                    {alert.expected_improvement && (
                      <p className="expected-improvement">
                        <strong>Expected Improvement:</strong> {alert.expected_improvement}
                      </p>
                    )}
                  </div>
                </div>

                <div className="alert-actions">
                  <button 
                    className="action-button primary"
                    onClick={() => handleCellClick(alert.cell_name)}
                  >
                    Manage Cell
                  </button>
                  <button className="action-button secondary">
                    Acknowledge
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default Alerts;
