import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import './Navbar.css';

const Navbar = () => {
  const location = useLocation();
  
  const isActive = (path) => {
    return location.pathname === path ? 'active' : '';
  };

  return (
    <nav className="navbar">
      <Link to="/" className={`nav-item ${isActive('/')}`}>
        Map
      </Link>
      <Link to="/cells-analysis" className={`nav-item ${isActive('/cells-analysis')}`}>
        Cells Analysis
      </Link>
      <Link to="/rush-hour" className={`nav-item ${isActive('/rush-hour')}`}>
        Rush Hour
      </Link>
      <Link to="/alerts" className={`nav-item ${isActive('/alerts')}`}>
        Alerts
      </Link>
    </nav>
  );
};

export default Navbar;
