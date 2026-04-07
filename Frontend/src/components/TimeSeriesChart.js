import React from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import './TimeSeriesChart.css';

const TimeSeriesChart = ({ data }) => {
  const CustomTooltip = ({ active, payload, label }) => {
    if (active && payload && payload.length) {
      return (
        <div className="custom-tooltip">
          <p className="label">{label}</p>
          {payload.map((entry, index) => {
            const name = entry.name;
            const val = entry.value;
            const withUnits =
              name.includes('Throughput') ? `${val.toLocaleString()} kbps` :
              name.includes('Users') ? `${val}` :
              name.includes('CQI') ? `${val}` : val;
            return (
              <p key={index} style={{ color: entry.color }}>
                {name}: {withUnits}
              </p>
            );
          })}
        </div>
      );
    }
    return null;
  };

  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={data} margin={{ top: 5, right: 20, left: 0, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e0e0e0" />
        <XAxis 
          dataKey="time" 
          stroke="#000000" 
          style={{ fontSize: '0.75rem' }}
        />
        {/* Left axis for throughput (kbps) */}
        <YAxis 
          yAxisId="left"
          stroke="#000000" 
          domain={[0, 'auto']}
          tickFormatter={(v) => (v >= 1000 ? `${Math.round(v/1000)}k` : v)}
          style={{ fontSize: '0.75rem' }}
        />
        {/* Right axis for Active Users and CQI */}
        <YAxis 
          yAxisId="right"
          orientation="right"
          stroke="#444444" 
          domain={[0, 'auto']}
          style={{ fontSize: '0.75rem' }}
        />
        <Tooltip content={<CustomTooltip />} />
        <Legend 
          wrapperStyle={{ fontSize: '0.875rem', color: '#000000' }}
          iconType="line"
        />
        <Line 
          yAxisId="left"
          type="monotone" 
          dataKey="avg_throughput" 
          stroke="#000000" 
          strokeWidth={2}
          name="Throughput (kbps)"
          dot={false}
          activeDot={{ r: 3 }}
        />
        <Line 
          yAxisId="right"
          type="monotone" 
          dataKey="avg_active_users" 
          stroke="#ff8800" 
          strokeWidth={2}
          name="Active Users"
          dot={false}
          activeDot={{ r: 3 }}
        />
        <Line 
          yAxisId="right"
          type="monotone" 
          dataKey="avg_cqi" 
          stroke="#666666" 
          strokeWidth={2}
          name="CQI"
          dot={false}
          activeDot={{ r: 3 }}
        />
      </LineChart>
    </ResponsiveContainer>
  );
};

export default TimeSeriesChart;
