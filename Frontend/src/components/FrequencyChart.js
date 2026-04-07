import React from 'react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import './FrequencyChart.css';

const FrequencyChart = ({ data }) => {
  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="custom-tooltip">
          <p className="label">{label} MHz</p>
          <p style={{ color: payload[0].color }}>
            Avg Active Users: {payload[0].value}
          </p>
          {payload[0].payload.cell_count && (
            <p style={{ color: '#666' }}>
              Cell Count: {payload[0].payload.cell_count}
            </p>
          )}
        </div>
      );
    }
    return null;
  };

  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
        <XAxis 
          dataKey="band" 
          stroke="#000000" 
          style={{ fontSize: '0.75rem' }}
          label={{ value: 'Frequency Band (MHz)', position: 'insideBottom', offset: -5, fill: '#000000' }}
        />
        <YAxis 
          stroke="#000000" 
          style={{ fontSize: '0.75rem' }}
          label={{ value: 'Avg Active Users', angle: -90, position: 'insideLeft', fill: '#000000' }}
        />
        <Tooltip content={<CustomTooltip />} />
        <Bar 
          dataKey="avg_active_users" 
          fill="#ff8800"
          radius={[8, 8, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  );
};

export default FrequencyChart;
