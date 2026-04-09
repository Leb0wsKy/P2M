# P2M — LTE Network Dashboard

## Project Structure

```
P2M/
├── Backend/
│   ├── server.js       ← Express API server (Node.js, port 5000)
│   ├── kpis.py         ← Reference/prototype for KPI formulas (NOT executed)
│   └── package.json
├── Dataset/
│   └── data_set_radio_1.csv   ← LTE radio performance data
└── Frontend/
    └── src/            ← React app (port 3000)
```

---

## Running the Project

### Backend
```bash
cd Backend
npm install        # once
npm start          # → http://localhost:5000
```

### Frontend
```bash
cd Frontend
npm install        # once
npm start          # → http://localhost:3000
```

> The backend must be running before the frontend loads any data.

---

## Backend — `server.js`

### How it starts
1. Reads `Dataset/data_set_radio_1.csv` into memory (`csvRows[]`).
2. Computes per-cell KPIs and caches them in `cellKpis{}`.
3. Starts the Express server on **port 5000**.

---

## Dataset — CSV Columns

| Column | Description |
|--------|-------------|
| `date` | Timestamp — format `DD-MM-YYYY HH:MM` |
| `enodeb_name` | Base station name |
| `cell_name` | Unique cell identifier |
| `latitude_sector`, `longitude_sector` | Cell GPS coordinates |
| `azimuth` | Antenna direction (degrees) |
| `frequency_band` | Band number (1, 3, 20…) |
| `l_traffic_activeuser_dl_avg` | Average active DL users |
| `ft_physical_resource_blocks_load_dl` | PRB utilization % (0–100) |
| `ft_ave_4g_lte_dl_user_thrput_..._kbps__kbit_` | Avg DL user throughput (kbps) |
| `ft_4g_lte_average_reported_cqi` | Average CQI (0–15) |
| `ot_average_ta` | Average Timing Advance (TA units) |
| `referencesignalpwr` | Reference signal power (dBm) |

---

## API Endpoints

### `GET /api/kpis`
Global aggregate KPI cards for the dashboard.

**Response:**
```json
{
  "avg_prb_utilization": 45.2,
  "avg_throughput": 18500,
  "avg_active_users": 1.4,
  "avg_cqi": 9.8,
  "total_traffic_volume": 12345678
}
```

---

### `GET /api/cell-locations`
Per-cell data used by the map and popup cards.

**Response (array):**
```json
[
  {
    "cell_name": "site_0001_f3",
    "enodeb_name": "site_0001",
    "latitude": 35.91589,
    "longitude": 10.53269,
    "azimuth": 310,
    "frequency_band": "20",
    "state": "good",           // "good" | "warning" | "poor"
    "throughput": 18935,
    "active_users": 0.5,
    "cqi": 9.1,
    "resource_blocks": 26.3,
    "signal_power": 182,
    "tilt": 6
  }
]
```

**Cell state logic (fallback if KPI not computed):**
- `poor`    → PRB > 90% OR users > 4 OR throughput < 4000 kbps
- `warning` → PRB > 80% OR users > 1 OR throughput < 10000 kbps
- `good`    → everything else

---

### `GET /api/timeseries/dates`
List of unique dates available in the dataset.

**Response:** `["15-11-2025", "16-11-2025", ...]`

---

### `GET /api/timeseries/hourly?date=DD-MM-YYYY`
Hourly breakdown for a specific date, used by the Time Series chart.

**Response (array sorted by time):**
```json
[
  {
    "time": "10:00",
    "avg_throughput": 18935,
    "avg_active_users": 0.5,
    "avg_cqi": 9.1
  }
]
```

---

### `GET /api/frequency-distribution?date=DD-MM-YYYY`
Average active users per frequency band, used by the Frequency chart.
`date` is optional — omitting it aggregates all dates.

**Response (array sorted by band):**
```json
[
  { "band": "1",  "avg_active_users": 1.2, "cell_count": 5 },
  { "band": "3",  "avg_active_users": 0.9, "cell_count": 3 },
  { "band": "20", "avg_active_users": 0.4, "cell_count": 4 }
]
```

---

### `GET /api/cell-kpis`
All computed KPIs for every cell (object keyed by cell name).

---

### `GET /api/cell-kpis/:cellName`
KPIs for a single cell. Returns `404` if cell not found.

**Response:**
```json
{
  "kpi_congestion_risk":  35.20,
  "kpi_congestion_label": "Low",
  "kpi_uei":              61.80,
  "kpi_cqi_modulation":   "16QAM",
  "kpi_ta_distance_m":    350.12,
  "kpi_ta_zone":          "Near",
  "kpi_coverage_quality": 72.40,
  "kpi_cell_efficiency":  47.10,
  "kpi_composite_health": 68.50,
  "kpi_cell_status":      "Watch"
}
```

---

### `GET /api/alerts`
Auto-generated alerts based on per-cell averages.

**Severity levels:**
| Condition | Severity |
|-----------|----------|
| PRB > 90% | `critical` |
| PRB > 80% | `high` |
| Throughput < 4000 kbps | `critical` |
| Throughput < 10000 kbps | `high` |
| Active users > 4 | `high` |
| Active users > 1 | `medium` |

**Response (array):**
```json
[
  {
    "id": 1,
    "severity": "critical",
    "cell_name": "site_0001_l1",
    "message": "PRB utilization critical: 91.2%",
    "timestamp": "2026-04-07T10:00:00.000Z"
  }
]
```

---

### `POST /api/chat`
Proxies chat messages to a Python chatbot service running on **port 5001**.

**Request body:** `{ "message": "How many cells are congested?" }`

**Note:** If port 5001 is not running, returns:
```json
{ "response": "Chat service unavailable. Please start the Python chatbot service on port 5001." }
```

---

## KPI Formulas

All formulas are implemented in `server.js` (ported from `kpis.py`).

### KPI 1 — Congestion Risk Score `[0–100]`
```
score = (0.70 × PRB_norm + 0.30 × user_norm) × 100
```
- PRB normalized against 0–100%
- Users normalized against 0–200
- Label: **Low** < 45 | **Medium** 45–70 | **High** ≥ 70

### KPI 2 — User Experience Index (UEI) `[0–100]`
```
score = (0.50 × CQI_norm + 0.50 × throughput_norm) × 100
```
- CQI normalized against 0–15
- Throughput normalized against 0–75,000 kbps
- CQI modulation class: QPSK (≤6) | 16QAM (≤9) | 64QAM+ (>9)

### KPI 3 — Coverage Quality `[0–100]`
```
score = 0.60 × RSRP_score + 0.40 × TA_score
```
- RSRP score: piecewise linear — 0 at −110 dBm → 100 at −70 dBm
- TA score: `(1 − clip(avg_ta / 1282, 0, 1)) × 100`
- TA zone: **Near** ≤ 500 m | **Mid** ≤ 2000 m | **Far** > 2000 m
- TA → meters: `avg_ta × 78.12`

### KPI 4 — Cell Efficiency `[0–100]`
```
raw_ratio = dl_throughput / max(prb_load, 1)
score = clip(raw_ratio / 500, 0, 1) × 100
```
Reference: 500 kbps per %PRB

### KPI 5 — Composite Health `[0–100]`
```
health = 0.40 × (100 − congestion)
       + 0.30 × UEI
       + 0.20 × coverage
       + 0.10 × efficiency
```
- Cell status: **Good** ≥ 70 | **Watch** 45–70 | **Alert** < 45

---

## Frontend Pages & What They Consume

| Page / Component | API Endpoints Used |
|------------------|--------------------|
| Dashboard (App.js) | `/api/kpis`, `/api/cell-locations`, `/api/timeseries/dates`, `/api/timeseries/hourly`, `/api/frequency-distribution` |
| CellMap | `/api/cell-locations` |
| TimeSeriesChart | `/api/timeseries/hourly` |
| FrequencyChart | `/api/frequency-distribution` |
| KPICard | `/api/kpis` |
| CellManagement | `/api/cell-locations`, `/api/cell-kpis` |
| CellsAnalysis | `/api/cell-kpis` |
| RushHour | `/api/timeseries/hourly`, `/api/timeseries/dates` |
| Alerts | `/api/alerts` |
| Chatbot | `/api/chat` → proxied to Python service on port 5001 |
