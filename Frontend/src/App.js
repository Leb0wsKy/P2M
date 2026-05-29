import React from 'react';
import { BrowserRouter, Routes, Route, Outlet } from 'react-router-dom';
import Navbar      from './components/Navbar';
import Landing     from './pages/Landing';
import Dashboard   from './pages/Dashboard';
import TimeSeries  from './pages/TimeSeries';
import RushHour    from './pages/RushHour';
import Alerts      from './pages/Alerts';
import CellsAnalysis  from './pages/CellsAnalysis';
import CellManagement from './pages/CellManagement';
import Chatbot     from './pages/Chatbot';
import DigitalTwin from './pages/DigitalTwin';
import Forecast    from './pages/Forecast';
import CellMap     from './pages/CellMap';

function Layout() {
  return (
    <div className="app">
      <Navbar />
      <main className="main-content">
        <Outlet />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route element={<Layout />}>
          <Route path="/dashboard"  element={<Dashboard />} />
          <Route path="/timeseries" element={<TimeSeries />} />
          <Route path="/rush-hour"  element={<RushHour />} />
          <Route path="/alerts"     element={<Alerts />} />
          <Route path="/cells"      element={<CellsAnalysis />} />
          <Route path="/sites"      element={<CellManagement />} />
          <Route path="/chatbot"       element={<Chatbot />} />
          <Route path="/digital-twin"  element={<DigitalTwin />} />
          <Route path="/forecast"      element={<Forecast />} />
          <Route path="/map"           element={<CellMap />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
