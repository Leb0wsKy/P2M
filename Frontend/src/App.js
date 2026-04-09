import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import axios from 'axios';
import './App.css';
import Navbar from './components/Navbar';
import Chatbot from './components/Chatbot';
import KPICard from './components/KPICard';
import TimeSeriesChart from './components/TimeSeriesChart';
import FrequencyChart from './components/FrequencyChart';
import CellMap from './components/CellMap';
import CellManagement from './pages/CellManagement';
import CellsAnalysis from './pages/CellsAnalysis';
import RushHour from './pages/RushHour';
import Alerts from './pages/Alerts';
import Landing from './pages/Landing';

const API_URL = 'http://localhost:5000/api';

function App() {
  const [kpis, setKpis] = useState(null);
  const [timeseries, setTimeseries] = useState([]);
  const [frequencyDist, setFrequencyDist] = useState([]);
  const [cellLocations, setCellLocations] = useState([]);
  const [cellKpis, setCellKpis] = useState({});
  const [loading, setLoading] = useState(true);
  const [availableDates, setAvailableDates] = useState([]);
  const [currentDate, setCurrentDate] = useState('');
  const [hourlyData, setHourlyData] = useState([]);
  const [freqDate, setFreqDate] = useState('');

  useEffect(() => {
    fetchInitialData();
  }, []);

  useEffect(() => {
    if (currentDate) {
      fetchHourlyData(currentDate);
    }
  }, [currentDate]);

  useEffect(() => {
    if (freqDate) {
      fetchFrequencyDistribution(freqDate);
    }
  }, [freqDate]);

  const fetchInitialData = async () => {
    try {
      const [kpiRes, cellRes, datesRes, cellKpisRes] = await Promise.all([
        axios.get(`${API_URL}/kpis`),
        axios.get(`${API_URL}/cell-locations`),
        axios.get(`${API_URL}/timeseries/dates`),
        axios.get(`${API_URL}/cell-kpis`),
      ]);

      setKpis(kpiRes.data);
      setCellLocations(cellRes.data);
      setCellKpis(cellKpisRes.data || {});
      
      const dates = datesRes.data;
      setAvailableDates(dates);
      if (dates.length > 0) {
        setCurrentDate(dates[0]); // Set to first date
        setFreqDate(dates[0]); // Set frequency chart to first date as well
      }
      
      setLoading(false);
    } catch (error) {
      console.error('Error fetching data:', error);
      setLoading(false);
    }
  };

  const fetchHourlyData = async (date) => {
    try {
      const res = await axios.get(`${API_URL}/timeseries/hourly?date=${date}`);
      setHourlyData(res.data);
    } catch (error) {
      console.error('Error fetching hourly data:', error);
    }
  };

  const fetchFrequencyDistribution = async (date) => {
    try {
      console.log('Fetching frequency distribution for date:', date);
      const res = await axios.get(`${API_URL}/frequency-distribution?date=${date}`);
      console.log('Received frequency distribution:', res.data);
      setFrequencyDist(res.data);
    } catch (error) {
      console.error('Error fetching frequency distribution:', error);
    }
  };

  const handlePrevDate = () => {
    const currentIndex = availableDates.indexOf(currentDate);
    if (currentIndex > 0) {
      setCurrentDate(availableDates[currentIndex - 1]);
    }
  };

  const handleNextDate = () => {
    const currentIndex = availableDates.indexOf(currentDate);
    if (currentIndex < availableDates.length - 1) {
      setCurrentDate(availableDates[currentIndex + 1]);
    }
  };

  const handlePrevFreqDate = () => {
    const currentIndex = availableDates.indexOf(freqDate);
    if (currentIndex > 0) {
      setFreqDate(availableDates[currentIndex - 1]);
    }
  };

  const handleNextFreqDate = () => {
    const currentIndex = availableDates.indexOf(freqDate);
    if (currentIndex < availableDates.length - 1) {
      setFreqDate(availableDates[currentIndex + 1]);
    }
  };

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner"></div>
        <p>Loading dashboard...</p>
      </div>
    );
  }

  return (
    <Router>
      <Routes>
        <Route path="/landing" element={<Landing />} />
        <Route path="/*" element={<DashboardLayout 
          loading={loading}
          kpis={kpis}
          cellLocations={cellLocations}
          cellKpis={cellKpis}
          hourlyData={hourlyData}
          currentDate={currentDate}
          availableDates={availableDates}
          onPrevDate={handlePrevDate}
          onNextDate={handleNextDate}
          frequencyDist={frequencyDist}
          freqDate={freqDate}
          onPrevFreqDate={handlePrevFreqDate}
          onNextFreqDate={handleNextFreqDate}
        />} />
      </Routes>
    </Router>
  );
};

const DashboardLayout = ({ loading, kpis, cellLocations, cellKpis, hourlyData, currentDate, availableDates, onPrevDate, onNextDate, frequencyDist, freqDate, onPrevFreqDate, onNextFreqDate }) => {
  return (
    <div className="app">
      <header className="header">
        <div className="header-content">
          <div className="header-left">
            <img src="/logo.png" alt="Logo" className="header-logo" />
            <h1>4G/LTE Network Dashboard</h1>
          </div>
          <Navbar />
        </div>
      </header>
      <Routes>
        <Route path="/" element={<Dashboard 
            loading={loading}
            kpis={kpis}
            cellLocations={cellLocations}
            cellKpis={cellKpis}
            hourlyData={hourlyData}
            currentDate={currentDate}
            availableDates={availableDates}
            onPrevDate={onPrevDate}
            onNextDate={onNextDate}
            frequencyDist={frequencyDist}
            freqDate={freqDate}
            onPrevFreqDate={onPrevFreqDate}
            onNextFreqDate={onNextFreqDate}
          />} />
        <Route path="/dashboard" element={<Dashboard 
            loading={loading}
            kpis={kpis}
            cellLocations={cellLocations}
            cellKpis={cellKpis}
            hourlyData={hourlyData}
            currentDate={currentDate}
            availableDates={availableDates}
            onPrevDate={onPrevDate}
            onNextDate={onNextDate}
            frequencyDist={frequencyDist}
            freqDate={freqDate}
            onPrevFreqDate={onPrevFreqDate}
            onNextFreqDate={onNextFreqDate}
          />} />
        <Route path="/cells-analysis" element={<CellsAnalysis />} />
        <Route path="/rush-hour" element={<RushHour />} />
        <Route path="/alerts" element={<Alerts />} />
        <Route path="/manage/:cellName" element={<CellManagement />} />
      </Routes>
      <Chatbot />
    </div>
  );
};

const Dashboard = ({ loading, kpis, cellLocations, cellKpis, hourlyData, currentDate, availableDates, onPrevDate, onNextDate, frequencyDist, freqDate, onPrevFreqDate, onNextFreqDate }) => {
  if (loading) {
    return (
      <div className="loading">
        <div className="spinner"></div>
        <p>Loading dashboard...</p>
      </div>
    );
  }

  return (
    <div className="dashboard-content">
      <main className="main-content">
        {/* KPI Cards */}
        <section className="kpi-section">
          <KPICard 
            title="Average PRB Utilization (DL)" 
            value={kpis?.avg_prb_utilization || 0}
            unit="%"
          />
          <KPICard 
            title="Average DL User Throughput" 
            value={(kpis?.avg_throughput || 0) / 1000}
            unit="Mbps"
          />
          <KPICard 
            title="Active DL Users" 
            value={kpis?.avg_active_users || 0}
            unit=""
          />
          <KPICard 
            title="Average CQI" 
            value={kpis?.avg_cqi || 0}
            unit=""
          />
          <KPICard 
            title="Overall DL Traffic Volume" 
            value={(kpis?.total_traffic_volume || 0) / 1024}
            unit="GB"
          />
        </section>

        {/* Main Map */}
        <section className="map-section">
          <div className="map-container">
            <h2>Network Cell Map</h2>
            <CellMap cells={cellLocations} cellKpis={cellKpis} availableDates={availableDates} />
          </div>
        </section>

        {/* Charts */}
        <section className="charts-section">
          <div className="chart-container">
            <div className="chart-header">
              <button 
                className="date-nav-btn" 
                onClick={onPrevDate}
                disabled={availableDates.indexOf(currentDate) === 0}
              >
                ◄
              </button>
              <h2>Network Performance Over Time - {currentDate}</h2>
              <button 
                className="date-nav-btn" 
                onClick={onNextDate}
                disabled={availableDates.indexOf(currentDate) === availableDates.length - 1}
              >
                ►
              </button>
            </div>
            <TimeSeriesChart data={hourlyData} />
          </div>

          <div className="chart-container chart-small">
            <div className="chart-header">
              <button 
                className="date-nav-btn" 
                onClick={onPrevFreqDate}
                disabled={availableDates.indexOf(freqDate) === 0}
              >
                ◄
              </button>
              <h2>Avg Active Users by Frequency Band - {freqDate}</h2>
              <button 
                className="date-nav-btn" 
                onClick={onNextFreqDate}
                disabled={availableDates.indexOf(freqDate) === availableDates.length - 1}
              >
                ►
              </button>
            </div>
            <FrequencyChart data={frequencyDist} key={`freq-${freqDate}`} />
          </div>
        </section>
      </main>

      <footer className="footer">
        <p>LTE Network Monitoring System • Last updated: {new Date().toLocaleTimeString()}</p>
      </footer>
    </div>
  );
};

export default App;
