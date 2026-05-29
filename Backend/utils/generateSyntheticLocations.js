'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DEFAULT_BOUNDS = {
  minLat: 30.2,
  maxLat: 37.5,
  minLng: 7.5,
  maxLng: 11.6,
};

const TUNISIA_ANCHORS = [
  { lat: 36.82, lng: 10.17, weight: 2600, spread: 0.07 }, // Tunis
  { lat: 36.75, lng: 10.23, weight: 700, spread: 0.06 },  // Ben Arous
  { lat: 36.86, lng: 10.19, weight: 500, spread: 0.055 }, // Ariana
  { lat: 37.27, lng: 9.87,  weight: 300, spread: 0.06 },  // Bizerte
  { lat: 36.45, lng: 10.28, weight: 220, spread: 0.05 },  // Nabeul inland proxy
  { lat: 35.83, lng: 10.64, weight: 700, spread: 0.065 }, // Sousse
  { lat: 35.77, lng: 10.42, weight: 260, spread: 0.055 }, // Monastir inland proxy
  { lat: 35.50, lng: 10.62, weight: 180, spread: 0.055 }, // Mahdia inland proxy
  { lat: 34.74, lng: 10.60, weight: 900, spread: 0.07 },  // Sfax inland proxy
  { lat: 35.68, lng: 10.10, weight: 220, spread: 0.06 },  // Kairouan
  { lat: 34.42, lng: 8.78,  weight: 180, spread: 0.07 },  // Gafsa
  { lat: 35.03, lng: 9.49,  weight: 120, spread: 0.06 },  // Sidi Bouzid
  { lat: 35.17, lng: 8.83,  weight: 110, spread: 0.06 },  // Kasserine
  { lat: 36.73, lng: 9.18,  weight: 110, spread: 0.055 }, // Beja
  { lat: 36.50, lng: 8.78,  weight: 100, spread: 0.055 }, // Jendouba
  { lat: 36.17, lng: 8.71,  weight: 90,  spread: 0.055 }, // El Kef
  { lat: 36.08, lng: 9.37,  weight: 90,  spread: 0.05 },  // Siliana
  { lat: 33.88, lng: 9.78,  weight: 230, spread: 0.065 }, // Gabes inland proxy
  { lat: 33.92, lng: 8.13,  weight: 120, spread: 0.06 },  // Tozeur
  { lat: 33.35, lng: 10.35, weight: 180, spread: 0.06 },  // Medenine inland proxy
  { lat: 33.50, lng: 9.20,  weight: 130, spread: 0.06 },  // Douz
  { lat: 33.86, lng: 10.55, weight: 110, spread: 0.05 },  // Djerba mainland proxy
];

const OUTPUT_FILE = path.join(__dirname, '..', '..', 'Data', 'synthetic', 'synthetic_cell_locations.json');

function hashInt(seed) {
  const digest = crypto.createHash('md5').update(String(seed)).digest();
  return digest.readUInt32BE(0);
}

function seededFloat(seed) {
  return hashInt(seed) / 0xffffffff;
}

function seededInRange(seed, min, max) {
  return min + seededFloat(seed) * (max - min);
}

function seededInt(seed, min, max) {
  return Math.round(seededInRange(seed, min, max));
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function isLikelyLandTunisia(lat, lng) {
  if (lat < DEFAULT_BOUNDS.minLat || lat > DEFAULT_BOUNDS.maxLat) return false;
  if (lng < DEFAULT_BOUNDS.minLng || lng > DEFAULT_BOUNDS.maxLng) return false;

  // Keep points off obvious sea strips on the east coast.
  if (lat > 35.6 && lng > 11.05) return false;
  if (lat > 34.8 && lng > 11.25) return false;
  if (lat > 33.0 && lat < 34.6 && lng > 11.1) return false;

  // Keep points off extreme north-west sea edge.
  if (lat > 36.9 && lng < 7.8) return false;

  return true;
}

const ANCHOR_CUM = [];
let ANCHOR_TOTAL = 0;
for (const a of TUNISIA_ANCHORS) {
  ANCHOR_TOTAL += a.weight;
  ANCHOR_CUM.push({ cum: ANCHOR_TOTAL, anchor: a });
}

function pickAnchor(siteName) {
  const ticket = hashInt(`${siteName}::anchor`) % ANCHOR_TOTAL;
  for (const item of ANCHOR_CUM) {
    if (ticket < item.cum) return item.anchor;
  }
  return TUNISIA_ANCHORS[0];
}

function normalizeTech(row) {
  const t = String(row.technology ?? row.tech ?? '').toUpperCase();
  if (t.includes('5G') || t.includes('NR')) return '5G';
  if (t.includes('4G') || t.includes('LTE')) return '4G';
  return '4G';
}

function parseBand(value) {
  if (value == null) return null;
  const n = Number(value);
  if (Number.isFinite(n) && n > 0) return Math.round(n);

  const m = String(value).match(/(\d{1,3})/);
  if (m) return Number(m[1]);
  return null;
}

function generateBand(cellName, tech) {
  if (tech === '5G') return 78;
  const choices = [3, 7, 20];
  return choices[hashInt(`${cellName}::band`) % choices.length];
}

function buildSiteBase(siteName, bounds) {
  const anchor = pickAnchor(siteName);
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const theta = seededInRange(`${siteName}::theta::${attempt}`, 0, 2 * Math.PI);
    const radius = Math.sqrt(seededFloat(`${siteName}::radius::${attempt}`)) * anchor.spread;

    let lat = anchor.lat + radius * Math.cos(theta);
    let lng = anchor.lng + (radius * Math.sin(theta)) / Math.max(0.3, Math.cos((anchor.lat * Math.PI) / 180));

    lat = clamp(lat, bounds.minLat, bounds.maxLat);
    lng = clamp(lng, bounds.minLng, bounds.maxLng);

    if (isLikelyLandTunisia(lat, lng)) {
      return {
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
      };
    }
  }

  return {
    latitude: Number(clamp(anchor.lat, bounds.minLat, bounds.maxLat).toFixed(6)),
    longitude: Number(clamp(anchor.lng, bounds.minLng, bounds.maxLng).toFixed(6)),
  };
}

function inferAzimuth(existingAzimuth, siteCellCount, cellIndexInSite) {
  const n = Number(existingAzimuth);
  if (Number.isFinite(n)) return Math.round(((n % 360) + 360) % 360);

  if (siteCellCount <= 1) return 0;
  if (siteCellCount <= 3) {
    const pattern3 = [0, 120, 240];
    return pattern3[cellIndexInSite % pattern3.length];
  }

  const pattern6 = [0, 60, 120, 180, 240, 300];
  return pattern6[cellIndexInSite % pattern6.length];
}

function toSyntheticCell(row, siteBase, siteCellCount, cellIndexInSite) {
  const cellName = String(row.cell_name ?? row.cell ?? 'UNKNOWN_CELL');
  const siteName = String(row.site_name ?? row.enodeb_name ?? row.site ?? 'UNKNOWN_SITE');
  const technology = normalizeTech(row);

  const parsedBand = parseBand(row.frequency_band ?? row.band ?? row.earfcn_band);
  const frequencyBand = parsedBand ?? generateBand(cellName, technology);

  return {
    cell_name: cellName,
    site_name: siteName,
    technology,
    latitude: siteBase.latitude,
    longitude: siteBase.longitude,
    azimuth: inferAzimuth(row.azimuth, siteCellCount, cellIndexInSite),
    frequency_band: frequencyBand,
    antenna_height_m: seededInt(`${cellName}::height`, 20, 40),
    electrical_tilt: seededInt(`${cellName}::tilt`, 2, 8),
    rs_power_dbm: seededInt(`${cellName}::power`, 40, 46),
    is_synthetic_location: true,
  };
}

function generateSyntheticLocations(cells, options = {}) {
  const bounds = { ...DEFAULT_BOUNDS, ...(options.bounds || {}) };

  const cleanCells = (cells || []).map((row) => ({
    ...row,
    cell_name: String(row.cell_name ?? row.cell ?? ''),
    site_name: String(row.site_name ?? row.enodeb_name ?? row.site ?? ''),
  })).filter((r) => r.cell_name && r.site_name);

  const bySite = new Map();
  for (const row of cleanCells) {
    if (!bySite.has(row.site_name)) bySite.set(row.site_name, []);
    bySite.get(row.site_name).push(row);
  }

  const output = [];
  for (const [siteName, siteRows] of bySite.entries()) {
    const siteBase = buildSiteBase(siteName, bounds);

    siteRows.sort((a, b) => String(a.cell_name).localeCompare(String(b.cell_name)));

    for (let idx = 0; idx < siteRows.length; idx += 1) {
      output.push(toSyntheticCell(siteRows[idx], siteBase, siteRows.length, idx));
    }
  }

  output.sort((a, b) => a.cell_name.localeCompare(b.cell_name));
  return output;
}

function saveSyntheticLocations(cells, outputFile = OUTPUT_FILE, options = {}) {
  const generated = generateSyntheticLocations(cells, options);
  fs.mkdirSync(path.dirname(outputFile), { recursive: true });
  fs.writeFileSync(outputFile, JSON.stringify(generated, null, 2), 'utf8');
  return generated;
}

module.exports = {
  DEFAULT_BOUNDS,
  OUTPUT_FILE,
  generateSyntheticLocations,
  saveSyntheticLocations,
};

if (require.main === module) {
  const sourceFile = path.join(__dirname, '..', '..', 'Data', 'synthetic', 'source_cells.json');
  if (!fs.existsSync(sourceFile)) {
    console.error('No input source found. Run from server integration or provide Data/synthetic/source_cells.json first.');
    process.exit(1);
  }

  const rows = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  const generated = saveSyntheticLocations(rows);
  console.log(`Generated ${generated.length} synthetic cell locations -> ${OUTPUT_FILE}`);
}
