import React from 'react';
import './KPICard.css';

const KPICard = ({ title, value, unit, icon }) => {
  return (
    <div className="kpi-card">
      <div className="kpi-icon">{icon}</div>
      <div className="kpi-content">
        <h3 className="kpi-title">{title}</h3>
        <div className="kpi-value">
          <span className="value">{value.toLocaleString()}</span>
          {unit && <span className="unit">{unit}</span>}
        </div>
      </div>
    </div>
  );
};

export default KPICard;
