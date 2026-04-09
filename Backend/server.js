'use strict';

const express = require('express');
const cors    = require('cors');
const fs      = require('fs');
const path    = require('path');
const http    = require('http');
const { parse } = require('csv-parse');
const { simulate: dtSimulate } = require('../DigitalTwin/simulation');

const app  = express();
const PORT = 5000;

app.use(cors());
app.use(express.json());

const CSV_PATH = path.join(__dirname, '..', 'Dataset', 'data_set_radio_1.csv');

// ── In-memory cache ────────────────────────────────────────────────────────
let csvRows   = [];  // all parsed CSV rows
let cellKpis  = {};  // { cellName: { kpi_* } } – populated once at startup
let cellIndex = {};  // { cellName: [ { ts, row }, … ] } sorted asc by ts – for fallback lookups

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
    const avgPrb      = avgField(rows, 'ft_physical_resource_blocks_load_dl');
    const avgUsers    = avgField(rows, 'l_traffic_activeuser_dl_avg');
    const avgThrput   = avgField(rows, THRPUT_COL);
    const avgCqi      = avgField(rows, 'ft_4g_lte_average_reported_cqi');
    const avgTa       = avgField(rows, 'ot_average_ta');
    const avgRefPwr   = avgField(rows, 'referencesignalpwr');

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

const THRPUT_COL = 'ft_ave_4g_lte_dl_user_thrput_without_last_tti_all___kbps__kbit_';

// Parse "DD-MM-YYYY HH:MM" → UTC timestamp (ms) for chronological comparison
function parseDT(dt) {
  const [datePart, timePart = '00:00'] = dt.trim().split(' ');
  const [dd, mm, yyyy] = datePart.split('-');
  const [hh, min] = timePart.split(':');
  return Date.UTC(+yyyy, +mm - 1, +dd, +hh, +min);
}

function avgField(rows, field) {
  return rows.reduce((s, r) => s + num(r[field]), 0) / rows.length;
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
    sumPrb    += num(r.ft_physical_resource_blocks_load_dl);
    sumThrput += num(r[THRPUT_COL]);
    sumUsers  += num(r.l_traffic_activeuser_dl_avg);
    sumCqi    += num(r.ft_4g_lte_average_reported_cqi);
  }

  const avgThroughput = sumThrput / n;
  const avgUsers      = sumUsers  / n;

  // Rough total traffic: sum of (throughput × active_users × 1 h) in kbits → convert to KB
  const totalTrafficKB = csvRows.reduce((s, r) => {
    return s + num(r[THRPUT_COL]) * num(r.l_traffic_activeuser_dl_avg) * 3600;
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
    const avgActiveUsers = avgField(rows, 'l_traffic_activeuser_dl_avg');
    const avgPrb         = avgField(rows, 'ft_physical_resource_blocks_load_dl');
    const avgCqi         = avgField(rows, 'ft_4g_lte_average_reported_cqi');
    const avgSignalPower = avgField(rows, 'referencesignalpwr');

    const cell = {
      cell_name:       cellName,
      enodeb_name:     first.enodeb_name,
      latitude:        num(first.latitude_sector),
      longitude:       num(first.longitude_sector),
      azimuth:         num(first.azimuth),
      frequency_band:  first.frequency_band,
      state:           mapKpiStatus(cellKpis[cellName]?.kpi_cell_status) || computeState(avgThroughput, avgActiveUsers, avgPrb),
      throughput:      Math.round(avgThroughput),
      active_users:    Math.round(avgActiveUsers * 10) / 10,
      cqi:             Math.round(avgCqi         * 10) / 10,
      resource_blocks: Math.round(avgPrb         * 10) / 10,
      signal_power:    Math.round(avgSignalPower),
      tilt:            6,
      // KPI fields
      kpi_congestion_risk:  cellKpis[cellName]?.kpi_congestion_risk  ?? null,
      kpi_congestion_label: cellKpis[cellName]?.kpi_congestion_label ?? null,
      kpi_uei:              cellKpis[cellName]?.kpi_uei               ?? null,
      kpi_cqi_modulation:   cellKpis[cellName]?.kpi_cqi_modulation    ?? null,
      kpi_coverage_quality: cellKpis[cellName]?.kpi_coverage_quality  ?? null,
      kpi_cell_efficiency:  cellKpis[cellName]?.kpi_cell_efficiency   ?? null,
      kpi_composite_health: cellKpis[cellName]?.kpi_composite_health  ?? null,
      kpi_ta_distance_m:    cellKpis[cellName]?.kpi_ta_distance_m     ?? null,
      kpi_ta_zone:          cellKpis[cellName]?.kpi_ta_zone           ?? null,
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
      avg_active_users: Math.round(avgField(rows, 'l_traffic_activeuser_dl_avg') * 10) / 10,
      avg_cqi:          Math.round(avgField(rows, 'ft_4g_lte_average_reported_cqi') * 10) / 10,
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
    bandMap[band].sum   += num(r.l_traffic_activeuser_dl_avg);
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

// ── GET /api/map/datetimes ─────────────────────────────────────────────────
// All unique "DD-MM-YYYY HH:MM" datetime strings in the dataset, sorted.
app.get('/api/map/datetimes', (_req, res) => {
  const set = new Set();
  for (const r of csvRows) set.add(r.date.trim());
  res.json([...set].sort());
});

// ── GET /api/map/kpis?datetime=DD-MM-YYYY HH:MM ───────────────────────────
// Per-cell KPIs for the selected snapshot.
// For cells with no data at the exact datetime, falls back to the closest
// earlier row for that cell (most recent data before the selected time).
app.get('/api/map/kpis', (req, res) => {
  const { datetime } = req.query;
  if (!datetime) return res.status(400).json({ error: 'datetime query parameter required' });

  const selectedTs = parseDT(datetime);

  const result = {};
  for (const [cellName, entries] of Object.entries(cellIndex)) {
    // Binary-search for the last entry with ts ≤ selectedTs
    let lo = 0, hi = entries.length - 1, chosen = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (entries[mid].ts <= selectedTs) { chosen = entries[mid].row; lo = mid + 1; }
      else hi = mid - 1;
    }
    if (!chosen) continue; // all rows are after selected time – skip

    const prb    = num(chosen.ft_physical_resource_blocks_load_dl);
    const users  = num(chosen.l_traffic_activeuser_dl_avg);
    const thrput = num(chosen[THRPUT_COL]);
    const cqi    = num(chosen.ft_4g_lte_average_reported_cqi);
    const ta     = num(chosen.ot_average_ta);
    const refPwr = num(chosen.referencesignalpwr);

    const congestion = congestionRiskScore(prb, users);
    const uei        = userExperienceIndex(cqi, thrput);
    const coverage   = coverageQualityKpi(refPwr, ta);
    const efficiency = cellEfficiencyScore(thrput, prb);
    const health     = compositeHealth(congestion, uei, coverage, efficiency);

    result[cellName] = {
      kpi_congestion_risk:  Math.round(congestion  * 100) / 100,
      kpi_congestion_label: congestionLabel(congestion),
      kpi_uei:              Math.round(uei         * 100) / 100,
      kpi_cqi_modulation:   cqiModulationClass(cqi),
      kpi_ta_distance_m:    Math.round(taToDistanceM(ta) * 100) / 100,
      kpi_ta_zone:          taZone(ta),
      kpi_coverage_quality: Math.round(coverage    * 100) / 100,
      kpi_cell_efficiency:  Math.round(efficiency  * 100) / 100,
      kpi_composite_health: Math.round(health      * 100) / 100,
      kpi_cell_status:      cellStatus(health),
    };
  }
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
    const avgPrb         = avgField(rows, 'ft_physical_resource_blocks_load_dl');
    const avgActiveUsers = avgField(rows, 'l_traffic_activeuser_dl_avg');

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

// ── POST /api/digital-twin/simulate ───────────────────────────────────────
// Runs the Digital Twin simulation for a single cell.
// Body:
//   { cell_name, params: { tilt_new, rs_power_delta, a3_offset }, neighbour_prb? }
app.post('/api/digital-twin/simulate', (req, res) => {
  const { cell_name, params = {}, neighbour_prb = null } = req.body;

  if (!cell_name) {
    return res.status(400).json({ error: 'cell_name is required' });
  }

  // Collect grouped rows for this cell
  const rows = csvRows.filter(r => r.cell_name === cell_name);
  if (!rows.length) {
    return res.status(404).json({ error: `Cell '${cell_name}' not found in dataset` });
  }

  // Build averaged raw metrics
  const cellData = {
    avg_prb:        avgField(rows, 'ft_physical_resource_blocks_load_dl'),
    avg_users:      avgField(rows, 'l_traffic_activeuser_dl_avg'),
    avg_throughput: avgField(rows, THRPUT_COL),
    avg_cqi:        avgField(rows, 'ft_4g_lte_average_reported_cqi'),
    avg_ta:         avgField(rows, 'ot_average_ta'),
    avg_ref_pwr:    avgField(rows, 'referencesignalpwr'),
    baseline_tilt:  6, // default baseline electrical tilt (degrees)
  };

  try {
    const result = dtSimulate(cellData, params, neighbour_prb);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: 'Simulation engine error: ' + err.message });
  }
});

// ── POST /api/cell-analysis ────────────────────────────────────────────────
// Proxies analysis requests to the Python LLM agent on port 5002.
// Body: { cells: ['cell_name_1', 'cell_name_2', …] }
app.post('/api/cell-analysis', (req, res) => {
  const body = JSON.stringify(req.body);

  const options = {
    hostname: '127.0.0.1',
    port: 5002,
    path: '/analyze',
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
        res.status(proxyRes.statusCode).json(JSON.parse(data));
      } catch (_) {
        res.status(502).json({ error: 'Invalid response from analysis agent' });
      }
    });
  });

  proxyReq.on('error', () => {
    res.status(503).json({
      error: 'Analysis agent unavailable. Start it with: python AnalysisAgent/agent.py',
    });
  });

  proxyReq.write(body);
  proxyReq.end();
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

// ── Startup ────────────────────────────────────────────────────────────────
async function start() {
  console.log('Loading dataset…');
  await loadCSV();
  console.log(`Loaded ${csvRows.length} rows.`);

  console.log('Computing KPIs…');
  cellKpis = computeAllCellKpis();
  console.log(`KPIs computed for ${Object.keys(cellKpis).length} cells.`);

  // Build per-cell time-sorted index for snapshot fallback lookups
  for (const r of csvRows) {
    const ts = parseDT(r.date);
    if (!cellIndex[r.cell_name]) cellIndex[r.cell_name] = [];
    cellIndex[r.cell_name].push({ ts, row: r });
  }
  for (const entries of Object.values(cellIndex)) {
    entries.sort((a, b) => a.ts - b.ts);
  }
  console.log(`Cell index built for ${Object.keys(cellIndex).length} cells.`);

  app.listen(PORT, () => {
    console.log(`Server ready → http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Startup error:', err);
  process.exit(1);
});
