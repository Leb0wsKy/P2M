import React, { useState, useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Polygon, Popup, Tooltip, CircleMarker, useMapEvents } from 'react-leaflet';
import { Link } from 'react-router-dom';
import axios from 'axios';
import 'leaflet/dist/leaflet.css';
import './CellMap.css';

const API_URL = 'http://localhost:5000/api';

// ── Close popup on zoom-out ──────────────────────────────────────────────
function ZoomWatcher() {
  const openZoomRef = React.useRef(null);
  useMapEvents({
    popupopen(e)  { openZoomRef.current = e.target.getZoom(); },
    popupclose()  { openZoomRef.current = null; },
    zoomend(e) {
      if (openZoomRef.current !== null && e.target.getZoom() < openZoomRef.current) {
        e.target.closePopup();
      }
    },
  });
  return null;
}

// ── Color utilities ───────────────────────────────────────────────────────
// Smooth HSL gradient 0→red, 100→green. Invert for congestion (0=good, 100=bad).
function gradientColor(value, invert = false) {
  if (value == null) return '#888888';
  const t = Math.min(100, Math.max(0, value)) / 100;
  // invert=false (health/UEI/coverage): high value → green (hue 120), low → red (hue 0)
  // invert=true  (congestion):          high value → red  (hue 0),   low → green (hue 120)
  const hue = invert ? (1 - t) * 120 : t * 120;
  return `hsl(${hue}, 80%, 40%)`;
}

const COLOR_BY_CONFIG = {
  health:     { key: 'kpi_composite_health',  label: 'Composite Health', invert: false },
  congestion: { key: 'kpi_congestion_risk',   label: 'Congestion Risk',  invert: true  },
  uei:        { key: 'kpi_uei',               label: 'User Experience',  invert: false },
  coverage:   { key: 'kpi_coverage_quality',  label: 'Coverage Quality', invert: false },
};

function getCellColor(kpis, colorBy) {
  if (!kpis) return '#888888';
  const cfg = COLOR_BY_CONFIG[colorBy];
  return gradientColor(kpis[cfg.key], cfg.invert);
}

// ── KPI tier badge ────────────────────────────────────────────────────────
// For metrics where higher = better, invert=false.
// For congestion where higher = worse, invert=true.
function kpiTier(value, invert = false) {
  if (value == null) return { text: 'N/A', color: '#888888' };
  // Badge text always describes the metric itself (LOW/MED/HIGH congestion, etc.)
  const text = value >= 70 ? 'HIGH' : value >= 45 ? 'MED' : 'LOW';
  // Badge color reflects whether this is good or bad:
  // For congestion (invert=true): HIGH congestion = bad (red), LOW = good (green)
  // For health/UEI/coverage: HIGH = good (green), LOW = bad (red)
  const effective = invert ? 100 - value : value;
  const color = effective >= 70 ? '#10b981' : effective >= 45 ? '#ff8800' : '#dc2626';
  return { text, color };
}

// ── Recommendation engine ─────────────────────────────────────────────────
function getRecommendation(kpis) {
  if (!kpis) return null;
  if (kpis.kpi_congestion_risk  >= 70) return 'Offload traffic — consider CA or adjacent sector rebalancing.';
  if (kpis.kpi_uei              <  45) return 'Low UEI — check CQI degradation or interference source.';
  if (kpis.kpi_coverage_quality <  45) return 'Weak coverage — adjust tilt or RSRP power budget.';
  if (kpis.kpi_cell_efficiency  <  45) return 'Low efficiency — verify scheduler config and HO boundaries.';
  if (kpis.kpi_composite_health >= 70) return 'Cell performing well. No immediate action required.';
  return 'Watch zone — review KPI trend before escalating.';
}

// ── Sector polygon (60° wedge, corrected for lat distortion) ─────────────
function createSectorPolygon(lat, lng, azimuth, radiusDeg = 0.008) {
  const BEAM_WIDTH = 60;
  const startAngle = azimuth - BEAM_WIDTH / 2;
  const endAngle   = azimuth + BEAM_WIDTH / 2;
  const cosLat     = Math.cos((lat * Math.PI) / 180);
  const points     = [[lat, lng]];
  for (let angle = startAngle; angle <= endAngle; angle += 2) {
    const rad = ((90 - angle) * Math.PI) / 180;
    points.push([
      lat + radiusDeg * Math.sin(rad),
      lng + radiusDeg * Math.cos(rad) / cosLat,
    ]);
  }
  points.push([lat, lng]);
  return points;
}

// ── Physical sector aggregation ─────────────────────────────────────────────
// Groups logical cells (same azimuth, different bands) into one physical sector.
// Key: enodeb_name + azimuth  →  one wedge on the map.
function buildPhysicalSectors(cells, activeKpis, colorBy) {
  const map = {};
  for (const cell of cells) {
    if (!cell.latitude || !cell.longitude) continue;
    const key = `${cell.enodeb_name}__${cell.azimuth}`;
    if (!map[key]) {
      map[key] = {
        key,
        enodeb_name: cell.enodeb_name,
        latitude:    cell.latitude,
        longitude:   cell.longitude,
        azimuth:     cell.azimuth,
        cells:       [],
      };
    }
    map[key].cells.push(cell);
  }
  return Object.values(map).map(sector => {
    const cfg = COLOR_BY_CONFIG[colorBy];
    // Worst = lowest health (or highest if metric is congestion)
    const worstCell = sector.cells.reduce((worst, c) => {
      const cv = activeKpis[c.cell_name]?.[cfg.key] ?? (cfg.invert ? 0 : 100);
      const wv = activeKpis[worst.cell_name]?.[cfg.key] ?? (cfg.invert ? 0 : 100);
      return cfg.invert ? (cv > wv ? c : worst) : (cv < wv ? c : worst);
    }, sector.cells[0]);
    const worstKpis  = activeKpis[worstCell.cell_name];
    const colorValue = worstKpis?.[cfg.key];
    return { ...sector, worstCell, color: gradientColor(colorValue, cfg.invert) };
  });
}

// ── Site aggregation ──────────────────────────────────────────────────────
function buildSites(cells, activeKpis) {
  const map = {};
  for (const cell of cells) {
    const s = cell.enodeb_name;
    if (!map[s]) {
      map[s] = { enodeb_name: s, latitude: cell.latitude, longitude: cell.longitude, cells: [], bands: new Set() };
    }
    map[s].cells.push(cell);
    map[s].bands.add(cell.frequency_band);
  }
  return Object.values(map).map(s => {
    const healthValues = s.cells
      .map(c => activeKpis[c.cell_name]?.kpi_composite_health)
      .filter(v => v != null);
    const avgHealth = healthValues.length
      ? healthValues.reduce((a, b) => a + b, 0) / healthValues.length
      : null;
    const worstCell = s.cells.reduce((worst, c) => {
      const h  = activeKpis[c.cell_name]?.kpi_composite_health ?? 100;
      const wh = activeKpis[worst?.cell_name]?.kpi_composite_health ?? 100;
      return h < wh ? c : worst;
    }, s.cells[0]);
    return {
      ...s,
      bands:      [...s.bands].sort((a, b) => Number(a) - Number(b)),
      avg_health: avgHealth != null ? Math.round(avgHealth * 10) / 10 : null,
      worst_cell: worstCell,
    };
  });
}

// ═════════════════════════════════════════════════════════════════════════════
// CellMap component
// ═════════════════════════════════════════════════════════════════════════════
const CellMap = ({ cells = [], cellKpis = {}, availableDates = [] }) => {
  // Controls
  const [colorBy,     setColorBy]     = useState('health');
  const [showSectors, setShowSectors] = useState(true);
  const [showSites,   setShowSites]   = useState(true);
  const [showPanel,   setShowPanel]   = useState(false);

  // Time dimension
  const [mapDate,         setMapDate]         = useState('');
  const [mapHour,         setMapHour]         = useState('');
  const [mapHours,        setMapHours]        = useState([]);
  const [snapshot,        setSnapshot]        = useState({});
  const [snapshotLoading, setSnapshotLoading] = useState(false);

  // Seed initial date
  useEffect(() => {
    if (availableDates.length && !mapDate) {
      setMapDate(availableDates[0]);
    }
  }, [availableDates]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch snapshot whenever date or hour changes
  useEffect(() => {
    if (!mapDate) return;
    const fetchSnapshot = async () => {
      setSnapshotLoading(true);
      try {
        const url = mapHour
          ? `${API_URL}/map/snapshot?date=${mapDate}&hour=${encodeURIComponent(mapHour)}`
          : `${API_URL}/map/snapshot?date=${mapDate}`;
        const [snapRes, tsRes] = await Promise.all([
          axios.get(url),
          mapHour ? Promise.resolve(null) : axios.get(`${API_URL}/timeseries/hourly?date=${mapDate}`),
        ]);
        setSnapshot(snapRes.data || {});
        if (tsRes) setMapHours(tsRes.data.map(r => r.time));
      } catch (_) {
        setSnapshot({});
      } finally {
        setSnapshotLoading(false);
      }
    };
    fetchSnapshot();
  }, [mapDate, mapHour]);

  // Active KPIs: snapshot merged over all-time (snapshot wins where available)
  const activeKpis = useMemo(() => {
    if (!Object.keys(snapshot).length) return cellKpis;
    return { ...cellKpis, ...snapshot };
  }, [snapshot, cellKpis]);

  const center = useMemo(() => {
    const valid = cells.filter(c => c.latitude && c.longitude);
    if (!valid.length) return [30.0, 31.2];
    return [
      valid.reduce((s, c) => s + c.latitude,  0) / valid.length,
      valid.reduce((s, c) => s + c.longitude, 0) / valid.length,
    ];
  }, [cells]);

  const sites = useMemo(() => buildSites(cells, activeKpis), [cells, activeKpis]);
  const physicalSectors = useMemo(() => buildPhysicalSectors(cells, activeKpis, colorBy), [cells, activeKpis, colorBy]);

  // Top 5 critical cells (lowest composite health)
  const criticalCells = useMemo(() =>
    [...cells]
      .map(c => ({ ...c, health: activeKpis[c.cell_name]?.kpi_composite_health ?? null }))
      .filter(c => c.health != null)
      .sort((a, b) => a.health - b.health)
      .slice(0, 5),
  [cells, activeKpis]);

  // ── Sub-components ────────────────────────────────────────────────────────
  const KpiBar = ({ label, value, invert = false, active = false }) => {
    const color = gradientColor(value, invert);
    const tier  = kpiTier(value, invert);
    return (
      <div className={`kpi-bar-row${active ? ' kpi-bar-row--active' : ''}`}>
        <div className="kpi-bar-header">
          <span className="kpi-bar-label">{label}{active && <span className="kpi-bar-active-dot" />}</span>
          <span className="kpi-tier-badge" style={{ background: tier.color }}>{tier.text}</span>
          <span className="kpi-bar-value" style={{ color }}>
            {value != null ? value.toFixed(1) : 'N/A'}
          </span>
        </div>
        <div className="kpi-bar-track">
          <div className="kpi-bar-fill" style={{ width: `${Math.min(value ?? 0, 100)}%`, background: color }} />
        </div>
      </div>
    );
  };

  const SectorPopupContent = ({ sector }) => {
    const cfg        = COLOR_BY_CONFIG[colorBy];
    const worstKpis  = activeKpis[sector.worstCell?.cell_name];
    const worstValue = worstKpis?.[cfg.key];
    const worstColor = gradientColor(worstValue, cfg.invert);
    return (
      <div className="cell-popup">
        <h3>{sector.enodeb_name} · {sector.azimuth}°</h3>
        <div className="health-score-banner" style={{ borderColor: worstColor }}>
          <span className="health-score-title">Worst · {cfg.label}</span>
          <span className="health-score-value" style={{ color: worstColor }}>
            {worstValue != null ? worstValue.toFixed(1) : '—'}
            <span className="health-score-max">/100</span>
          </span>
          <span className="health-score-badge" style={{ background: worstColor }}>
            {sector.cells.length} cell{sector.cells.length > 1 ? 's' : ''}
          </span>
        </div>

        <div className="popup-row">
          <span className="label">Azimuth:</span>
          <span className="value">{sector.azimuth}°</span>
        </div>
        <div className="popup-row">
          <span className="label">Bands:</span>
          <span className="value">
            {sector.cells.map(c => `${c.frequency_band} MHz`).join(', ')}
          </span>
        </div>

        <div className="kpi-bars-section">
          <div className="kpi-bars-title">Cells on this sector</div>
          {sector.cells.map(c => {
            const kpis      = activeKpis[c.cell_name];
            const activeVal = kpis?.[cfg.key];
            return (
              <div key={c.cell_name} className="sector-cell-row">
                <div className="sector-cell-header">
                  <span className="sector-cell-name">{c.cell_name}</span>
                  <span className="sector-cell-band">{c.frequency_band} MHz</span>
                  {activeVal != null && (
                    <span className="sector-cell-health" style={{ color: gradientColor(activeVal, cfg.invert) }}>
                      {activeVal.toFixed(1)}
                    </span>
                  )}
                </div>
                {kpis && (
                  <div className="sector-cell-bars">
                    <KpiBar label="Health"     value={kpis.kpi_composite_health}  active={colorBy === 'health'} />
                    <KpiBar label="Congestion" value={kpis.kpi_congestion_risk}   invert={true} active={colorBy === 'congestion'} />
                    <KpiBar label="UEI"        value={kpis.kpi_uei}               active={colorBy === 'uei'} />
                    <KpiBar label="Coverage"   value={kpis.kpi_coverage_quality}  active={colorBy === 'coverage'} />
                  </div>
                )}
                {kpis && (
                  <div className="popup-recommendation" style={{ marginBottom: '0.5rem' }}>
                    {getRecommendation(kpis)}
                  </div>
                )}
                <Link to={`/manage/${c.cell_name}`} className="manage-button-small">
                  Manage
                </Link>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const CellPopupContent = ({ cell }) => {
    const kpis   = activeKpis[cell.cell_name] ?? null;
    const health = kpis?.kpi_composite_health ?? null;
    const color  = gradientColor(health);
    const rec    = getRecommendation(kpis);
    return (
      <div className="cell-popup">
        <h3>{cell.cell_name}</h3>
        <div className="health-score-banner" style={{ borderColor: color }}>
          <span className="health-score-title">Composite Health</span>
          <span className="health-score-value" style={{ color }}>
            {health != null ? health.toFixed(1) : '—'}
            <span className="health-score-max">/100</span>
          </span>
          <span className="health-score-badge" style={{ background: color }}>
            {kpis?.kpi_cell_status ?? 'N/A'}
          </span>
        </div>

        <div className="popup-row">
          <span className="label">eNodeB:</span>
          <span className="value">{cell.enodeb_name}</span>
        </div>
        <div className="popup-row">
          <span className="label">Azimuth:</span>
          <span className="value">{cell.azimuth}°</span>
        </div>
        <div className="popup-row">
          <span className="label">Band:</span>
          <span className="value">{cell.frequency_band} MHz</span>
        </div>
        {kpis && (
          <>
            <div className="popup-row">
              <span className="label">TA Zone:</span>
              <span className="value">{kpis.kpi_ta_zone} ({kpis.kpi_ta_distance_m} m)</span>
            </div>
            <div className="popup-row">
              <span className="label">Modulation:</span>
              <span className="value">{kpis.kpi_cqi_modulation}</span>
            </div>
          </>
        )}

        <div className="kpi-bars-section">
          <div className="kpi-bars-title">KPI Breakdown</div>
          {kpis ? (
            <>
              <KpiBar label="Congestion Risk"  value={kpis.kpi_congestion_risk}  invert={true} />
              <KpiBar label="User Experience"  value={kpis.kpi_uei} />
              <KpiBar label="Coverage Quality" value={kpis.kpi_coverage_quality} />
              <KpiBar label="Cell Efficiency"  value={kpis.kpi_cell_efficiency} />
            </>
          ) : (
            <div className="kpi-error">No KPI data for this time window</div>
          )}
        </div>

        {rec && <div className="popup-recommendation">{rec}</div>}

        <Link to={`/manage/${cell.cell_name}`} className="manage-button">
          Manage Cell
        </Link>
      </div>
    );
  };

  const SitePopupContent = ({ site }) => {
    const color    = gradientColor(site.avg_health);
    const worstKpi = activeKpis[site.worst_cell?.cell_name];
    return (
      <div className="cell-popup site-popup">
        <h3>&#128205; {site.enodeb_name}</h3>
        <div className="health-score-banner" style={{ borderColor: color }}>
          <span className="health-score-title">Avg Site Health</span>
          <span className="health-score-value" style={{ color }}>
            {site.avg_health != null ? site.avg_health.toFixed(1) : '—'}
            <span className="health-score-max">/100</span>
          </span>
        </div>
        <div className="popup-row">
          <span className="label">Cells:</span>
          <span className="value">{site.cells.length}</span>
        </div>
        <div className="popup-row">
          <span className="label">Bands:</span>
          <span className="value">{site.bands.join(', ')} MHz</span>
        </div>
        <div className="popup-row">
          <span className="label">Worst cell:</span>
          <span className="value" style={{ color: '#dc2626', fontWeight: 700 }}>
            {site.worst_cell?.cell_name ?? '—'}
          </span>
        </div>
        {worstKpi && (
          <div className="popup-row">
            <span className="label">Worst health:</span>
            <span className="value" style={{ color: gradientColor(worstKpi.kpi_composite_health) }}>
              {worstKpi.kpi_composite_health?.toFixed(1)}
            </span>
          </div>
        )}
        <div className="site-cells-list">
          {site.cells.map(c => {
            const h = activeKpis[c.cell_name]?.kpi_composite_health;
            return (
              <span key={c.cell_name} className="site-cell-chip" style={{ borderColor: gradientColor(h) }}>
                {c.cell_name.replace(site.enodeb_name + '_', '')}
                {h != null && <span style={{ color: gradientColor(h), fontWeight: 700 }}> {h.toFixed(0)}</span>}
              </span>
            );
          })}
        </div>
      </div>
    );
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="map-wrapper">

      {/* ── Toolbar ── */}
      <div className="map-controls">
        <div className="map-control-group">
          <label className="map-control-label">Date</label>
          <select
            className="map-control-select"
            value={mapDate}
            onChange={e => { setMapDate(e.target.value); setMapHour(''); }}
          >
            {availableDates.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>

        <div className="map-control-group">
          <label className="map-control-label">Hour</label>
          <select
            className="map-control-select"
            value={mapHour}
            onChange={e => setMapHour(e.target.value)}
          >
            <option value="">All day</option>
            {mapHours.map(h => <option key={h} value={h}>{h}</option>)}
          </select>
        </div>

        <div className="map-control-group">
          <label className="map-control-label">Color by</label>
          <select
            className="map-control-select"
            value={colorBy}
            onChange={e => setColorBy(e.target.value)}
          >
            <option value="health">Composite Health</option>
            <option value="congestion">Congestion Risk</option>
            <option value="uei">User Experience</option>
            <option value="coverage">Coverage Quality</option>
          </select>
        </div>

        <div className="map-control-group">
          <label className="map-control-label">Layers</label>
          <div className="layer-toggles">
            <label className="layer-toggle">
              <input type="checkbox" checked={showSectors} onChange={e => setShowSectors(e.target.checked)} />
              Sectors
            </label>
            <label className="layer-toggle">
              <input type="checkbox" checked={showSites} onChange={e => setShowSites(e.target.checked)} />
              Sites
            </label>
          </div>
        </div>

        <button className="panel-toggle-btn" onClick={() => setShowPanel(p => !p)}>
          {showPanel ? '✕ Close' : '⚠ Critical'}
        </button>

        {snapshotLoading && <span className="snapshot-loading">loading…</span>}
      </div>

      <MapContainer center={center} zoom={12} style={{ height: '100%', width: '100%' }} zoomControl>
        <ZoomWatcher />
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          maxZoom={19}
        />

        {/* ── Sectors layer: one wedge per physical sector (azimuth group) ── */}
        {showSectors && physicalSectors.map(sector => {
          const points = createSectorPolygon(sector.latitude, sector.longitude, sector.azimuth);
          return (
            <Polygon
              key={`sector-${sector.key}`}
              positions={points}
              pathOptions={{ fillColor: sector.color, fillOpacity: 0.55, color: sector.color, weight: 2, opacity: 0.9 }}
            >
              <Tooltip direction="top" offset={[0, -8]} opacity={0.95}>
                <div className="cell-tooltip">
                  <strong>{sector.enodeb_name}</strong>
                  <span style={{ marginLeft: 4, color: '#888' }}>{sector.azimuth}°</span>
                  <span style={{ marginLeft: 6, color: sector.color }}>
                    &#9679; {sector.cells.length} cell{sector.cells.length > 1 ? 's' : ''}
                  </span>
                </div>
              </Tooltip>
              <Popup maxWidth={310}>
                <SectorPopupContent sector={sector} />
              </Popup>
            </Polygon>
          );
        })}

        {/* ── Sites layer ── */}
        {showSites && sites.map(site => (
          <CircleMarker
            key={`site-${site.enodeb_name}`}
            center={[site.latitude, site.longitude]}
            radius={11}
            pathOptions={{
              fillColor:   gradientColor(site.avg_health),
              fillOpacity: 0.9,
              color:       '#ffffff',
              weight:      2.5,
            }}
          >
            <Tooltip direction="top" opacity={0.95}>
              <div className="cell-tooltip">
                <strong>{site.enodeb_name}</strong>
                <span style={{ marginLeft: 4 }}>· {site.cells.length} cells</span>
              </div>
            </Tooltip>
            <Popup maxWidth={290}>
              <SitePopupContent site={site} />
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>

      {/* ── Critical cells side panel ── */}
      {showPanel && (
        <div className="critical-panel">
          <h4>⚠ Most Critical Cells</h4>
          {criticalCells.length === 0 && <p className="panel-empty">No KPI data available.</p>}
          {criticalCells.map(c => {
            const kpis = activeKpis[c.cell_name];
            return (
              <div key={c.cell_name} className="critical-row">
                <div className="critical-cell-name">{c.cell_name}</div>
                <div className="critical-kpi-row">
                  <span className="critical-health" style={{ color: gradientColor(c.health) }}>
                    Health {c.health?.toFixed(1)}
                  </span>
                  {kpis && (
                    <span className="critical-congestion-label">
                      {kpis.kpi_congestion_label} congestion
                    </span>
                  )}
                </div>
                {kpis && <div className="critical-rec">{getRecommendation(kpis)}</div>}
              </div>
            );
          })}
        </div>
      )}

      {/* ── Gradient legend ── */}
      <div className="map-legend">
        <div className="legend-title">{COLOR_BY_CONFIG[colorBy].label}</div>
        <div className="legend-gradient-bar"
          style={{
            background: COLOR_BY_CONFIG[colorBy].invert
              ? 'linear-gradient(to right, hsl(0,80%,40%), hsl(60,80%,40%), hsl(120,80%,40%))'
              : 'linear-gradient(to right, hsl(120,80%,40%), hsl(60,80%,40%), hsl(0,80%,40%))',
          }}
        />
        <div className="legend-gradient-labels">
          <span>{COLOR_BY_CONFIG[colorBy].invert ? 'Low' : 'Good'}</span>
          <span>50</span>
          <span>{COLOR_BY_CONFIG[colorBy].invert ? 'High' : 'Poor'}</span>
        </div>
      </div>
    </div>
  );
};

export default CellMap;
