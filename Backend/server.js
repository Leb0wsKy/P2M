'use strict';

const express = require('express');
const cors    = require('cors');
const fs      = require('fs');
const path    = require('path');
const http    = require('http');
const { parse } = require('csv-parse');

const app  = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

const CSV_PATH = path.join(__dirname, '..', 'Dataset', 'data_set_radio_1_clean.csv');

// ── In-memory cache ────────────────────────────────────────────────────────
let csvRows  = [];  // all parsed CSV rows
let cellKpis = {};  // { cellName: { kpi_* } } – populated once at startup

// ── CSV loader ─────────────────────────────────────────────────────────────
function loadCSV() {
  return new Promise((resolve, reject) => {
    const rows = [];
    fs.createReadStream(CSV_PATH)
      .pipe(parse({ columns: true, trim: true }))
      .on('data', (row) => rows.push(row))
      .on('end',  () => { csvRows = rows; resolve(); })
      .on('error', reject);
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// KPI ENGINE  –  exact port of kpis.py logic
// ═══════════════════════════════════════════════════════════════════════════

// Constants (mirrors kpis.py)
const PRB_WEIGHT          = 0.70;
const USER_WEIGHT         = 0.30;
const PRB_USER_NORM_REF   = 200;
const CQI_MAX             = 15;
const THRPUT_NORM_REF     = 75000;   // kbps
const EFFICIENCY_NORM_REF = 500;     // kbps / %PRB
const TA_TO_METERS        = 78.12;
const TA_NEAR_M           = 500;
const TA_MID_M            = 2000;
const STATUS_GOOD         = 70;
const STATUS_WATCH        = 45;

// _clip_normalize(value, low, high) → [0,1]
function clipNorm(value, low, high) {
  return Math.min(1, Math.max(0, (value - low) / (high - low)));
}

// KPI 1 — Congestion Risk Score [0-100]
// Formula: (0.70 × PRB_norm) + (0.30 × user_norm)  × 100
function congestionRiskScore(prbLoadPct, activeUsersDl) {
  const prbNorm  = clipNorm(prbLoadPct,    0, 100);
  const userNorm = clipNorm(activeUsersDl, 0, PRB_USER_NORM_REF);
  return (PRB_WEIGHT * prbNorm + USER_WEIGHT * userNorm) * 100;
}

function congestionLabel(score) {
  if (score >= 70) return 'High';
  if (score >= 45) return 'Medium';
  return 'Low';
}

// KPI 2 — User Experience Index [0-100]
// Formula: (0.50 × CQI_norm + 0.50 × thrput_norm) × 100
function userExperienceIndex(cqi, dlThroughputKbps) {
  const cqiNorm    = clipNorm(cqi,             0, CQI_MAX);
  const thrputNorm = clipNorm(dlThroughputKbps, 0, THRPUT_NORM_REF);
  return (0.50 * cqiNorm + 0.50 * thrputNorm) * 100;
}

function cqiModulationClass(cqi) {
  if (cqi < 0)  return 'Invalid';
  if (cqi <= 6) return 'QPSK';
  if (cqi <= 9) return '16QAM';
  return '64QAM+';
}

// KPI 3 — Coverage Quality [0-100]
// rsrp_coverage_score: piecewise linear interp over breakpoints
function rsrpCoverageScore(refPwr) {
  const bpts   = [-110, -95, -85, -70];
  const scores = [  25,  50,  75, 100];
  if (refPwr <= bpts[0]) return 0;
  if (refPwr >= bpts[bpts.length - 1]) return 100;
  for (let i = 0; i < bpts.length - 1; i++) {
    if (refPwr >= bpts[i] && refPwr <= bpts[i + 1]) {
      const t = (refPwr - bpts[i]) / (bpts[i + 1] - bpts[i]);
      return scores[i] + t * (scores[i + 1] - scores[i]);
    }
  }
  return 0;
}

function taToDistanceM(avgTa) {
  return avgTa * TA_TO_METERS;
}

function taZone(avgTa) {
  const dist = taToDistanceM(avgTa);
  if (dist <= TA_NEAR_M) return 'Near';
  if (dist <= TA_MID_M)  return 'Mid';
  return 'Far';
}

// coverage_quality = 0.60 × rsrp_score + 0.40 × ta_score
// ta_score = (1 − clip(avg_ta / 1282, 0, 1)) × 100
function coverageQualityKpi(refPwr, avgTa) {
  const rsrpScore = rsrpCoverageScore(refPwr);
  const taScore   = (1 - clipNorm(avgTa, 0, 1282)) * 100;
  return 0.60 * rsrpScore + 0.40 * taScore;
}

// KPI 4 — Cell Efficiency [0-100]
// raw_ratio = dl_throughput / max(prb_load, 1)
// score = clip(raw_ratio / 500, 0, 1) × 100
function cellEfficiencyScore(dlThroughputKbps, prbLoadPct) {
  const safePrb  = Math.max(prbLoadPct, 1);
  const rawRatio = dlThroughputKbps / safePrb;
  return clipNorm(rawRatio, 0, EFFICIENCY_NORM_REF) * 100;
}

// KPI 5 — Composite Health [0-100]
// congestion_health = 100 − congestion_risk
// health = 0.40×congestion_health + 0.30×uei + 0.20×coverage + 0.10×efficiency
function compositeHealth(congestion, uei, coverage, efficiency) {
  const congestionHealth = 100 - congestion;
  const score = 0.40 * congestionHealth
              + 0.30 * uei
              + 0.20 * coverage
              + 0.10 * efficiency;
  return Math.min(100, Math.max(0, score));
}

function cellStatus(health) {
  if (health >= STATUS_GOOD)  return 'Good';
  if (health >= STATUS_WATCH) return 'Watch';
  return 'Alert';
}

// Map kpi_cell_status → frontend state string
function mapKpiStatus(status) {
  switch ((status || '').toLowerCase()) {
    case 'good':  return 'good';
    case 'watch': return 'warning';
    case 'alert': return 'poor';
    default:      return null;
  }
}

// Build cellKpis cache from csvRows, grouped by cell_name
function computeAllCellKpis() {
  const groups = {};
  for (const r of csvRows) {
    if (!groups[r.cell_name]) groups[r.cell_name] = [];
    groups[r.cell_name].push(r);
  }

  const result = {};
  for (const [cellName, rows] of Object.entries(groups)) {
    const avgPrb      = avgField(rows, 'prb_utilization');
    const avgUsers    = avgField(rows, 'active_users');
    const avgThrput   = avgField(rows, THRPUT_COL);
    const avgCqi      = avgField(rows, 'cqi');
    const avgTa       = avgField(rows, 'timing_advance');
    const avgRefPwr   = avgField(rows, 'ref_signal_power_dbm');

    const congestion = congestionRiskScore(avgPrb, avgUsers);
    const uei        = userExperienceIndex(avgCqi, avgThrput);
    const coverage   = coverageQualityKpi(avgRefPwr, avgTa);
    const efficiency = cellEfficiencyScore(avgThrput, avgPrb);
    const health     = compositeHealth(congestion, uei, coverage, efficiency);

    result[cellName] = {
      kpi_congestion_risk:   Math.round(congestion  * 100) / 100,
      kpi_congestion_label:  congestionLabel(congestion),
      kpi_uei:               Math.round(uei         * 100) / 100,
      kpi_cqi_modulation:    cqiModulationClass(avgCqi),
      kpi_ta_distance_m:     Math.round(taToDistanceM(avgTa) * 100) / 100,
      kpi_ta_zone:           taZone(avgTa),
      kpi_coverage_quality:  Math.round(coverage    * 100) / 100,
      kpi_cell_efficiency:   Math.round(efficiency  * 100) / 100,
      kpi_composite_health:  Math.round(health      * 100) / 100,
      kpi_cell_status:       cellStatus(health),
    };
  }
  return result;
}

// ── Helpers ────────────────────────────────────────────────────────────────
const num = (v) => parseFloat(v) || 0;

const THRPUT_COL = 'throughput_kbps';

function avgField(rows, field) {
  const valid = rows.filter(r => r[field] !== '' && r[field] != null);
  if (!valid.length) return 0;
  return valid.reduce((s, r) => s + parseFloat(r[field]), 0) / valid.length;
}

function computeState(avgThroughput, avgActiveUsers, avgPrb) {
  if (avgPrb > 90 || avgActiveUsers > 4 || avgThroughput < 4000) return 'poor';
  if (avgPrb > 80 || avgActiveUsers > 1 || avgThroughput < 10000) return 'warning';
  return 'good';
}

// ── GET /api/kpis ──────────────────────────────────────────────────────────
// Aggregate KPI cards shown on the main dashboard.
app.get('/api/kpis', (_req, res) => {
  if (!csvRows.length) return res.json({});

  const n = csvRows.length;
  let sumPrb = 0, sumThrput = 0, sumUsers = 0, sumCqi = 0;

  for (const r of csvRows) {
    sumPrb    += num(r.prb_utilization);
    sumThrput += num(r[THRPUT_COL]);
    sumUsers  += num(r.active_users);
    sumCqi    += num(r.cqi);
  }

  const avgThroughput = sumThrput / n;
  const avgUsers      = sumUsers  / n;

  // Rough total traffic: sum of (throughput × active_users × 1 h) in kbits → convert to KB
  const totalTrafficKB = csvRows.reduce((s, r) => {
    return s + num(r[THRPUT_COL]) * num(r.active_users) * 3600;
  }, 0) / 1024;

  res.json({
    avg_prb_utilization:  Math.round((sumPrb  / n) * 10) / 10,
    avg_throughput:       Math.round(avgThroughput),
    avg_active_users:     Math.round(avgUsers  * 10) / 10,
    avg_cqi:              Math.round((sumCqi   / n) * 10) / 10,
    total_traffic_volume: Math.round(totalTrafficKB),
  });
});

// ── GET /api/cell-locations ────────────────────────────────────────────────
// Per-cell data used by the map and the KPI popup card.
app.get('/api/cell-locations', (_req, res) => {
  if (!csvRows.length) return res.json([]);

  // Group by cell_name
  const groups = {};
  for (const r of csvRows) {
    if (!groups[r.cell_name]) groups[r.cell_name] = [];
    groups[r.cell_name].push(r);
  }

  const cells = Object.entries(groups).map(([cellName, rows]) => {
    const first = rows[0];

    const avgThroughput  = avgField(rows, THRPUT_COL);
    const avgActiveUsers = avgField(rows, 'active_users');
    const avgPrb         = avgField(rows, 'prb_utilization');
    const avgCqi         = avgField(rows, 'cqi');
    const avgSignalPower = avgField(rows, 'ref_signal_power_dbm');

    const cell = {
      cell_name:       cellName,
      enodeb_name:     first.enodeb_name,
      latitude:        num(first.latitude),
      longitude:       num(first.longitude),
      azimuth:         num(first.azimuth),
      frequency_band:  first.frequency_band,
      state:           mapKpiStatus(cellKpis[cellName]?.kpi_cell_status) || computeState(avgThroughput, avgActiveUsers, avgPrb),
      throughput:      Math.round(avgThroughput),
      active_users:    Math.round(avgActiveUsers * 10) / 10,
      cqi:             Math.round(avgCqi         * 10) / 10,
      resource_blocks: Math.round(avgPrb         * 10) / 10,
      signal_power:    Math.round(avgSignalPower),
      tilt:            6,
    };

    return cell;
  });

  res.json(cells);
});

// ── GET /api/timeseries/dates ──────────────────────────────────────────────
// Returns the sorted list of unique dates present in the dataset.
app.get('/api/timeseries/dates', (_req, res) => {
  const datesSet = new Set();
  for (const r of csvRows) {
    // date column format: "15-11-2025 10:00"
    datesSet.add(r.date.split(' ')[0]);
  }
  res.json([...datesSet].sort());
});

// ── GET /api/timeseries/hourly?date=DD-MM-YYYY ────────────────────────────
// Hourly averages for a given date, consumed by TimeSeriesChart.
app.get('/api/timeseries/hourly', (req, res) => {
  const { date } = req.query;
  if (!date) return res.status(400).json({ error: 'date query parameter required' });

  const filtered = csvRows.filter((r) => r.date.startsWith(date));
  if (!filtered.length) return res.json([]);

  // Group by hour token (e.g. "10:00")
  const hourMap = {};
  for (const r of filtered) {
    const time = r.date.split(' ')[1] || '00:00';
    if (!hourMap[time]) hourMap[time] = [];
    hourMap[time].push(r);
  }

  const result = Object.entries(hourMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([time, rows]) => ({
      time,
      avg_throughput:  Math.round(avgField(rows, THRPUT_COL)),
      avg_active_users: Math.round(avgField(rows, 'active_users') * 10) / 10,
      avg_cqi:          Math.round(avgField(rows, 'cqi') * 10) / 10,
    }));

  res.json(result);
});

// ── GET /api/frequency-distribution?date=DD-MM-YYYY ──────────────────────
// Avg active users grouped by frequency band, consumed by FrequencyChart.
app.get('/api/frequency-distribution', (req, res) => {
  const { date } = req.query;
  const rows = date ? csvRows.filter((r) => r.date.startsWith(date)) : csvRows;
  if (!rows.length) return res.json([]);

  const bandMap = {};
  for (const r of rows) {
    const band = r.frequency_band;
    if (!bandMap[band]) bandMap[band] = { sum: 0, count: 0, cells: new Set() };
    bandMap[band].sum   += num(r.active_users);
    bandMap[band].count += 1;
    bandMap[band].cells.add(r.cell_name);
  }

  const result = Object.entries(bandMap)
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([band, d]) => ({
      band,
      avg_active_users: Math.round((d.sum / d.count) * 100) / 100,
      cell_count:       d.cells.size,
    }));

  res.json(result);
});

// ── GET /api/cell-kpis  (all cells) ───────────────────────────────────────
app.get('/api/cell-kpis', (_req, res) => {
  res.json(cellKpis);
});

// ── GET /api/cell-kpis/:cellName ────────────────────────────────────────────
app.get('/api/cell-kpis/:cellName', (req, res) => {
  const kpis = cellKpis[req.params.cellName];
  if (!kpis) return res.status(404).json({ error: `Cell '${req.params.cellName}' not found` });
  res.json(kpis);
});

// ── GET /api/alerts ────────────────────────────────────────────────────────
// Derives alerts from per-cell averaged metrics.
app.get('/api/alerts', (_req, res) => {
  if (!csvRows.length) return res.json([]);

  const groups = {};
  for (const r of csvRows) {
    if (!groups[r.cell_name]) groups[r.cell_name] = [];
    groups[r.cell_name].push(r);
  }

  const alerts = [];
  let id = 1;
  const timestamp = new Date().toISOString();

  for (const [cellName, rows] of Object.entries(groups)) {
    const avgThroughput  = avgField(rows, THRPUT_COL);
    const avgPrb         = avgField(rows, 'prb_utilization');
    const avgActiveUsers = avgField(rows, 'active_users');

    if (avgPrb > 90) {
      alerts.push({ id: id++, severity: 'critical', cell_name: cellName,
        message: `PRB utilization critical: ${avgPrb.toFixed(1)}%`, timestamp });
    } else if (avgPrb > 80) {
      alerts.push({ id: id++, severity: 'high', cell_name: cellName,
        message: `High PRB utilization: ${avgPrb.toFixed(1)}%`, timestamp });
    }

    if (avgThroughput < 4000) {
      alerts.push({ id: id++, severity: 'critical', cell_name: cellName,
        message: `Critical low throughput: ${Math.round(avgThroughput)} kbps`, timestamp });
    } else if (avgThroughput < 10000) {
      alerts.push({ id: id++, severity: 'high', cell_name: cellName,
        message: `Low throughput: ${Math.round(avgThroughput)} kbps`, timestamp });
    }

    if (avgActiveUsers > 4) {
      alerts.push({ id: id++, severity: 'high', cell_name: cellName,
        message: `High active user count: ${avgActiveUsers.toFixed(1)}`, timestamp });
    } else if (avgActiveUsers > 1) {
      alerts.push({ id: id++, severity: 'medium', cell_name: cellName,
        message: `Elevated active users: ${avgActiveUsers.toFixed(1)}`, timestamp });
    }
  }

  res.json(alerts);
});

// ── POST /api/chat ─────────────────────────────────────────────────────────
// Proxies chat messages to the Python chatbot service on port 5001.
app.post('/api/chat', (req, res) => {
  const body = JSON.stringify(req.body);

  const options = {
    hostname: '127.0.0.1',
    port: 5001,
    path: '/chat',
    method: 'POST',
    headers: {
      'Content-Type':   'application/json',
      'Content-Length': Buffer.byteLength(body),
    },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    let data = '';
    proxyRes.on('data',  (chunk) => { data += chunk; });
    proxyRes.on('end',   () => {
      try {
        res.json(JSON.parse(data));
      } catch (_) {
        res.status(502).json({ error: 'Invalid response from chat service' });
      }
    });
  });

  proxyReq.on('error', () => {
    res.status(503).json({
      response: 'Chat service unavailable. Please start the Python chatbot service on port 5001.',
    });
  });

  proxyReq.write(body);
  proxyReq.end();
});

// ── GET /api/inventory/cells ──────────────────────────────────────────────
// Static cell inventory: one record per cell (no KPI aggregation).
// Use this for the map base layer and cell management table.
app.get('/api/inventory/cells', (_req, res) => {
  if (!csvRows.length) return res.json([]);
  const seen = new Set();
  const cells = [];
  for (const r of csvRows) {
    if (seen.has(r.cell_name)) continue;
    seen.add(r.cell_name);
    cells.push({
      cell_name:      r.cell_name,
      enodeb_name:    r.enodeb_name,
      latitude:       num(r.latitude),
      longitude:      num(r.longitude),
      azimuth:        num(r.azimuth),
      frequency_band: r.frequency_band,
      cell_fdd_tdd:   r.cell_mode,
      local_cell_id:  r.localcell_id,
    });
  }
  res.json(cells);
});

// ── GET /api/inventory/sites ──────────────────────────────────────────────
// Static site inventory: one record per eNodeB.
app.get('/api/inventory/sites', (_req, res) => {
  if (!csvRows.length) return res.json([]);
  const siteMap = {};
  for (const r of csvRows) {
    const site = r.enodeb_name;
    if (!siteMap[site]) {
      siteMap[site] = {
        enodeb_name: site,
        latitude:    num(r.latitude),
        longitude:   num(r.longitude),
        cells:       new Set(),
        bands:       new Set(),
      };
    }
    siteMap[site].cells.add(r.cell_name);
    siteMap[site].bands.add(r.frequency_band);
  }
  const sites = Object.values(siteMap).map(s => ({
    enodeb_name: s.enodeb_name,
    latitude:    s.latitude,
    longitude:   s.longitude,
    cell_count:  s.cells.size,
    bands:       [...s.bands].sort((a, b) => Number(a) - Number(b)),
    cell_names:  [...s.cells],
  }));
  res.json(sites);
});

// ── GET /api/map/snapshot?date=DD-MM-YYYY[&hour=HH:MM] ───────────────────
// Per-cell KPI snapshot for a specific date (+ optional hour).
// Returns { cellName: { kpi_*, avg_prb, avg_users, avg_throughput, avg_cqi } }
// Used by the map to color sectors dynamically by date/hour.
app.get('/api/map/snapshot', (req, res) => {
  const { date, hour } = req.query;
  if (!date) return res.status(400).json({ error: 'date query parameter required' });

  const filtered = csvRows.filter(r =>
    hour ? r.date === `${date} ${hour}` : r.date.startsWith(date)
  );
  if (!filtered.length) return res.json({});

  const groups = {};
  for (const r of filtered) {
    if (!groups[r.cell_name]) groups[r.cell_name] = [];
    groups[r.cell_name].push(r);
  }

  const snapshot = {};
  for (const [cellName, rows] of Object.entries(groups)) {
    const avgPrb    = avgField(rows, 'prb_utilization');
    const avgUsers  = avgField(rows, 'active_users');
    const avgThrput = avgField(rows, THRPUT_COL);
    const avgCqi    = avgField(rows, 'cqi');
    const avgTa     = avgField(rows, 'timing_advance');
    const avgRefPwr = avgField(rows, 'ref_signal_power_dbm');

    const congestion = congestionRiskScore(avgPrb, avgUsers);
    const uei        = userExperienceIndex(avgCqi, avgThrput);
    const coverage   = coverageQualityKpi(avgRefPwr, avgTa);
    const efficiency = cellEfficiencyScore(avgThrput, avgPrb);
    const health     = compositeHealth(congestion, uei, coverage, efficiency);

    snapshot[cellName] = {
      kpi_congestion_risk:   Math.round(congestion  * 100) / 100,
      kpi_congestion_label:  congestionLabel(congestion),
      kpi_uei:               Math.round(uei         * 100) / 100,
      kpi_cqi_modulation:    cqiModulationClass(avgCqi),
      kpi_ta_distance_m:     Math.round(taToDistanceM(avgTa) * 100) / 100,
      kpi_ta_zone:           taZone(avgTa),
      kpi_coverage_quality:  Math.round(coverage    * 100) / 100,
      kpi_cell_efficiency:   Math.round(efficiency  * 100) / 100,
      kpi_composite_health:  Math.round(health      * 100) / 100,
      kpi_cell_status:       cellStatus(health),
      avg_prb:               Math.round(avgPrb      * 10)  / 10,
      avg_users:             Math.round(avgUsers     * 10)  / 10,
      avg_throughput:        Math.round(avgThrput),
      avg_cqi:               Math.round(avgCqi       * 10)  / 10,
    };
  }
  res.json(snapshot);
});

// ── Startup ────────────────────────────────────────────────────────────────
async function start() {
  console.log('Loading dataset…');
  await loadCSV();
  console.log(`Loaded ${csvRows.length} rows.`);

  console.log('Computing KPIs…');
  cellKpis = computeAllCellKpis();
  console.log(`KPIs computed for ${Object.keys(cellKpis).length} cells.`);

  app.listen(PORT, () => {
    console.log(`Server ready → http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Startup error:', err);
  process.exit(1);
});
