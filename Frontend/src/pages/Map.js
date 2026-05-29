import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  MapContainer, TileLayer, CircleMarker, Polygon,
  Popup, useMap,
} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import axios from 'axios';

const API = 'http://localhost:5000/api';

// ── Colour helpers ────────────────────────────────────────────────────────────
const HEALTH_COLOR = {
  Good:    '#10b981',
  Watch:   '#f59e0b',
  Alert:   '#f97316',
  Unknown: '#64748b',
};

function healthColor(status) {
  return HEALTH_COLOR[status] ?? '#64748b';
}

// ── Sector cone geometry ──────────────────────────────────────────────────────
// Compute polygon points for a cell sector cone
// azimuth: degrees from North (clockwise), opening: half-angle degrees, radius: metres
const DEG = Math.PI / 180;
function sectorPolygon(lat, lng, azimuth, opening = 35, radiusM = 600) {
  const R = 6371000; // Earth radius in metres
  const pts = [[lat, lng]];
  for (let a = azimuth - opening; a <= azimuth + opening; a += 5) {
    const brg = a * DEG;
    const d   = radiusM / R;
    const lat2 = Math.asin(
      Math.sin(lat * DEG) * Math.cos(d) +
      Math.cos(lat * DEG) * Math.sin(d) * Math.cos(brg)
    ) / DEG;
    const lng2 = lng + Math.atan2(
      Math.sin(brg) * Math.sin(d) * Math.cos(lat * DEG),
      Math.cos(d) - Math.sin(lat * DEG) * Math.sin(lat2 * DEG)
    ) / DEG;
    pts.push([lat2, lng2]);
  }
  pts.push([lat, lng]);
  return pts;
}

// ── Map auto-fitter ───────────────────────────────────────────────────────────
function FitTunisia() {
  const map = useMap();
  useEffect(() => {
    map.fitBounds([[30.2, 7.5], [37.5, 11.6]], { padding: [20, 20] });
  }, [map]);
  return null;
}

// ── Legend component ──────────────────────────────────────────────────────────
function Legend() {
  return (
    <div style={{
      position: 'absolute', bottom: 32, right: 12, zIndex: 1000,
      background: 'rgba(15,23,42,0.92)', border: '1px solid rgba(255,255,255,0.1)',
      borderRadius: 8, padding: '10px 14px', fontSize: '0.75rem', color: '#cbd5e1',
      backdropFilter: 'blur(8px)', pointerEvents: 'none',
    }}>
      <div style={{ fontWeight: 700, marginBottom: 6, color: '#f1f5f9' }}>Site Health</div>
      {Object.entries(HEALTH_COLOR).map(([k, v]) => (
        <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
          <div style={{ width: 12, height: 12, borderRadius: '50%', background: v }} />
          {k}
        </div>
      ))}
      <div style={{ marginTop: 8, fontWeight: 700, color: '#f1f5f9' }}>Cells</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 3 }}>
        <div style={{ width: 12, height: 8, background: '#38bdf8', opacity: 0.5 }} /> 4G sector
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div style={{ width: 12, height: 8, background: '#a78bfa', opacity: 0.5 }} /> 5G sector
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function NetworkMap() {
  const [sites,        setSites]        = useState([]);
  const [loading,      setLoading]      = useState(true);
  const [error,        setError]        = useState(null);
  const [filterHealth, setFilterHealth] = useState('all');
  const [filterTech,   setFilterTech]   = useState('all');
  const [alertsOnly,   setAlertsOnly]   = useState(false);
  const [showSectors,  setShowSectors]  = useState(true);
  const [date,         setDate]         = useState(null);
  const [stats,        setStats]        = useState({ total: 0, good: 0, watch: 0, alert: 0, withAlerts: 0 });

  // Load all site geo + KPI data once
  useEffect(() => {
    setLoading(true);
    axios.get(`${API}/map/sites`)
      .then(r => {
        setSites(r.data.sites);
        setDate(r.data.date);
        const s = r.data.sites;
        setStats({
          total:      s.length,
          good:       s.filter(x => x.health_status === 'Good').length,
          watch:      s.filter(x => x.health_status === 'Watch').length,
          alert:      s.filter(x => x.health_status === 'Alert').length,
          withAlerts: s.filter(x => x.has_alert).length,
        });
      })
      .catch(() => setError('Failed to load map data. Is the backend running?'))
      .finally(() => setLoading(false));
  }, []);

  // Filtered sites
  const visible = useMemo(() => {
    let out = sites;
    if (filterHealth !== 'all') out = out.filter(s => s.health_status === filterHealth);
    if (filterTech   !== 'all') out = out.filter(s => s.cells.some(c => c.technology === filterTech));
    if (alertsOnly)             out = out.filter(s => s.has_alert);
    return out;
  }, [sites, filterHealth, filterTech, alertsOnly]);

  if (loading) return (
    <div className="page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '80vh' }}>
      <div style={{ textAlign: 'center', color: 'var(--t2)' }}>
        <div style={{ fontSize: '2rem', marginBottom: 12 }}>⟳</div>
        Loading map data…
      </div>
    </div>
  );

  if (error) return (
    <div className="page">
      <div className="card" style={{ color: 'var(--red)', padding: '2rem', textAlign: 'center' }}>{error}</div>
    </div>
  );

  return (
    <div className="page" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>

      {/* ── Header ── */}
      <div className="flex-between">
        <div>
          <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>Network Map</h2>
          {date && <div style={{ fontSize: '0.78rem', color: 'var(--t3)', marginTop: 2 }}>KPIs as of {date} · {visible.length.toLocaleString()} sites shown</div>}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Health filter */}
          <select
            className="filter-select"
            value={filterHealth}
            onChange={e => setFilterHealth(e.target.value)}
          >
            <option value="all">All Health</option>
            <option value="Good">Good</option>
            <option value="Watch">Watch</option>
            <option value="Alert">Alert</option>
            <option value="Unknown">Unknown</option>
          </select>
          {/* Technology filter */}
          <select
            className="filter-select"
            value={filterTech}
            onChange={e => setFilterTech(e.target.value)}
          >
            <option value="all">4G + 5G</option>
            <option value="4G">4G only</option>
            <option value="5G">5G only</option>
          </select>
          {/* Alerts only toggle */}
          <button
            className={`btn btn-sm ${alertsOnly ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setAlertsOnly(v => !v)}
          >
            {alertsOnly ? '⚠ Alerts Only' : '⚠ Alerts Only'}
          </button>
          {/* Sector toggle */}
          <button
            className={`btn btn-sm ${showSectors ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setShowSectors(v => !v)}
          >
            Sectors {showSectors ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* ── Stats bar ── */}
      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        {[
          { label: 'Total Sites',  value: stats.total,      color: 'var(--t1)' },
          { label: 'Good',         value: stats.good,       color: '#10b981' },
          { label: 'Watch',        value: stats.watch,      color: '#f59e0b' },
          { label: 'Alert',        value: stats.alert,      color: '#f97316' },
          { label: 'With Alerts',  value: stats.withAlerts, color: '#ef4444' },
        ].map(({ label, value, color }) => (
          <div key={label} className="card" style={{ padding: '0.6rem 1rem', minWidth: 110, flex: '1 1 0' }}>
            <div style={{ fontSize: '0.7rem', color: 'var(--t3)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>{label}</div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color }}>{value.toLocaleString()}</div>
          </div>
        ))}
      </div>

      {/* ── Map ── */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', position: 'relative', height: '62vh', minHeight: 440 }}>
        <MapContainer
          center={[34.0, 9.5]}
          zoom={7}
          style={{ height: '100%', width: '100%', background: '#0f172a' }}
          zoomControl={true}
        >
          <FitTunisia />
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            opacity={0.35}
          />

          {visible.map(site => {
            const color = healthColor(site.health_status);
            const radius = site.has_alert ? 7 : 5;

            return (
              <React.Fragment key={site.site_name}>
                {/* Sector cones */}
                {showSectors && site.cells.map(cell => {
                  const coneColor = cell.technology === '5G' ? '#a78bfa' : '#38bdf8';
                  const pts = sectorPolygon(site.lat, site.lng, cell.azimuth);
                  return (
                    <Polygon
                      key={cell.cell_name}
                      positions={pts}
                      pathOptions={{
                        color: coneColor, fillColor: coneColor,
                        fillOpacity: cell.has_alert ? 0.45 : 0.2,
                        weight: 0.5, opacity: 0.6,
                      }}
                    />
                  );
                })}

                {/* Site marker */}
                <CircleMarker
                  center={[site.lat, site.lng]}
                  radius={radius}
                  pathOptions={{
                    color: site.has_alert ? '#ef4444' : color,
                    fillColor: color,
                    fillOpacity: 0.9,
                    weight: site.has_alert ? 2 : 1,
                  }}
                >
                  <Popup maxWidth={280}>
                    <div style={{ fontFamily: 'system-ui, sans-serif', fontSize: '0.82rem', lineHeight: 1.5 }}>
                      {/* Site header */}
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', marginBottom: 4 }}>
                        {site.site_name}
                      </div>
                      <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                        <span style={{
                          background: color + '33', color, border: `1px solid ${color}55`,
                          borderRadius: 12, padding: '1px 8px', fontSize: '0.72rem', fontWeight: 700,
                        }}>
                          {site.health_status}
                        </span>
                        {site.has_alert && (
                          <span style={{
                            background: '#ef444433', color: '#ef4444',
                            border: '1px solid #ef444455',
                            borderRadius: 12, padding: '1px 8px', fontSize: '0.72rem', fontWeight: 700,
                          }}>
                            ⚠ Alert
                          </span>
                        )}
                      </div>

                      {/* KPI rows */}
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                        <tbody>
                          {[
                            ['Health Score',   site.health_score != null ? site.health_score + ' / 100' : '—'],
                            ['Congestion',     site.congestion   != null ? site.congestion.toFixed(1) : '—'],
                            ['PRB Load',       site.prb          != null ? site.prb + ' %' : '—'],
                            ['Throughput',     site.throughput   != null ? Math.round(site.throughput / 1000) + ' Mbps' : '—'],
                          ].map(([k, v]) => (
                            <tr key={k}>
                              <td style={{ color: '#94a3b8', paddingRight: 8, paddingBottom: 2 }}>{k}</td>
                              <td style={{ fontWeight: 600 }}>{v}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      {/* Cell list */}
                      <div style={{ marginTop: 8, borderTop: '1px solid #334155', paddingTop: 6 }}>
                        <div style={{ fontWeight: 600, marginBottom: 4, color: '#94a3b8', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          Cells ({site.cells.length})
                        </div>
                        <div style={{ maxHeight: 90, overflowY: 'auto' }}>
                          {site.cells.map(c => (
                            <div key={c.cell_name} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', padding: '1px 0', borderBottom: '1px solid #1e293b' }}>
                              <span style={{ color: c.technology === '5G' ? '#a78bfa' : '#38bdf8', fontWeight: 600, minWidth: 28 }}>
                                {c.technology}
                              </span>
                              <span style={{ color: '#cbd5e1', flex: 1, padding: '0 4px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {c.cell_name}
                              </span>
                              <span style={{ color: '#94a3b8' }}>{c.azimuth}°</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </Popup>
                </CircleMarker>
              </React.Fragment>
            );
          })}
        </MapContainer>

        {/* Legend overlay */}
        <Legend />
      </div>

    </div>
  );
}
