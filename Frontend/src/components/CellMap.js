import React, { useState, useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Polygon, Popup, Tooltip } from 'react-leaflet';
import { Link } from 'react-router-dom';
import axios from 'axios';
import 'leaflet/dist/leaflet.css';
import './CellMap.css';

const API_URL = 'http://localhost:5000/api';

const CellMap = ({ cells }) => {
  const [snapshotKpis, setSnapshotKpis] = useState({});
  const [kpisLoading, setKpisLoading] = useState(false);
  const [availableDatetimes, setAvailableDatetimes] = useState([]);
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedTime, setSelectedTime] = useState('');

  // Derived: unique dates and times for the selected date
  const uniqueDates = useMemo(
    () => [...new Set(availableDatetimes.map((dt) => dt.split(' ')[0]))],
    [availableDatetimes]
  );
  const timesForDate = useMemo(
    () =>
      availableDatetimes
        .filter((dt) => dt.startsWith(selectedDate))
        .map((dt) => dt.split(' ')[1])
        .sort(),
    [availableDatetimes, selectedDate]
  );

  // Load available datetimes on mount and set first as default
  useEffect(() => {
    axios.get(`${API_URL}/map/datetimes`)
      .then((res) => {
        setAvailableDatetimes(res.data);
        if (res.data.length > 0) {
          const [date, time] = res.data[0].split(' ');
          setSelectedDate(date);
          setSelectedTime(time);
        }
      })
      .catch(() => {});
  }, []);

  // Fetch KPIs whenever selected datetime changes
  useEffect(() => {
    if (!selectedDate || !selectedTime) return;
    const datetime = `${selectedDate} ${selectedTime}`;
    setKpisLoading(true);
    axios.get(`${API_URL}/map/kpis`, { params: { datetime } })
      .then((res) => {
        if (res.data && !res.data.error) setSnapshotKpis(res.data);
      })
      .catch(() => {})
      .finally(() => setKpisLoading(false));
  }, [selectedDate, selectedTime]);

  // Calculate center of all cells
  const getCenter = () => {
    if (!cells || cells.length === 0) return [30.0, 31.2];
    
    const validCells = cells.filter(c => c.latitude && c.longitude);
    if (validCells.length === 0) return [30.0, 31.2];
    
    const avgLat = validCells.reduce((sum, c) => sum + c.latitude, 0) / validCells.length;
    const avgLng = validCells.reduce((sum, c) => sum + c.longitude, 0) / validCells.length;
    
    return [avgLat, avgLng];
  };

  // Create a sector polygon for cell coverage
  // Returns HPBW in degrees based on LTE frequency band
  const beamwidthForBand = (band) => {
    const highBands = [7, 38, 40, 41];
    return highBands.includes(Number(band)) ? 60 : 65;
  };

  // Returns the centre downlink frequency (MHz) for a given LTE band number.
  const freqForBand = (band) => {
    const map = { 20: 800, 8: 900, 3: 1800, 1: 2100, 7: 2600, 38: 2600, 40: 2300, 41: 2500 };
    return map[Number(band)] || 1800; // default to 1800 MHz (band 3 reference)
  };

  // Create a sector polygon.
  // Radius is derived from TA distance (kpi_ta_distance_m / 111000 degrees),
  // then corrected for frequency: lower bands propagate farther at equal path loss.
  // Correction: r_corrected = r_TA × (f_ref / f_band)^0.5  (ref = 1800 MHz)
  // Beamwidth is derived from the frequency band (65° or 60°).
  const createSectorPolygon = (lat, lng, azimuth, band, taDistanceM) => {
    const MIN_R     = 0.003;  // ~330 m minimum
    const MAX_R     = 0.025;  // ~2.8 km maximum
    const DEFAULT_R = 0.008;  // fallback when TA not yet available
    const REF_FREQ  = 1800;   // reference frequency (band 3, MHz)

    let radiusDeg = DEFAULT_R;
    if (taDistanceM && taDistanceM > 0) {
      const taRadius    = taDistanceM / 111000;
      const freqScale   = Math.sqrt(REF_FREQ / freqForBand(band));
      radiusDeg = Math.min(MAX_R, Math.max(MIN_R, taRadius * freqScale));
    }

    const beamWidth = beamwidthForBand(band);
    const points = [[lat, lng]];
    const startAngle = azimuth - beamWidth / 2;
    const endAngle   = azimuth + beamWidth / 2;

    for (let angle = startAngle; angle <= endAngle; angle += 3) {
      const radian = ((90 - angle) * Math.PI) / 180;
      const latOffset = radiusDeg * Math.sin(radian);
      const lngOffset = radiusDeg * Math.cos(radian) / Math.cos(lat * Math.PI / 180);
      points.push([lat + latOffset, lng + lngOffset]);
    }

    points.push([lat, lng]); // close sector
    return points;
  };

  const getStateColor = (state) => {
    switch (state) {
      case 'good':
        return '#22c55e'; // Green for good
      case 'warning':
        return '#ff8800'; // Orange for warning
      case 'poor':
        return '#ff0000'; // Red for poor
      default:
        return '#888888'; // Gray for unknown
    }
  };

  const getStateLabel = (state) => {
    switch (state) {
      case 'good':    return 'Good';
      case 'warning': return 'Warning';
      case 'poor':    return 'Poor';
      default:        return 'Unknown';
    }
  };

  const mapKpiStatus = (status) => {
    switch ((status || '').toLowerCase()) {
      case 'good':  return 'good';
      case 'watch': return 'warning';
      case 'alert': return 'poor';
      default:      return null;
    }
  };

  // Color for metrics where higher = better (UEI, coverage, efficiency, health)
  const getKpiColor = (value) => {
    if (value == null) return '#888888';
    if (value >= 70) return '#10b981';
    if (value >= 45) return '#ff8800';
    return '#dc2626';
  };

  // Color for congestion risk where higher = worse
  const getCongestionColor = (value) => {
    if (value == null) return '#888888';
    if (value >= 70) return '#dc2626';
    if (value >= 45) return '#ff8800';
    return '#10b981';
  };

  const getHealthLabel = (score) => {
    if (score == null) return 'N/A';
    if (score >= 70) return 'Good';
    if (score >= 45) return 'Watch';
    return 'Alert';
  };

  const KpiBar = ({ label, value, colorFn }) => {
    const color = colorFn(value);
    return (
      <div className="kpi-bar-row">
        <div className="kpi-bar-header">
          <span className="kpi-bar-label">{label}</span>
          <span className="kpi-bar-value" style={{ color }}>
            {value != null ? value.toFixed(1) : 'N/A'}
          </span>
        </div>
        <div className="kpi-bar-track">
          <div
            className="kpi-bar-fill"
            style={{ width: `${Math.min(value ?? 0, 100)}%`, background: color }}
          />
        </div>
      </div>
    );
  };

  return (
    <div className="cellmap-root">
      {/* Date / Time selector – outside map-wrapper so overflow:hidden doesn't clip the dropdown */}
      <div className="map-datetime-selector">
        <div className="map-selector-group">
          <label htmlFor="map-date-select">Date</label>
          <select
            id="map-date-select"
            value={selectedDate}
            onChange={(e) => {
              const newDate = e.target.value;
              setSelectedDate(newDate);
              const firstTime = availableDatetimes
                .find((dt) => dt.startsWith(newDate))
                ?.split(' ')[1] || '';
              setSelectedTime(firstTime);
            }}
          >
            {uniqueDates.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>
        <div className="map-selector-group">
          <label htmlFor="map-time-select">Time</label>
          <select
            id="map-time-select"
            value={selectedTime}
            onChange={(e) => setSelectedTime(e.target.value)}
          >
            {timesForDate.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </div>
        {kpisLoading && <span className="map-selector-loading">Loading KPIs…</span>}
      </div>

      <div className="map-wrapper">
        <MapContainer 
          center={getCenter()} 
          zoom={12} 
          style={{ height: '100%', width: '100%' }}
          zoomControl={true}
        >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />
        
        {cells && cells.map((cell, index) => {
          if (!cell.latitude || !cell.longitude) return null;
          
          const taM = snapshotKpis[cell.cell_name]?.kpi_ta_distance_m ?? null;

          const sectorPoints = createSectorPolygon(
            cell.latitude,
            cell.longitude,
            cell.azimuth || 0,
            cell.frequency_band,
            taM
          );
          
          return (
            <Polygon
              key={`${cell.cell_name}-${index}`}
              positions={sectorPoints}
              pathOptions={{
                fillColor: getStateColor(mapKpiStatus(snapshotKpis[cell.cell_name]?.kpi_cell_status) || cell.state),
                fillOpacity: 0.6,
                color: '#000000',
                weight: 2,
                opacity: 0.9
              }}
            >
              <Tooltip direction="top" offset={[0, -10]} opacity={0.95} permanent={false}>
                <div className="cell-tooltip">
                  <strong>{cell.cell_name}</strong>
                </div>
              </Tooltip>
              
              <Popup>
                <div className="cell-popup">
                  <h3>{cell.cell_name}</h3>

                  {(() => {
                    const kpis   = snapshotKpis[cell.cell_name] ?? null;
                    const health = kpis?.kpi_composite_health ?? null;

                    return (
                      <>
                        {/* Health Score banner */}
                        <div
                          className="health-score-banner"
                          style={{ borderColor: getKpiColor(health) }}
                        >
                          <span className="health-score-title">Composite Health</span>
                          {kpisLoading ? (
                            <span className="kpi-loading">Computing…</span>
                          ) : (
                            <span
                              className="health-score-value"
                              style={{ color: getKpiColor(health) }}
                            >
                              {health != null ? health.toFixed(1) : '—'}
                              <span className="health-score-max">/100</span>
                            </span>
                          )}
                          {!kpisLoading && (
                            <span
                              className="health-score-badge"
                              style={{ background: getKpiColor(health) }}
                            >
                              {getHealthLabel(health)}
                            </span>
                          )}
                        </div>

                        {/* Cell identity */}
                        <div className="popup-row">
                          <span className="label">eNodeB:</span>
                          <span className="value">{cell.enodeb_name}</span>
                        </div>
                        <div className="popup-row">
                          <span className="label">Azimuth:</span>
                          <span className="value">{cell.azimuth}°</span>
                        </div>
                        <div className="popup-row">
                          <span className="label">Frequency:</span>
                          <span className="value">{cell.frequency_band} MHz</span>
                        </div>

                        {/* KPI bars */}
                        <div className="kpi-bars-section">
                          <div className="kpi-bars-title">KPI Breakdown</div>
                          {kpisLoading && (
                            <div className="kpi-loading-bars">
                              <div className="kpi-skeleton" />
                              <div className="kpi-skeleton" />
                              <div className="kpi-skeleton" />
                              <div className="kpi-skeleton" />
                            </div>
                          )}
                          {!kpisLoading && kpis && (
                            <>
                              <KpiBar label="Congestion Risk"  value={kpis.kpi_congestion_risk}  colorFn={getCongestionColor} />
                              <KpiBar label="User Experience"  value={kpis.kpi_uei}               colorFn={getKpiColor} />
                              <KpiBar label="Coverage Quality" value={kpis.kpi_coverage_quality}  colorFn={getKpiColor} />
                              <KpiBar label="Cell Efficiency"  value={kpis.kpi_cell_efficiency}   colorFn={getKpiColor} />
                            </>
                          )}
                          {!kpisLoading && !kpis && (
                            <div className="kpi-error">KPIs unavailable</div>
                          )}
                        </div>
                      </>
                    );
                  })()}

                  <Link to={`/manage/${cell.cell_name}`} className="manage-button">
                    Manage Cell
                  </Link>
                </div>
              </Popup>
            </Polygon>
          );
        })}
      </MapContainer>
      
      <div className="map-legend">
        <h4>Cell Status</h4>
        <div className="legend-item">
          <span className="legend-color" style={{ background: '#22c55e' }}></span>
          <span>Good Performance</span>
        </div>
        <div className="legend-item">
          <span className="legend-color" style={{ background: '#ff8800' }}></span>
          <span>Warning</span>
        </div>
        <div className="legend-item">
          <span className="legend-color" style={{ background: '#ff0000' }}></span>
          <span>Poor Performance</span>
        </div>
      </div>
    </div>
    </div>
  );
};

export default CellMap;
