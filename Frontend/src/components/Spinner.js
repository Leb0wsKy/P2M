import React from 'react';

export default function Spinner({ label = 'Loading…' }) {
  return (
    <div className="loading-screen">
      <div className="spinner" />
      <span className="t2 sm">{label}</span>
    </div>
  );
}
