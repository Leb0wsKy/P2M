# DataPipeline — P2M Telecom Radio Analytics

## Purpose

This pipeline processes raw 4G/LTE and 5G/NR performance counter CSV exports
into clean, analytics-ready Parquet datasets for dashboards, KPI monitoring,
alerts, and future ML/AI features.

The pipeline handles multi-GB files safely through chunked processing and
produces normalized, validated, and aggregated outputs.

---

## Dataset Overview

| Parameter | 4G/LTE | 5G/NR |
|-----------|--------|-------|
| File size | ~5.26 GB | ~700 MB |
| Records | ~16,063,681 | ~1,858,397 |
| Columns | 56 | 67 |
| Time range | 2026-03-21 → 2026-04-20 | 2026-03-21 → 2026-04-20 |

> **Important:** These are performance counter exports — they do **not** contain
> latitude, longitude, azimuth, frequency band, antenna tilt, antenna height,
> or transmit power. A separate site inventory/configuration file is required
> for map-sector rendering and Digital Twin simulation.

---

## Folder Structure

```
DataPipeline/
├── profile_raw_datasets.py     # Step 1 — Profile raw CSVs
├── normalize_4g_5g.py          # Step 2 — Normalize and clean to Parquet
├── build_kpi_aggregates.py     # Step 3 — Build KPI aggregates
├── validate_processed_data.py  # Step 4 — Validate all outputs
└── README.md                   # This file

Data/
├── raw/
│   ├── 4g.csv                  # Raw 4G performance counters (input)
│   └── 5g.csv                  # Raw 5G performance counters (input)
├── profiling/
│   ├── 4g_raw_profile.json
│   ├── 5g_raw_profile.json
│   └── raw_profile_report.md
├── processed/
│   ├── 4g_normalized.parquet
│   ├── 5g_normalized.parquet
│   ├── all_tech_normalized.parquet
│   ├── normalization_stats.json
│   └── normalization_report.md
├── aggregates/
│   ├── cell_hourly_kpis.parquet
│   ├── cell_daily_kpis.parquet
│   ├── site_hourly_kpis.parquet
│   ├── site_daily_kpis.parquet
│   ├── technology_hourly_kpis.parquet
│   ├── technology_daily_kpis.parquet
│   ├── latest_cell_snapshot.parquet
│   ├── kpi_aggregate_report.md
│   └── kpi_aggregate_stats.json
└── validation/
    ├── validation_report.md
    └── validation_stats.json
```

---

## Dependencies

Install with pip:

```bash
pip install pandas numpy pyarrow duckdb
```

Or use the project root `requirements.txt`:

```bash
pip install -r requirements.txt
```

### Recommended versions

| Package | Purpose |
|---------|---------|
| `pandas` | Chunked CSV reading, DataFrame processing |
| `numpy` | Numeric computation, percentile estimation |
| `pyarrow` | Streaming Parquet read/write |
| `duckdb` | (Optional) Efficient in-process SQL aggregation |

---

## How to Run

### Step 1 — Profile Raw Datasets

```bash
python DataPipeline/profile_raw_datasets.py \
  --lte Data/raw/4g.csv \
  --nr  Data/raw/5g.csv \
  --output-dir Data/profiling \
  --chunksize 250000
```

Reads raw CSVs in chunks. Outputs JSON profiles and a Markdown report.
Does **not** require full files to fit in memory.

### Step 2 — Normalize 4G and 5G

```bash
python DataPipeline/normalize_4g_5g.py \
  --lte Data/raw/4g.csv \
  --nr  Data/raw/5g.csv \
  --output-dir Data/processed \
  --chunksize 250000
```

Normalizes column names, converts KPI columns to numeric, applies cleaning rules,
writes per-technology and combined Parquet files. Footer rows are removed.

### Step 3 — Build KPI Aggregates

```bash
python DataPipeline/build_kpi_aggregates.py \
  --input Data/processed/all_tech_normalized.parquet \
  --output-dir Data/aggregates
```

Reads the combined normalized Parquet and produces hourly/daily aggregates
at cell, site, and technology level. Computes composite scores and alert flags.

### Step 4 — Validate

```bash
python DataPipeline/validate_processed_data.py \
  --processed-dir Data/processed \
  --aggregates-dir Data/aggregates \
  --output-dir Data/validation
```

Validates all required output files for integrity, column presence, value ranges,
and structural correctness. Exits with code 1 if any check fails.

---

## Expected Inputs

| File | Description |
|------|-------------|
| `Data/raw/4g.csv` | Raw 4G/LTE performance counter export (56 columns) |
| `Data/raw/5g.csv` | Raw 5G/NR performance counter export (67 columns) |

**Timestamp format in raw CSVs:** `MM-DD-YYYY HH:MM`  
Example: `03-21-2026 00:00`

---

## Expected Outputs

### Profiling (`Data/profiling/`)
- `4g_raw_profile.json` — Full JSON profile of the 4G file
- `5g_raw_profile.json` — Full JSON profile of the 5G file
- `raw_profile_report.md` — Human-readable profiling report

### Processed (`Data/processed/`)
- `4g_normalized.parquet` — Normalized 4G data
- `5g_normalized.parquet` — Normalized 5G data
- `all_tech_normalized.parquet` — Combined 4G + 5G normalized data
- `normalization_stats.json` — Processing statistics
- `normalization_report.md` — Normalization report

### Aggregates (`Data/aggregates/`)
- `cell_hourly_kpis.parquet` — Hourly KPIs per cell
- `cell_daily_kpis.parquet` — Daily KPIs per cell
- `site_hourly_kpis.parquet` — Hourly KPIs per site
- `site_daily_kpis.parquet` — Daily KPIs per site
- `technology_hourly_kpis.parquet` — Hourly KPIs per technology
- `technology_daily_kpis.parquet` — Daily KPIs per technology
- `latest_cell_snapshot.parquet` — Most recent record per cell
- `kpi_aggregate_report.md` — Aggregate report
- `kpi_aggregate_stats.json` — Aggregate statistics

### Validation (`Data/validation/`)
- `validation_report.md` — Human-readable validation report
- `validation_stats.json` — Machine-readable validation results

---

## NIL / Missing Value Policy

Raw CSV files contain missing values represented as:

```
NIL  nil  NULL  null  N/A  NA  -  --  (empty string)
```

All of these are treated as missing (`NaN`).  
CSV reading uses:
```python
na_values=["NIL", "nil", "NULL", "null", "N/A", "NA", "-", "--", ""]
keep_default_na=True
```

**Missing KPI values are never replaced with 0.**  
KPI columns are converted with `pd.to_numeric(col, errors="coerce")`:
- Invalid text → `NaN`
- NIL → `NaN`
- Missing → `NaN`

All aggregations (mean, sum, percentile) ignore `NaN` values and do not count
them as zero.

---

## Cleaning Rules

Applied during normalization (`normalize_4g_5g.py`):

| Rule | Columns | Action |
|------|---------|--------|
| 0 ≤ value ≤ 100 | All percentage KPIs (`prb_dl`, `drop_rate`, `rrc_success_rate`, etc.) | Out-of-range → `NaN` |
| 0 ≤ cqi ≤ 15 | `cqi` | Out-of-range → `NaN` |
| value ≥ 0 | Traffic, throughput, active users, delay | Negative → `NaN` |

Out-of-range values become `null`, **not** `0`.

---

## Data Quality Columns

Added per row during normalization:

| Column | Description |
|--------|-------------|
| `data_quality_score` | % of critical KPI columns that are non-null (0–100) |
| `missing_critical_kpi_count` | Count of null critical KPIs in this row |

**Critical KPIs:** `prb_dl`, `active_users`, `dl_user_throughput_kbps`, `cqi`, `total_traffic_gb`, `drop_rate`

---

## KPI Formulas

### congestion_score
```
prb_norm   = clip(avg_prb_dl / 100, 0, 1)
users_norm = clip(avg_active_users / 200, 0, 1)
congestion_score = (0.70 * prb_norm + 0.30 * users_norm) * 100
```
- `null` if `prb_dl` or `active_users` is missing
- Labels: Low (<45), Medium (45–70), High (≥70)

### user_experience_score
```
cqi_norm = clip(avg_cqi / 15, 0, 1)
# 4G: throughput_norm = clip(avg_dl_user_throughput_kbps / 75000, 0, 1)
# 5G: throughput_norm = clip(avg_dl_user_throughput_kbps / 300000, 0, 1)
user_experience_score = (0.50 * cqi_norm + 0.50 * throughput_norm) * 100
```
- `null` if `cqi` or `dl_user_throughput_kbps` is missing

### efficiency_score
```
raw_ratio = avg_dl_user_throughput_kbps / max(avg_prb_dl, 1)
# 4G: efficiency_score = clip(raw_ratio / 500, 0, 1) * 100
# 5G: efficiency_score = clip(raw_ratio / 2000, 0, 1) * 100
```
- `null` if `dl_user_throughput_kbps` or `prb_dl` is missing

### reliability_score
```
# 4G uses: rrc_success_rate, erab_setup_success_rate, handover_success_rate
# 5G uses: setup_success_rate, inter_sgnb_pscell_change_sr, intra_sgnb_pscell_change_sr
# Both use: (100 - drop_rate)
reliability_score = mean of available components
```
- Missing KPIs excluded (not treated as 0)

### composite_health_score
```
composite_health_score =
    0.30 * (100 - congestion_score)
  + 0.25 * user_experience_score
  + 0.15 * efficiency_score
  + 0.20 * reliability_score
  + 0.10 * data_quality_score
```
Missing components are excluded and the remaining weights are rescaled proportionally.
- `low_data_quality_flag = true` if `data_quality_score < 50`
- Labels: Good (≥70), Watch (45–70), Alert (<45), Unknown (null)

### Alert Flags

| Flag | Condition |
|------|-----------|
| `high_congestion_flag` | `congestion_score >= 70` |
| `severe_congestion_flag` | `avg_prb_dl >= 90%` |
| `low_throughput_flag` | 4G: `avg_dl_user_throughput_kbps < 4,000 kbps`; 5G: `< 15,000 kbps` |
| `high_drop_rate_flag` | `avg_drop_rate > 5%` |
| `poor_quality_flag` | `avg_cqi < 7` |
| `low_data_quality_flag` | `avg_data_quality_score < 50%` |

> Alerts are **never** triggered from missing data. All flags use `notna()` guards.

---

## Notes on Missing Inventory / Configuration Data

The raw 4G and 5G CSV files are **performance counter exports only**.  
They do **not** contain:

- Latitude / Longitude
- Azimuth
- Frequency band
- Antenna tilt
- Antenna height
- Transmit power

A separate **site inventory / configuration file** will be required for:

- Map-based sector visualization (CellMap component)
- Digital Twin simulation (DigitalTwin/simulation.js)
- Coverage area rendering

Until that file is available, geographic and configuration features remain
unavailable in the pipeline output.
