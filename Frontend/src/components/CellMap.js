import React from 'react';
import { MapContainer, TileLayer, Polygon, Popup, Tooltip } from 'react-leaflet';
import { Link } from 'react-router-dom';
import 'leaflet/dist/leaflet.css';
import './CellMap.css';

const CellMap = ({ cells }) => {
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
  const createSectorPolygon = (lat, lng, azimuth, radius = 0.01) => {
    const points = [[lat, lng]]; // Start at center
    const beamWidth = 65; // degrees - typical horizontal beamwidth for LTE sector antenna
    const startAngle = azimuth - beamWidth / 2;
    const endAngle = azimuth + beamWidth / 2;
    
    // Create arc points
    for (let angle = startAngle; angle <= endAngle; angle += 3) {
      // Convert azimuth (0° = North, clockwise) to mathematical coordinates
      // Azimuth: 0° = North, 90° = East, 180° = South, 270° = West
      const radian = ((90 - angle) * Math.PI) / 180;
      
      // Calculate latitude and longitude offsets
      const latOffset = radius * Math.sin(radian);
      const lngOffset = radius * Math.cos(radian) / Math.cos(lat * Math.PI / 180);
      
      const pointLat = lat + latOffset;
      const pointLng = lng + lngOffset;
      points.push([pointLat, pointLng]);
    }
    
    points.push([lat, lng]); // Close the sector
    return points;
  };

  const getStateColor = (state) => {
    switch (state) {
      case 'good':
        return '#ffffff'; // White for good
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
      case 'good':
        return 'Good';
      case 'warning':
        return 'Warning';
      case 'poor':
        return 'Poor';
      default:
        return 'Unknown';
    }
  };

  return (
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
          
          const sectorPoints = createSectorPolygon(
            cell.latitude, 
            cell.longitude, 
            cell.azimuth || 0,
            0.008 // radius in degrees (approximately 800-900 meters)
          );
          
          return (
            <Polygon
              key={`${cell.cell_name}-${index}`}
              positions={sectorPoints}
              pathOptions={{
                fillColor: getStateColor(cell.state),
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
                  <div className="popup-row">
                    <span className="label">eNodeB:</span>
                    <span className="value">{cell.enodeb_name}</span>
                  </div>
                  <div className="popup-row">
                    <span className="label">State:</span>
                    <span className={`value state-${cell.state}`}>
                      {getStateLabel(cell.state)}
                    </span>
                  </div>
                  <div className="popup-row">
                    <span className="label">Azimuth:</span>
                    <span className="value">{cell.azimuth}°</span>
                  </div>
                  <div className="popup-row">
                    <span className="label">Frequency:</span>
                    <span className="value">{cell.frequency_band} MHz</span>
                  </div>
                  <div className="popup-row">
                    <span className="label">Throughput:</span>
                    <span className="value">{Math.round(cell.throughput)} kbps</span>
                  </div>
                  <div className="popup-row">
                    <span className="label">Active Users:</span>
                    <span className="value">{cell.active_users}</span>
                  </div>
                  <div className="popup-row">
                    <span className="label">CQI:</span>
                    <span className="value">{cell.cqi?.toFixed(1)}</span>
                  </div>
                  <div className="popup-row">
                    <span className="label">Resource Load:</span>
                    <span className="value">{cell.resource_blocks?.toFixed(1)}%</span>
                  </div>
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
          <span className="legend-color" style={{ background: '#ffffff' }}></span>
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
  );
};

export default CellMap;
