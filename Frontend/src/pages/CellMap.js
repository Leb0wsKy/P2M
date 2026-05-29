import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CircleMarker,
  MapContainer,
  Polygon,
  Popup,
  TileLayer,
  Tooltip,
} from 'react-leaflet';
import axios from 'axios';
import 'leaflet/dist/leaflet.css';
import './CellMap.css';

const API = 'http://localhost:5000/api';
const FALLBACK_CENTER = [34.2, 9.8];
const SOUSSE_CENTER = [35.8256, 10.63699];

const BAND_FREQ = {
  1: 2100,
  3: 1800,
  7: 2600,
  8: 900,
  20: 800,
  38: 2600,
  40: 2300,
  41: 2500,
  78: 3500,
};

function toNumber(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function beamwidthForBand(band) {
  const b = Number(band);
  return [7, 38, 40, 41].includes(b) ? 60 : 65;
}

function healthColor(score) {
  const v = toNumber(score);
  if (v == null) return { fill: 'rgba(156,163,175,0.35)', stroke: '#9ca3af', label: 'Unknown' };
  if (v >= 70) return { fill: 'rgba(16,185,129,0.35)', stroke: '#10b981', label: 'Good' };
  if (v >= 45) return { fill: 'rgba(245,158,11,0.35)', stroke: '#f59e0b', label: 'Watch' };
  return { fill: 'rgba(239,68,68,0.35)', stroke: '#ef4444', label: 'Alert' };
}

function radiusForCell(cell) {
  const taMeters = toNumber(cell.kpi_ta_distance_m);
  if (taMeters == null) return 0.008;

  const taRadius = taMeters / 111000;
  const band = Number(cell.frequency_band);
  const freq = BAND_FREQ[band] || 1800;
  const corrected = taRadius * Math.sqrt(1800 / freq);

  return Math.min(0.025, Math.max(0.003, corrected));
}

function sectorPolygon(lat, lng, azimuth, beamwidth, radiusDeg) {
  const pts = [[lat, lng]];
  const start = azimuth - beamwidth / 2;
  const end = azimuth + beamwidth / 2;

  for (let a = start; a <= end; a += 5) {
    const rad = (a * Math.PI) / 180;
    const y = lat + radiusDeg * Math.cos(rad);
    const x = lng + radiusDeg * Math.sin(rad);
    pts.push([y, x]);
  }

  pts.push([lat, lng]);
  return pts;
}

function avgCenter(cells) {
  const valid = cells.filter((c) => toNumber(c.latitude) != null && toNumber(c.longitude) != null);
  if (!valid.length) return FALLBACK_CENTER;

  const sum = valid.reduce((acc, c) => {
    acc.lat += Number(c.latitude);
    acc.lng += Number(c.longitude);
    return acc;
  }, { lat: 0, lng: 0 });

  return [sum.lat / valid.length, sum.lng / valid.length];
}

function kpiBarClass(value) {
  const v = toNumber(value);
  if (v == null) return 'unknown';
  if (v >= 70) return 'good';
  if (v >= 45) return 'watch';
  return 'alert';
}

export default function CellMap() {
  const [cells, setCells] = useState([]);
  const [meta, setMeta] = useState(null);
  const [counts, setCounts] = useState({ total: 0, returned: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const bannerText = meta?.warning || 'Map coordinates are loaded from the current backend source.';

  useEffect(() => {
    let alive = true;
    setLoading(true);

    Promise.all([
      axios.get(`${API}/cell-locations?compact=1&limit=8000`),
      axios.get(`${API}/location-metadata`).catch(() => ({ data: null })),
    ])
      .then(([cellsResp, metaResp]) => {
        if (!alive) return;
        const payload = cellsResp.data || {};
        setCells(payload.cells || []);
        setCounts({
          total: Number(payload.total || (payload.cells || []).length),
          returned: Number(payload.returned || (payload.cells || []).length),
        });
        setMeta(metaResp.data || cellsResp.data?.metadata || null);
      })
      .catch(() => {
        if (!alive) return;
        setError('Failed to load cell locations. Make sure backend is running.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });

    return () => {
      alive = false;
    };
  }, []);

  const center = useMemo(() => avgCenter(cells), [cells]);
  const mapCenter = useMemo(
    () => (meta?.source === 'legacy_csv' ? SOUSSE_CENTER : center),
    [meta?.source, center]
  );
  const mapZoom = meta?.source === 'legacy_csv' ? 11 : 7;

  if (loading) {
    return (
      <div className="page">
        <div className="cellmap-loading">Loading synthetic map data...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="page">
        <div className="card" style={{ color: 'var(--red)' }}>{error}</div>
      </div>
    );
  }

  return (
    <div className="page cellmap-page">
      <div className="cellmap-banner">
        {bannerText}
      </div>

      {meta && (
        <div className="cellmap-meta">
          <span>Area: {meta.area}</span>
          <span>Bounds: [{meta.bounds?.minLat}, {meta.bounds?.maxLat}] / [{meta.bounds?.minLng}, {meta.bounds?.maxLng}]</span>
          <span>Rendered cells: {counts.returned.toLocaleString()} / {counts.total.toLocaleString()}</span>
        </div>
      )}

      <div className="cellmap-legend">
        <span><i className="dot good" /> Green: Good performance</span>
        <span><i className="dot watch" /> Orange: Watch / warning</span>
        <span><i className="dot alert" /> Red: Alert / poor performance</span>
        <span><i className="dot unknown" /> Gray: Unknown KPI</span>
        <span className="legend-note">Source: {meta?.source || 'unknown'}</span>
      </div>

      <div className="cellmap-card">
        <MapContainer
          key={`${meta?.source || 'default'}-${mapZoom}`}
          center={mapCenter}
          zoom={mapZoom}
          scrollWheelZoom
          style={{ height: '100%', width: '100%' }}
        >
          <TileLayer
            attribution='&copy; OpenStreetMap contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          {cells.map((cell) => {
            const lat = toNumber(cell.latitude);
            const lng = toNumber(cell.longitude);
            if (lat == null || lng == null) return null;

            const azimuth = toNumber(cell.azimuth) ?? 0;
            const beamwidth = beamwidthForBand(cell.frequency_band);
            const baseRadius = radiusForCell(cell);
            const radius = meta?.source === 'legacy_csv'
              ? Math.min(0.04, baseRadius * 1.8)
              : baseRadius;
            const polygon = sectorPolygon(lat, lng, azimuth, beamwidth, radius);
            const color = healthColor(cell.kpi_composite_health ?? cell.health_score);

            return (
              <React.Fragment key={cell.cell_name}>
                <Polygon
                  positions={polygon}
                  pathOptions={{ color: color.stroke, fillColor: color.fill, fillOpacity: 0.65, weight: 1.9, opacity: 0.95 }}
                >
                  <Tooltip direction="top" sticky>{cell.cell_name}</Tooltip>
                  <Popup className="cellmap-popup">
                    <div className="popup-card">
                      <h4>{cell.cell_name}</h4>
                      <div className="popup-site">{cell.site_name || cell.enodeb_name}</div>

                      <div className="popup-grid">
                        <div><span>Technology</span><b>{cell.technology || '4G'}</b></div>
                        <div><span>Band</span><b>{cell.frequency_band ?? '-'}</b></div>
                        <div><span>Azimuth</span><b>{cell.azimuth}°</b></div>
                        <div><span>Lat / Lng</span><b>{lat.toFixed(5)}, {lng.toFixed(5)}</b></div>
                      </div>

                      <div className="popup-kpis">
                        <div className="kpi-row-item">
                          <label>Health</label>
                          <div className={`bar ${kpiBarClass(cell.kpi_composite_health ?? cell.health_score)}`}>
                            <span style={{ width: `${Math.max(0, Math.min(100, Number(cell.kpi_composite_health ?? cell.health_score) || 0))}%` }} />
                          </div>
                          <em>{cell.kpi_composite_health ?? cell.health_score ?? '-'}</em>
                        </div>
                        <div className="kpi-row-item"><label>Congestion</label><em>{cell.kpi_congestion_risk ?? cell.congestion_score ?? '-'}</em></div>
                        <div className="kpi-row-item"><label>PRB Load</label><em>{cell.resource_blocks ?? cell.prb_load ?? '-'}</em></div>
                        <div className="kpi-row-item"><label>Throughput (kbps)</label><em>{cell.throughput ?? cell.avg_throughput_kbps ?? '-'}</em></div>
                        <div className="kpi-row-item"><label>Active Users</label><em>{cell.active_users ?? '-'}</em></div>
                      </div>

                      <div className="popup-footer">
                        <span className="synthetic-pill">{cell.is_synthetic_location ? 'Synthetic location' : 'Legacy dataset location'}</span>
                        <Link to={`/cells?cell=${encodeURIComponent(cell.cell_name)}`}>Manage Cell</Link>
                      </div>
                    </div>
                  </Popup>
                </Polygon>

                <CircleMarker
                  center={[lat, lng]}
                  radius={meta?.source === 'legacy_csv' ? 6 : 4}
                  pathOptions={{ color: '#0f172a', weight: 1.1, fillColor: color.stroke, fillOpacity: 1 }}
                />
              </React.Fragment>
            );
          })}
        </MapContainer>
      </div>
    </div>
  );
}
