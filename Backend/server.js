'use strict';

const express    = require('express');
const cors       = require('cors');
const path       = require('path');
const http       = require('http');
const fs         = require('fs');
const { spawn }  = require('child_process');
const duckdb     = require('duckdb');
const { simulate } = require('../DigitalTwin/simulation');
const {
  DEFAULT_BOUNDS,
  OUTPUT_FILE: SYNTHETIC_LOC_FILE,
  saveSyntheticLocations,
} = require('./utils/generateSyntheticLocations');

const app  = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

// Serialize BigInt values (DuckDB count columns) as plain numbers
app.set('json replacer', (_, val) => (typeof val === 'bigint' ? Number(val) : val));

// ── Paths ────────────────────────────────────────────────────────────────────
const AGG_DIR = path.join(__dirname, '..', 'Data', 'aggregates');
const LEGACY_COORDS_CSV = path.join(__dirname, '..', 'Dataset', 'data_set_radio_1.csv').replace(/\\/g, '/');

// ── DuckDB ───────────────────────────────────────────────────────────────────
const db = new duckdb.Database(':memory:');

function dbQuery(sql) {
  return new Promise((resolve, reject) =>
    db.all(sql, (err, rows) => (err ? reject(err) : resolve(rows || [])))
  );
}

function pq(file) {
  return path.join(AGG_DIR, file).replace(/\\/g, '/');
}

// ── In-memory caches ─────────────────────────────────────────────────────────
let techHourly      = [];   // 1,472 rows  — technology_hourly_kpis
let techDaily       = [];   // 62 rows     — technology_daily_kpis
let cellDailyLatest = [];   // ~33 K rows  — cell_daily_kpis (last date)
let cellDailyByCell = {};   // { cell_name → row }
let alertsLatest    = [];   // flagged cells from last date
let siteDailyLatest = [];   // ~3 K rows   — site_daily_kpis (last date)
let latestDate      = null; // YYYY-MM-DD string
let techForecast    = [];   // 480 rows    — technology_hourly_forecast
let siteForecast    = [];   // 48,000 rows — site_hourly_forecast
let forecastStats   = null; // forecast_stats.json
let siteGeo         = [];   // Data/geo/sites_geo.json — synthetic Tunisia coordinates
let legacyCellLocations = []; // Dataset/data_set_radio_1.csv latest snapshot rows
let legacyCellByName = {};    // { cell_name -> legacy row }

// ── Helpers ──────────────────────────────────────────────────────────────────
const round = (v, d = 1) => {
  if (v == null || isNaN(v)) return null;
  return Math.round(Number(v) * 10 ** d) / 10 ** d;
};

const mean = (arr) => {
  const ok = arr.filter(v => v != null && !isNaN(v));
  return ok.length ? ok.reduce((s, v) => s + Number(v), 0) / ok.length : null;
};

const sum = (arr) =>
  arr.filter(v => v != null && !isNaN(v)).reduce((s, v) => s + Number(v), 0);

const SYNTHETIC_LOCATION_METADATA = {
  source: 'synthetic',
  warning: 'Coordinates are synthetic and generated only for academic MVP visualization. They do not represent real operator site locations.',
  area: 'Tunisia synthetic territory (city-clustered)',
  bounds: {
    minLat: DEFAULT_BOUNDS.minLat,
    maxLat: DEFAULT_BOUNDS.maxLat,
    minLng: DEFAULT_BOUNDS.minLng,
    maxLng: DEFAULT_BOUNDS.maxLng,
  },
};

let CURRENT_LOCATION_METADATA = SYNTHETIC_LOCATION_METADATA;

function clamp01(v) {
  return Math.max(0, Math.min(100, v));
}

function inferLegacyTech(cellName, band) {
  const b = Number(band);
  if (b >= 70) return '5G';
  const name = String(cellName || '').toLowerCase();
  if (name.includes('_n') || name.includes('nr')) return '5G';
  return '4G';
}

function buildLegacyHealth(throughputKbps, prb, cqi) {
  const tpScore = clamp01((Number(throughputKbps || 0) / 30000) * 100);
  const prbScore = clamp01(100 - Number(prb || 0));
  const cqiScore = clamp01((Number(cqi || 0) / 15) * 100);
  return round((0.45 * tpScore) + (0.2 * prbScore) + (0.35 * cqiScore));
}

async function loadLegacyCellLocations() {
  if (!fs.existsSync(LEGACY_COORDS_CSV)) {
    legacyCellLocations = [];
    legacyCellByName = {};
    CURRENT_LOCATION_METADATA = SYNTHETIC_LOCATION_METADATA;
    return;
  }

  const rows = await dbQuery(`
    WITH src AS (
      SELECT
        date,
        enodeb_name,
        longitude_sector,
        latitude_sector,
        azimuth,
        cell_name,
        frequency_band,
        l_traffic_activeuser_dl_avg,
        ft_ave_4g_lte_dl_user_thrput_without_last_tti_all___kbps__kbit_ AS throughput_kbps,
        ft_physical_resource_blocks_load_dl AS prb_load,
        ft_4g_lte_average_reported_cqi AS cqi,
        ot_average_ta AS avg_ta,
        referencesignalpwr,
        TRY_STRPTIME(date, '%d-%m-%Y %H:%M') AS ts
      FROM read_csv_auto('${LEGACY_COORDS_CSV}', HEADER=TRUE, SAMPLE_SIZE=-1)
    ),
    mx AS (
      SELECT MAX(ts) AS max_ts FROM src WHERE ts IS NOT NULL
    )
    SELECT *
    FROM src
    WHERE ts = (SELECT max_ts FROM mx)
       OR ((SELECT max_ts FROM mx) IS NULL)
  `);

  const byCell = {};
  for (const r of rows) {
    if (!r.cell_name) continue;
    byCell[r.cell_name] = r;
  }

  const out = Object.values(byCell).map((r) => {
    const latitude = Number(r.latitude_sector);
    const longitude = Number(r.longitude_sector);
    const throughput = round(r.throughput_kbps);
    const prb = round(r.prb_load);
    const cqi = round(r.cqi);
    const health = buildLegacyHealth(throughput, prb, cqi);
    const technology = inferLegacyTech(r.cell_name, r.frequency_band);

    return {
      cell_name: String(r.cell_name),
      site_name: String(r.enodeb_name || 'unknown_site'),
      enodeb_name: String(r.enodeb_name || 'unknown_site'),
      technology,
      state: health >= 70 ? 'Good' : health >= 45 ? 'Watch' : 'Alert',
      latitude: Number.isFinite(latitude) ? Number(latitude.toFixed(6)) : null,
      longitude: Number.isFinite(longitude) ? Number(longitude.toFixed(6)) : null,
      azimuth: Number.isFinite(Number(r.azimuth)) ? Math.round(Number(r.azimuth)) : 0,
      frequency_band: Number.isFinite(Number(r.frequency_band)) ? Math.round(Number(r.frequency_band)) : null,
      antenna_height_m: null,
      electrical_tilt: null,
      rs_power_dbm: Number.isFinite(Number(r.referencesignalpwr)) ? Math.round(Number(r.referencesignalpwr)) : null,
      throughput,
      active_users: round(r.l_traffic_activeuser_dl_avg),
      cqi,
      resource_blocks: prb,
      kpi_congestion_risk: prb,
      kpi_uei: round((Number(cqi || 0) / 15) * 100),
      kpi_coverage_quality: cqi,
      kpi_cell_efficiency: round(100 - Number(prb || 0)),
      kpi_composite_health: health,
      kpi_ta_distance_m: Number.isFinite(Number(r.avg_ta)) ? round(Number(r.avg_ta) * 78) : null,
      kpi_ta_zone: Number.isFinite(Number(r.avg_ta)) ? `TA-${Math.max(1, Math.round(Number(r.avg_ta)))}` : null,
      health_score: health,
      congestion_score: prb,
      prb_load: prb,
      avg_prb_dl: prb,
      avg_throughput_kbps: throughput,
      avg_active_users: round(r.l_traffic_activeuser_dl_avg),
      avg_cqi: cqi,
      is_synthetic_location: false,
      source_dataset: 'Dataset/data_set_radio_1.csv',
      source_datetime: r.date ?? null,
    };
  }).filter(c => c.latitude != null && c.longitude != null);

  legacyCellLocations = out;
  legacyCellByName = {};
  for (const c of out) legacyCellByName[c.cell_name] = c;

  if (out.length) {
    const lats = out.map(c => c.latitude);
    const lngs = out.map(c => c.longitude);
    CURRENT_LOCATION_METADATA = {
      source: 'legacy_csv',
      warning: 'Coordinates come from historical dataset Dataset/data_set_radio_1.csv (Sousse-focused demo scope).',
      area: 'Sousse-focused legacy dataset',
      bounds: {
        minLat: round(Math.min(...lats), 6),
        maxLat: round(Math.max(...lats), 6),
        minLng: round(Math.min(...lngs), 6),
        maxLng: round(Math.max(...lngs), 6),
      },
    };
  } else {
    CURRENT_LOCATION_METADATA = SYNTHETIC_LOCATION_METADATA;
  }
}

function toIsoDate(val) {
  if (!val) return null;
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'bigint') return new Date(Number(val) / 1000).toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function toHourLabel(val) {
  if (!val) return '00:00';
  if (val instanceof Date) return val.toISOString().slice(11, 16);
  if (typeof val === 'bigint') return new Date(Number(val) / 1000).toISOString().slice(11, 16);
  return String(val).slice(11, 16);
}

function toHourOfDay(val) {
  return parseInt(toHourLabel(val).slice(0, 2), 10);
}

function loadSyntheticLocationMap(cells) {
  const rows = fs.existsSync(SYNTHETIC_LOC_FILE)
    ? JSON.parse(fs.readFileSync(SYNTHETIC_LOC_FILE, 'utf8'))
    : [];

  const legacySquare = (() => {
    if (!rows.length) return false;
    let minLat = Infinity; let maxLat = -Infinity;
    let minLng = Infinity; let maxLng = -Infinity;
    for (const r of rows) {
      if (r.latitude == null || r.longitude == null) continue;
      minLat = Math.min(minLat, Number(r.latitude));
      maxLat = Math.max(maxLat, Number(r.latitude));
      minLng = Math.min(minLng, Number(r.longitude));
      maxLng = Math.max(maxLng, Number(r.longitude));
    }
    if (!isFinite(minLat) || !isFinite(minLng)) return false;
    // Old generator produced a tight rectangular block around Greater Tunis.
    return (maxLat - minLat) < 0.35 && (maxLng - minLng) < 0.35;
  })();

  const map = {};
  for (const r of rows) map[r.cell_name] = r;

  const missing = cells.some(c => !map[c.cell_name]);
  if (missing || !rows.length || legacySquare) {
    const generated = saveSyntheticLocations(cells);
    const refreshed = {};
    for (const r of generated) refreshed[r.cell_name] = r;
    return refreshed;
  }

  return map;
}

// Shape a raw cell row into a clean API object
function cellShape(r) {
  if (!r) return null;
  return {
    cell_name:              r.cell_name,
    site_name:              r.site_name,
    technology:             r.technology,
    health_status:          r.health_status,
    composite_health_score: round(r.composite_health_score),
    congestion_score:       round(r.congestion_score),
    congestion_label:       r.congestion_label ?? null,
    user_experience_score:  round(r.user_experience_score),
    efficiency_score:       round(r.efficiency_score),
    reliability_score:      round(r.reliability_score),
    avg_prb_dl:             round(r.avg_prb_dl),
    avg_active_users:       round(r.avg_active_users),
    avg_throughput_kbps:    Math.round(r.avg_dl_user_throughput_kbps ?? 0),
    avg_cqi:                round(r.avg_cqi),
    avg_drop_rate:          round(r.avg_drop_rate, 2),
    avg_delay_ms:           round(r.avg_delay_ms),
    sum_traffic_gb:         round(r.sum_total_traffic_gb, 2),
    high_congestion_flag:   Boolean(r.high_congestion_flag),
    severe_congestion_flag: Boolean(r.severe_congestion_flag),
    low_throughput_flag:    Boolean(r.low_throughput_flag),
    high_drop_rate_flag:    Boolean(r.high_drop_rate_flag),
    poor_quality_flag:      Boolean(r.poor_quality_flag),
    low_data_quality_flag:  Boolean(r.low_data_quality_flag),
  };
}

// Shape a raw site row
function siteShape(r) {
  if (!r) return null;
  return {
    site_name:              r.site_name,
    technology:             r.technology,
    health_status:          r.health_status,
    avg_health_score:       round(r.composite_health_score),
    congestion_score:       round(r.congestion_score),
    congestion_label:       r.congestion_label ?? null,
    avg_throughput_kbps:    Math.round(r.avg_dl_user_throughput_kbps ?? 0),
    avg_active_users:       round(r.avg_active_users),
    avg_prb_dl:             round(r.avg_prb_dl),
    avg_cqi:                round(r.avg_cqi),
    sum_traffic_gb:         round(r.sum_total_traffic_gb, 2),
    high_congestion_flag:     Boolean(r.high_congestion_flag),
    severe_congestion_flag:   Boolean(r.severe_congestion_flag),
    low_throughput_flag:      Boolean(r.low_throughput_flag),
    high_drop_rate_flag:      Boolean(r.high_drop_rate_flag),
    poor_quality_flag:        Boolean(r.poor_quality_flag),
    low_data_quality_flag:    Boolean(r.low_data_quality_flag),
  };
}

const FLAG_DEFS = [
  { flag: 'severe_congestion_flag', severity: 'critical', label: 'Severe Congestion' },
  { flag: 'high_congestion_flag',   severity: 'high',     label: 'High Congestion'   },
  { flag: 'high_drop_rate_flag',    severity: 'critical', label: 'High Drop Rate'    },
  { flag: 'low_throughput_flag',    severity: 'high',     label: 'Low Throughput'    },
  { flag: 'poor_quality_flag',      severity: 'high',     label: 'Poor Signal Quality'},
  { flag: 'low_data_quality_flag',  severity: 'medium',   label: 'Low Data Quality'  },
];
const SEV_ORDER = { critical: 0, high: 1, medium: 2, low: 3 };

// ── Data Loading ─────────────────────────────────────────────────────────────
async function loadData() {
  console.log('[1/4] Technology hourly KPIs…');
  techHourly = await dbQuery(`SELECT * FROM read_parquet('${pq('technology_hourly_kpis.parquet')}')`);
  console.log(`      → ${techHourly.length} rows`);

  console.log('[2/4] Technology daily KPIs…');
  techDaily = await dbQuery(`SELECT * FROM read_parquet('${pq('technology_daily_kpis.parquet')}')`);
  console.log(`      → ${techDaily.length} rows`);

  console.log('[3/4] Latest cell daily KPIs…');
  const [{ last }] = await dbQuery(
    `SELECT MAX(date) AS last FROM read_parquet('${pq('cell_daily_kpis.parquet')}')`
  );
  latestDate    = toIsoDate(last);
  cellDailyLatest = await dbQuery(
    `SELECT * FROM read_parquet('${pq('cell_daily_kpis.parquet')}') WHERE date = '${latestDate}'`
  );
  // Filter phantoms: cells with no real KPI data (prb, throughput, congestion all null)
  // These are cells that exist in the site list but reported no measurements
  const phantomCell = r => r.avg_prb_dl == null && r.avg_dl_user_throughput_kbps == null && r.congestion_score == null;
  const totalCells = cellDailyLatest.length;
  cellDailyLatest = cellDailyLatest.filter(r => !phantomCell(r));
  cellDailyByCell = {};
  for (const r of cellDailyLatest) cellDailyByCell[r.cell_name] = r;
  alertsLatest = cellDailyLatest.filter(r =>
    r.high_congestion_flag || r.severe_congestion_flag ||
    r.low_throughput_flag  || r.high_drop_rate_flag    ||
    r.poor_quality_flag    || r.low_data_quality_flag
  );
  const phantomCellCount = totalCells - cellDailyLatest.length;
  console.log(`      → ${cellDailyLatest.length} cells, ${alertsLatest.length} with alerts  (date: ${latestDate})${phantomCellCount ? `, ${phantomCellCount} phantom cells excluded` : ''}`);

  // ── Geo file (optional — skip gracefully if not yet generated) ─────────────
  const geoPath = path.join(__dirname, '..', 'Data', 'geo', 'sites_geo.json');
  if (fs.existsSync(geoPath)) {
    siteGeo = JSON.parse(fs.readFileSync(geoPath, 'utf8'));
    console.log(`      → ${siteGeo.length} sites with geo coords loaded`);
  } else {
    console.warn('      [!] Data/geo/sites_geo.json not found — run DataPipeline/generate_site_geo.py');
  }

  // ── Legacy real-coordinate CSV (preferred for map if available) ───────────
  await loadLegacyCellLocations();
  if (legacyCellLocations.length) {
    console.log(`      → ${legacyCellLocations.length} cells with real coords loaded from Dataset/data_set_radio_1.csv`);
  } else {
    console.log('      → legacy coordinate CSV unavailable or empty; map will use synthetic locations');
  }

  // ── Forecast files (optional — skip gracefully if not yet generated) ──────
  const FORECAST_DIR = path.join(__dirname, '..', 'Data', 'forecast');
  const techFcPath   = path.join(FORECAST_DIR, 'technology_hourly_forecast.parquet').replace(/\\/g, '/');
  const siteFcPath   = path.join(FORECAST_DIR, 'site_hourly_forecast.parquet').replace(/\\/g, '/');
  const statsPath    = path.join(FORECAST_DIR, 'forecast_stats.json');
  try {
    console.log('[4a] Technology forecast…');
    techForecast = await dbQuery(`SELECT * FROM read_parquet('${techFcPath}')`);
    console.log(`      → ${techForecast.length} rows`);
    console.log('[4b] Site forecast…');
    siteForecast = await dbQuery(`SELECT * FROM read_parquet('${siteFcPath}')`);
    console.log(`      → ${siteForecast.length} rows`);
    const fs = require('fs');
    if (fs.existsSync(statsPath)) {
      forecastStats = JSON.parse(fs.readFileSync(statsPath, 'utf8'));
    }
  } catch (e) {
    console.warn('  [WARN] Forecast files not found — run DataPipeline/build_forecasts.py first:', e.message);
  }

  console.log('[5/5] Latest site daily KPIs…');
  const [{ last_s }] = await dbQuery(
    `SELECT MAX(date) AS last_s FROM read_parquet('${pq('site_daily_kpis.parquet')}')`
  );
  const latestSiteDate = toIsoDate(last_s);
  siteDailyLatest = await dbQuery(
    `SELECT * FROM read_parquet('${pq('site_daily_kpis.parquet')}') WHERE date = '${latestSiteDate}'`
  );
  // Filter phantoms: sites with no real KPI data
  const phantomSite = r => r.avg_prb_dl == null && r.avg_dl_user_throughput_kbps == null && r.congestion_score == null;
  const totalSites = siteDailyLatest.length;
  siteDailyLatest = siteDailyLatest.filter(r => !phantomSite(r));
  const phantomSiteCount = totalSites - siteDailyLatest.length;
  console.log(`      → ${siteDailyLatest.length} sites${phantomSiteCount ? ` (${phantomSiteCount} phantom sites excluded)` : ''}`);
}

// ── Pagination helper ────────────────────────────────────────────────────────
function paginate(arr, page, limit) {
  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(500, Math.max(1, parseInt(limit, 10) || 50));
  return { items: arr.slice((p - 1) * l, p * l), total: arr.length, page: p, pages: Math.ceil(arr.length / l) };
}

// ════════════════════════════════════════════════════════════════════════════
// API ENDPOINTS
// ════════════════════════════════════════════════════════════════════════════

// ── Overall KPIs ─────────────────────────────────────────────────────────────
app.get('/api/kpis', (_req, res) => {
  if (!cellDailyLatest.length) return res.json({});
  const g4 = cellDailyLatest.filter(r => r.technology === '4G');
  const g5 = cellDailyLatest.filter(r => r.technology === '5G');
  res.json({
    latest_date:          latestDate,
    total_cells:          cellDailyLatest.length,
    total_alerts:         alertsLatest.length,
    avg_health_score:     round(mean(cellDailyLatest.map(r => r.composite_health_score))),
    avg_throughput_kbps:  Math.round(mean(cellDailyLatest.map(r => r.avg_dl_user_throughput_kbps)) ?? 0),
    avg_active_users:     round(mean(cellDailyLatest.map(r => r.avg_active_users))),
    avg_prb_utilization:  round(mean(cellDailyLatest.map(r => r.avg_prb_dl))),
    avg_cqi:              round(mean(cellDailyLatest.map(r => r.avg_cqi))),
    total_traffic_gb:     Math.round(sum(cellDailyLatest.map(r => r.sum_total_traffic_gb))),
    health_summary: {
      good:  cellDailyLatest.filter(r => r.health_status === 'Good').length,
      watch: cellDailyLatest.filter(r => r.health_status === 'Watch').length,
      alert: cellDailyLatest.filter(r => r.health_status === 'Alert').length,
    },
    technology_split: { cells_4g: g4.length, cells_5g: g5.length },
  });
});

// ── Technology summary ───────────────────────────────────────────────────────
app.get('/api/technology-summary', (_req, res) => {
  const result = ['4G', '5G'].map(tech => {
    const rows = cellDailyLatest.filter(r => r.technology === tech);
    const alertCount = rows.filter(r =>
      r.high_congestion_flag || r.severe_congestion_flag ||
      r.low_throughput_flag  || r.high_drop_rate_flag    || r.poor_quality_flag
    ).length;
    return {
      technology:           tech,
      cell_count:           rows.length,
      avg_health_score:     round(mean(rows.map(r => r.composite_health_score))),
      avg_throughput_kbps:  Math.round(mean(rows.map(r => r.avg_dl_user_throughput_kbps)) ?? 0),
      avg_active_users:     round(mean(rows.map(r => r.avg_active_users))),
      avg_prb_dl:           round(mean(rows.map(r => r.avg_prb_dl))),
      avg_congestion_score: round(mean(rows.map(r => r.congestion_score))),
      alert_count:          alertCount,
    };
  });
  res.json(result);
});

// ── Daily trend (techDaily — 62 rows) ───────────────────────────────────────
app.get('/api/daily-trend', (_req, res) => {
  const byDate = {};
  for (const r of techDaily) {
    const d = toIsoDate(r.date);
    if (!byDate[d]) byDate[d] = [];
    byDate[d].push(r);
  }
  const result = Object.entries(byDate)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, rows]) => {
      const g4 = rows.filter(r => r.technology === '4G');
      const g5 = rows.filter(r => r.technology === '5G');
      return {
        date,
        label: date.slice(5),
        throughput_4g: Math.round(mean(g4.map(r => r.avg_dl_user_throughput_kbps)) ?? 0),
        throughput_5g: Math.round(mean(g5.map(r => r.avg_dl_user_throughput_kbps)) ?? 0),
        users_4g:      round(mean(g4.map(r => r.avg_active_users))),
        users_5g:      round(mean(g5.map(r => r.avg_active_users))),
        prb_4g:        round(mean(g4.map(r => r.avg_prb_dl))),
        prb_5g:        round(mean(g5.map(r => r.avg_prb_dl))),
        health_4g:     round(mean(g4.map(r => r.composite_health_score))),
        health_5g:     round(mean(g5.map(r => r.composite_health_score))),
      };
    });
  res.json(result);
});

// ── TimeSeries dates ─────────────────────────────────────────────────────────
app.get('/api/timeseries/dates', (_req, res) => {
  const dates = [...new Set(techDaily.map(r => toIsoDate(r.date)))].sort();
  res.json(dates);
});

// ── TimeSeries hourly ────────────────────────────────────────────────────────
app.get('/api/timeseries/hourly', (req, res) => {
  const { date } = req.query;
  if (!date) return res.status(400).json({ error: 'date required' });
  const rows = techHourly.filter(r => toIsoDate(r.timestamp) === date);
  if (!rows.length) return res.json([]);

  const hourMap = {};
  for (const r of rows) {
    const label = toHourLabel(r.timestamp);
    if (!hourMap[label]) hourMap[label] = [];
    hourMap[label].push(r);
  }
  const result = Object.entries(hourMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, hrs]) => {
      const g4 = hrs.filter(r => r.technology === '4G');
      const g5 = hrs.filter(r => r.technology === '5G');
      return {
        time,
        throughput_4g: Math.round(mean(g4.map(r => r.avg_dl_user_throughput_kbps)) ?? 0),
        throughput_5g: Math.round(mean(g5.map(r => r.avg_dl_user_throughput_kbps)) ?? 0),
        users_4g:      round(mean(g4.map(r => r.avg_active_users))),
        users_5g:      round(mean(g5.map(r => r.avg_active_users))),
        prb_4g:        round(mean(g4.map(r => r.avg_prb_dl))),
        prb_5g:        round(mean(g5.map(r => r.avg_prb_dl))),
      };
    });
  res.json(result);
});

// ── Rush Hour ────────────────────────────────────────────────────────────────
app.get('/api/rush-hour', (_req, res) => {
  const acc = {};
  for (const r of techHourly) {
    const h = toHourOfDay(r.timestamp);
    if (!acc[h]) acc[h] = { '4G': [], '5G': [] };
    if (acc[h][r.technology]) acc[h][r.technology].push(r);
  }
  res.json(Array.from({ length: 24 }, (_, h) => {
    const g4  = acc[h]?.['4G'] ?? [];
    const g5  = acc[h]?.['5G'] ?? [];
    const all = [...g4, ...g5];
    return {
      hour:           h,
      users_4g:       round(mean(g4.map(r => r.avg_active_users))),
      throughput_4g:  Math.round(mean(g4.map(r => r.avg_dl_user_throughput_kbps)) ?? 0),
      prb_4g:         round(mean(g4.map(r => r.avg_prb_dl))),
      users_5g:       round(mean(g5.map(r => r.avg_active_users))),
      throughput_5g:  Math.round(mean(g5.map(r => r.avg_dl_user_throughput_kbps)) ?? 0),
      prb_5g:         round(mean(g5.map(r => r.avg_prb_dl))),
      avg_users:      round(mean(all.map(r => r.avg_active_users))),
      avg_throughput: Math.round(mean(all.map(r => r.avg_dl_user_throughput_kbps)) ?? 0),
      avg_prb:        round(mean(all.map(r => r.avg_prb_dl))),
    };
  }));
});

// ── Alerts ───────────────────────────────────────────────────────────────────
app.get('/api/alerts', (req, res) => {
  const { severity, technology, search, page = 1, limit = 100 } = req.query;

  let alerts = [];
  for (const row of alertsLatest) {
    for (const { flag, severity: sev, label } of FLAG_DEFS) {
      if (row[flag]) {
        alerts.push({
          cell_name:     row.cell_name,
          site_name:     row.site_name,
          technology:    row.technology,
          severity:      sev,
          alert_type:    label,
          health_score:  round(row.composite_health_score),
          health_status: row.health_status,
          congestion:    round(row.congestion_score),
          throughput:    Math.round(row.avg_dl_user_throughput_kbps ?? 0),
          drop_rate:     round(row.avg_drop_rate, 2),
          cqi:           round(row.avg_cqi),
          prb:           round(row.avg_prb_dl),
        });
      }
    }
  }
  alerts.sort((a, b) => (SEV_ORDER[a.severity] ?? 9) - (SEV_ORDER[b.severity] ?? 9));

  if (severity && severity !== 'all') alerts = alerts.filter(a => a.severity === severity);
  if (technology && technology !== 'all') alerts = alerts.filter(a => a.technology === technology);
  if (search) {
    const q = search.toLowerCase();
    alerts = alerts.filter(a =>
      a.cell_name.toLowerCase().includes(q) || a.site_name.toLowerCase().includes(q)
    );
  }

  const { items, total, page: p, pages } = paginate(alerts, page, limit);
  res.json({ alerts: items, total, page: p, pages });
});

// ── Cells list ───────────────────────────────────────────────────────────────
app.get('/api/cells', (req, res) => {
  const { technology, health, search, sort = 'health_asc', page = 1, limit = 50 } = req.query;

  let cells = cellDailyLatest;
  if (technology && technology !== 'all') cells = cells.filter(c => c.technology === technology);
  if (health     && health !== 'all')     cells = cells.filter(c => c.health_status === health);
  if (search) {
    const q = search.toLowerCase();
    cells = cells.filter(c =>
      c.cell_name.toLowerCase().includes(q) || (c.site_name || '').toLowerCase().includes(q)
    );
  }

  if (sort === 'health_asc')  cells = [...cells].sort((a, b) => (a.composite_health_score ?? 100) - (b.composite_health_score ?? 100));
  if (sort === 'health_desc') cells = [...cells].sort((a, b) => (b.composite_health_score ?? 0)   - (a.composite_health_score ?? 0));
  if (sort === 'throughput')  cells = [...cells].sort((a, b) => (b.avg_dl_user_throughput_kbps ?? 0) - (a.avg_dl_user_throughput_kbps ?? 0));
  if (sort === 'congestion')  cells = [...cells].sort((a, b) => (b.congestion_score ?? 0) - (a.congestion_score ?? 0));

  const { items, total, page: p, pages } = paginate(cells, page, limit);
  res.json({ cells: items.map(cellShape), total, page: p, pages });
});

// ── Single cell ──────────────────────────────────────────────────────────────
app.get('/api/cells/:cellName', (req, res) => {
  const row = cellDailyByCell[req.params.cellName];
  if (!row) {
    const legacy = legacyCellByName[req.params.cellName];
    if (!legacy) return res.status(404).json({ error: `Cell '${req.params.cellName}' not found` });
    return res.json({
      cell_name: legacy.cell_name,
      site_name: legacy.site_name,
      technology: legacy.technology,
      health_status: legacy.state,
      composite_health_score: legacy.kpi_composite_health,
      congestion_score: legacy.kpi_congestion_risk,
      congestion_label: legacy.kpi_congestion_risk >= 80 ? 'Critical' : legacy.kpi_congestion_risk >= 60 ? 'High' : 'Moderate',
      user_experience_score: legacy.kpi_uei,
      efficiency_score: legacy.kpi_cell_efficiency,
      reliability_score: legacy.kpi_coverage_quality,
      avg_prb_dl: legacy.resource_blocks,
      avg_active_users: legacy.active_users,
      avg_throughput_kbps: legacy.throughput,
      avg_cqi: legacy.cqi,
      avg_drop_rate: null,
      avg_delay_ms: null,
      sum_traffic_gb: null,
      high_congestion_flag: Boolean((legacy.kpi_congestion_risk ?? 0) >= 70),
      severe_congestion_flag: Boolean((legacy.kpi_congestion_risk ?? 0) >= 85),
      low_throughput_flag: Boolean((legacy.throughput ?? 0) < 10000),
      high_drop_rate_flag: false,
      poor_quality_flag: Boolean((legacy.cqi ?? 0) < 7),
      low_data_quality_flag: false,
      is_synthetic_location: false,
      latitude: legacy.latitude,
      longitude: legacy.longitude,
      azimuth: legacy.azimuth,
      frequency_band: legacy.frequency_band,
      source_dataset: legacy.source_dataset,
      source_datetime: legacy.source_datetime,
    });
  }
  res.json(cellShape(row));
});

// ── Sites list ───────────────────────────────────────────────────────────────
app.get('/api/sites', (req, res) => {
  const { technology, health, search, page = 1, limit = 50 } = req.query;

  let sites = siteDailyLatest.map(siteShape);
  if (technology && technology !== 'all') sites = sites.filter(s => s.technology === technology);
  if (health     && health !== 'all')     sites = sites.filter(s => s.health_status === health);
  if (search) {
    const q = search.toLowerCase();
    sites = sites.filter(s => s.site_name.toLowerCase().includes(q));
  }
  sites.sort((a, b) => (a.avg_health_score ?? 100) - (b.avg_health_score ?? 100));

  const { items, total, page: p, pages } = paginate(sites, page, limit);
  res.json({ sites: items, total, page: p, pages });
});

// ── Synthetic cell locations for map demo ───────────────────────────────────
app.get('/api/cell-locations', (req, res) => {
  try {
    const compact = String(req.query.compact ?? '0') === '1';
    const limitRaw = parseInt(req.query.limit ?? '0', 10);
    const sourceRows = legacyCellLocations.length ? legacyCellLocations : (() => {
      const syntheticMap = loadSyntheticLocationMap(cellDailyLatest);
      return cellDailyLatest.map((r) => {
        const s = syntheticMap[r.cell_name] || null;
        const health = round(r.composite_health_score);
        const congestion = round(r.congestion_score);
        const throughput = Math.round(r.avg_dl_user_throughput_kbps ?? 0);
        const prb = round(r.avg_prb_dl);
        const users = round(r.avg_active_users);
        const cqi = round(r.avg_cqi);

        return {
          cell_name: r.cell_name,
          site_name: r.site_name,
          enodeb_name: r.site_name,
          technology: r.technology,
          state: r.health_status,
          latitude: s?.latitude ?? null,
          longitude: s?.longitude ?? null,
          azimuth: s?.azimuth ?? 0,
          frequency_band: s?.frequency_band ?? null,
          antenna_height_m: s?.antenna_height_m ?? null,
          electrical_tilt: s?.electrical_tilt ?? null,
          rs_power_dbm: s?.rs_power_dbm ?? null,
          throughput,
          active_users: users,
          cqi,
          resource_blocks: prb,
          kpi_congestion_risk: congestion,
          kpi_uei: round(r.user_experience_score),
          kpi_coverage_quality: round(r.reliability_score),
          kpi_cell_efficiency: round(r.efficiency_score),
          kpi_composite_health: health,
          kpi_ta_distance_m: null,
          kpi_ta_zone: null,
          health_score: health,
          congestion_score: congestion,
          prb_load: prb,
          avg_prb_dl: prb,
          avg_throughput_kbps: throughput,
          is_synthetic_location: true,
        };
      }).filter(c => c.latitude != null && c.longitude != null);
    })();

    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, sourceRows.length) : sourceRows.length;

    const cells = sourceRows.map((fullRow) => {
      if (!compact) return fullRow;
      return {
        cell_name: fullRow.cell_name,
        site_name: fullRow.site_name,
        technology: fullRow.technology,
        latitude: fullRow.latitude,
        longitude: fullRow.longitude,
        azimuth: fullRow.azimuth,
        frequency_band: fullRow.frequency_band,
        kpi_ta_distance_m: fullRow.kpi_ta_distance_m,
        kpi_composite_health: fullRow.kpi_composite_health,
        kpi_congestion_risk: fullRow.kpi_congestion_risk,
        throughput: fullRow.throughput,
        active_users: fullRow.active_users,
        resource_blocks: fullRow.resource_blocks,
        is_synthetic_location: fullRow.is_synthetic_location,
      };
    });

    const sliced = cells.slice(0, limit);

    res.json({
      cells: sliced,
      total: cells.length,
      returned: sliced.length,
      date: latestDate,
      metadata: legacyCellLocations.length ? CURRENT_LOCATION_METADATA : SYNTHETIC_LOCATION_METADATA,
    });
  } catch (err) {
    res.status(500).json({ error: `Failed to prepare synthetic cell locations: ${err.message}` });
  }
});

app.get('/api/location-metadata', (_req, res) => {
  res.json(legacyCellLocations.length ? CURRENT_LOCATION_METADATA : SYNTHETIC_LOCATION_METADATA);
});

// ── Cell Analysis (proxy → Python agent on 5002, local fallback) ─────────────
app.post('/api/cell-analysis', (req, res) => {
  const body = JSON.stringify(req.body);
  const opts  = {
    hostname: '127.0.0.1', port: 5002, path: '/analyze', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
  };
  const proxy = http.request(opts, (pr) => {
    let data = '';
    pr.on('data', c => { data += c; });
    pr.on('end', () => {
      try { res.status(pr.statusCode).json(JSON.parse(data)); }
      catch { res.status(502).json({ error: 'Bad response from analysis agent' }); }
    });
  });
  proxy.on('error', () => {
    const names = req.body?.cells || [];
    const found = names.map(n => cellDailyByCell[n]).filter(Boolean).map(cellShape);
    if (!found.length) return res.status(404).json({ error: 'Cells not found' });
    const c = found[0];
    const lines = found.length === 1
      ? [
          `# Cell Analysis: ${c.cell_name}`,
          `**Technology:** ${c.technology}  |  **Site:** ${c.site_name}`,
          `**Health:** ${c.composite_health_score}/100 (${c.health_status})`,
          `**Congestion:** ${c.congestion_score}/100 (${c.congestion_label || '—'})`,
          `**Throughput:** ${(c.avg_throughput_kbps / 1000).toFixed(1)} Mbps`,
          `**PRB Load:** ${c.avg_prb_dl}%  |  **Active Users:** ${c.avg_active_users}`,
          c.severe_congestion_flag ? '⚠️ CRITICAL: Severe congestion detected.' : '',
          c.high_drop_rate_flag    ? '⚠️ CRITICAL: High drop rate.' : '',
          c.low_throughput_flag    ? '⚠️ HIGH: Throughput below threshold.' : '',
          c.poor_quality_flag      ? '⚠️ HIGH: Poor signal quality (low CQI).' : '',
        ].filter(Boolean)
      : [
          `# Group Analysis (${found.length} cells)`,
          `**Avg Health:** ${round(mean(found.map(f => f.composite_health_score)))}/100`,
          `**Avg Congestion:** ${round(mean(found.map(f => f.congestion_score)))}/100`,
          ...found.map(f => `- **${f.cell_name}** [${f.technology}]: Health ${f.composite_health_score}, Congestion ${f.congestion_score}`),
        ];
    res.json({ analysis: lines.join('\n\n'), cells_analyzed: found.map(f => f.cell_name), model: 'local-fallback' });
  });
  proxy.write(body);
  proxy.end();
});

// ── Forecast: technology timeseries ─────────────────────────────────────────
// GET /api/forecast/technology?technology=4G&metric=avg_prb_dl
// Returns 48-h forecast rows for one or both technologies, one metric.
app.get('/api/forecast/technology', (req, res) => {
  if (!techForecast.length) return res.status(503).json({ error: 'Forecast not loaded. Run DataPipeline/build_forecasts.py first.' });
  const { technology, metric = 'avg_prb_dl' } = req.query;

  let rows = techForecast.filter(r => r.metric_name === metric);
  if (technology && technology !== 'both') rows = rows.filter(r => r.technology === technology);

  // Group by timestamp so both techs appear in same chart point
  const tsMap = {};
  for (const r of rows) {
    const ts = r.forecast_timestamp instanceof Date
      ? r.forecast_timestamp.toISOString()
      : String(r.forecast_timestamp);
    if (!tsMap[ts]) tsMap[ts] = { timestamp: ts };
    const tech = r.technology;
    tsMap[ts][`forecast_${tech}`]   = round(Number(r.forecast_value), 2);
    tsMap[ts][`lower_${tech}`]      = round(Number(r.lower_bound), 2);
    tsMap[ts][`upper_${tech}`]      = round(Number(r.upper_bound), 2);
    tsMap[ts][`risk_${tech}`]       = r.risk_label ?? null;
  }

  const result = Object.values(tsMap).sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  res.json({ metric, rows: result, generated_at: forecastStats?.generated_at ?? null });
});

// ── Forecast: top-risk sites ──────────────────────────────────────────────────
// GET /api/forecast/sites?limit=20&technology=4G
// Returns top-risk sites ranked by peak forecasted PRB.
app.get('/api/forecast/sites', (req, res) => {
  if (!siteForecast.length) return res.status(503).json({ error: 'Forecast not loaded.' });
  const { technology, limit = 30 } = req.query;
  const lim = Math.min(200, Math.max(1, parseInt(limit, 10) || 30));

  const prb = siteForecast.filter(r => r.metric_name === 'avg_prb_dl');
  const techPrb = technology && technology !== 'all'
    ? prb.filter(r => r.technology === technology)
    : prb;

  // Peak PRB per site
  const peakMap = {};
  for (const r of techPrb) {
    const key = `${r.technology}::${r.site_name}`;
    const val = Number(r.forecast_value);
    if (!peakMap[key] || val > peakMap[key].peak_prb) {
      peakMap[key] = {
        technology: r.technology,
        site_name:  r.site_name,
        entity_id:  r.entity_id,
        peak_prb:   round(val, 2),
        risk_label: r.risk_label ?? null,
        generated_at: r.generated_at ?? null,
      };
    }
  }

  const sorted = Object.values(peakMap)
    .sort((a, b) => (b.peak_prb ?? 0) - (a.peak_prb ?? 0))
    .slice(0, lim);

  res.json({
    sites: sorted,
    total: Object.keys(peakMap).length,
    generated_at: forecastStats?.generated_at ?? null,
    model: forecastStats?.model ?? null,
    horizon_hours: forecastStats?.horizon_hours ?? null,
  });
});

// ── Forecast: site timeseries ─────────────────────────────────────────────────
// GET /api/forecast/site-detail?site_name=X&technology=4G&metric=avg_prb_dl
app.get('/api/forecast/site-detail', (req, res) => {
  if (!siteForecast.length) return res.status(503).json({ error: 'Forecast not loaded.' });
  const { site_name, technology, metric = 'avg_prb_dl' } = req.query;
  if (!site_name) return res.status(400).json({ error: 'site_name required' });

  const rows = siteForecast.filter(
    r => r.site_name === site_name &&
         r.metric_name === metric &&
         (!technology || r.technology === technology)
  );

  const result = rows.map(r => ({
    timestamp:       r.forecast_timestamp instanceof Date ? r.forecast_timestamp.toISOString() : String(r.forecast_timestamp),
    forecast_value:  round(Number(r.forecast_value), 2),
    lower_bound:     round(Number(r.lower_bound), 2),
    upper_bound:     round(Number(r.upper_bound), 2),
    risk_label:      r.risk_label ?? null,
    technology:      r.technology,
  })).sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  res.json({ site_name, metric, technology, rows: result });
});

// ── Digital Twin simulation ───────────────────────────────────────────────────
app.post('/api/simulate', (req, res) => {
  const { cell_name, tilt_new, rs_power_delta = 0, a3_offset = 0, neighbour_prb = null, baseline_tilt = 6 } = req.body;
  if (!cell_name) return res.status(400).json({ error: 'cell_name required' });

  const r = cellDailyByCell[cell_name];
  if (!r) return res.status(404).json({ error: `Cell '${cell_name}' not found` });

  const cellData = {
    avg_prb:        r.avg_prb_dl        ?? 50,
    avg_users:      r.avg_active_users  ?? 10,
    avg_throughput: r.avg_dl_user_throughput_kbps ?? 20000,
    avg_cqi:        r.avg_cqi           ?? 9,
    avg_ta:         4,       // TA not in new aggregates — mid-range default
    avg_ref_pwr:    170,     // 17 dBm reference (0.1-dBm units) — typical LTE
    baseline_tilt:  Number(baseline_tilt),
    technology:     r.technology ?? 'default',
  };

  const params = {
    tilt_new:       tilt_new ?? cellData.baseline_tilt,
    rs_power_delta: Number(rs_power_delta),
    a3_offset:      Number(a3_offset),
  };

  const result = simulate(cellData, params, neighbour_prb);
  result.cell_name   = cell_name;
  result.technology  = r.technology;
  result.site_name   = r.site_name;
  // Include the real input values so the UI can display them for transparency
  result.real_inputs = {
    avg_prb:       round(r.avg_prb_dl),
    avg_users:     round(r.avg_active_users),
    avg_throughput_mbps: round((r.avg_dl_user_throughput_kbps ?? 0) / 1000, 2),
    avg_cqi:       round(r.avg_cqi),
  };
  res.json(result);
});

// ── Cell analysis streaming (SSE) ─────────────────────────────────────────────
app.post('/api/cell-analysis-stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  const body = JSON.stringify(req.body);
  const opts = {
    hostname: '127.0.0.1', port: 5002, path: '/analyze-stream', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
  };

  const proxy = http.request(opts, (pr) => { pr.pipe(res); });
  proxy.on('error', () => {
    res.write(`data: ${JSON.stringify({ error: 'Analysis agent not available (port 5002). Start AnalysisAgent/agent.py.' })}\n\n`);
    res.end();
  });
  proxy.write(body);
  proxy.end();
});

// ── Map — site geo + live KPIs ───────────────────────────────────────────────
app.get('/api/map/sites', (_req, res) => {
  if (!siteGeo.length) {
    return res.status(503).json({ error: 'Geo data not available. Run DataPipeline/generate_site_geo.py first.' });
  }

  // Build a quick lookup: site_name -> aggregated KPIs from site_daily_kpis
  const siteKpi = {};
  for (const s of siteDailyLatest) {
    siteKpi[s.site_name] = s;
  }

  // Build per-cell lookup for cell-level health
  const cellKpi = cellDailyByCell;

  const result = siteGeo.map(site => {
    const kpi = siteKpi[site.site_name] ?? null;
    const hasAlert = kpi ? (
      kpi.high_congestion_flag || kpi.severe_congestion_flag ||
      kpi.low_throughput_flag  || kpi.high_drop_rate_flag    ||
      kpi.poor_quality_flag    || kpi.low_data_quality_flag
    ) : false;

    return {
      site_name:     site.site_name,
      lat:           site.lat,
      lng:           site.lng,
      health_status: kpi?.health_status   ?? 'Unknown',
      health_score:  round(kpi?.composite_health_score) ?? null,
      congestion:    round(kpi?.congestion_score)        ?? null,
      throughput:    Math.round(kpi?.avg_dl_user_throughput_kbps ?? 0),
      prb:           round(kpi?.avg_prb_dl)              ?? null,
      has_alert:     hasAlert,
      cells: site.cells.map(c => {
        const ck = cellKpi[c.cell_name] ?? null;
        return {
          cell_name:  c.cell_name,
          azimuth:    c.azimuth,
          technology: c.technology,
          health:     round(ck?.composite_health_score) ?? null,
          congestion: round(ck?.congestion_score)        ?? null,
          has_alert:  ck ? Boolean(
            ck.high_congestion_flag || ck.severe_congestion_flag ||
            ck.low_throughput_flag  || ck.high_drop_rate_flag    ||
            ck.poor_quality_flag    || ck.low_data_quality_flag
          ) : false,
        };
      }),
    };
  });

  res.json({ sites: result, date: latestDate });
});

// ── Chat (proxy → Python agent /chat on 5002) ────────────────────────────────
app.post('/api/chat', (req, res) => {
  const body = JSON.stringify(req.body);
  const opts  = {
    hostname: '127.0.0.1', port: 5002, path: '/chat', method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
  };
  const proxy = http.request(opts, (pr) => {
    let data = '';
    pr.on('data', c => { data += c; });
    pr.on('end', () => {
      try { res.json(JSON.parse(data)); }
      catch { res.status(502).json({ error: 'Bad response from chat service' }); }
    });
  });
  proxy.on('error', () =>
    res.status(503).json({ response: 'Chat service unavailable. Make sure the backend is running (it auto-starts the agent).' })
  );
  proxy.write(body);
  proxy.end();
});

// ── Analysis Agent subprocess ───────────────────────────────────────────────
let agentProcess = null;

function spawnAgent() {
  const agentScript = path.join(__dirname, '..', 'AnalysisAgent', 'agent.py');
  const py = process.platform === 'win32' ? 'python' : 'python3';

  console.log(`[Agent] Starting Python analysis agent (${py} ${agentScript})…`);
  agentProcess = spawn(py, [agentScript], {
    cwd: path.join(__dirname, '..', 'AnalysisAgent'),
    env: { ...process.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  agentProcess.stdout.on('data', d =>
    process.stdout.write('[Agent] ' + d.toString())
  );
  agentProcess.stderr.on('data', d =>
    process.stderr.write('[Agent] ' + d.toString())
  );
  agentProcess.on('exit', (code, signal) => {
    if (signal !== 'SIGTERM' && signal !== 'SIGKILL') {
      console.warn(`[Agent] Process exited (code=${code}). AI analysis features will fall back to local summaries.`);
    }
    agentProcess = null;
  });
  agentProcess.on('error', (err) => {
    console.warn(`[Agent] Failed to start: ${err.message}. Make sure Python and the AnalysisAgent dependencies are installed.`);
    agentProcess = null;
  });
}

function stopAgent() {
  if (agentProcess) {
    agentProcess.kill();
    agentProcess = null;
  }
}

for (const sig of ['exit', 'SIGINT', 'SIGTERM']) {
  process.on(sig, () => { stopAgent(); });
}

// ── Startup ──────────────────────────────────────────────────────────────────
async function start() {
  console.log('═══════════════════════════════════════════');
  console.log('   P2M Telecom Analytics Backend  v2.0   ');
  console.log('═══════════════════════════════════════════');
  spawnAgent();
  await loadData();
  app.listen(PORT, () => {
    console.log(`\n✓  http://localhost:${PORT}\n`);
    console.log(`   Cells   : ${cellDailyLatest.length.toLocaleString()}`);
    console.log(`   Sites   : ${siteDailyLatest.length.toLocaleString()}`);
    console.log(`   Alerts  : ${alertsLatest.length.toLocaleString()} flagged cells`);
    console.log(`   Hourly  : ${techHourly.length.toLocaleString()} rows`);
    console.log('═══════════════════════════════════════════');
  });
}

start().catch(err => { console.error('Startup failed:', err); process.exit(1); });
