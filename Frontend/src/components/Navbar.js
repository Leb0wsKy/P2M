import React from 'react';
import { NavLink } from 'react-router-dom';

const LINKS = [
  { to: '/dashboard',  label: 'Dashboard' },
  { to: '/timeseries', label: 'Time Series' },
  { to: '/rush-hour',  label: 'Rush Hour' },
  { to: '/alerts',     label: 'Alerts' },
  { to: '/cells',      label: 'Cells' },
  { to: '/sites',      label: 'Sites' },
  { to: '/chatbot',       label: 'AI Chat' },
  { to: '/digital-twin',  label: 'Digital Twin' },
  { to: '/forecast',      label: 'Forecast' },
  { to: '/map',           label: 'Map' },
];

export default function Navbar() {
  return (
    <nav className="navbar">
      <NavLink to="/" className="nav-brand">⬡ P2M Analytics</NavLink>
      <div className="nav-links">
        {LINKS.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) => 'nav-link' + (isActive ? ' active' : '')}
          >
            {label}
          </NavLink>
        ))}
      </div>
      <div className="nav-live">
        <span className="live-dot" />
        Live
      </div>
    </nav>
  );
}
