# P2M Forecast Report

**Generated:** 2026-05-09T23:47:33Z

---

## Configuration

| Parameter | Value |
|-----------|-------|
| Input: technology_hourly | `Data\aggregates/technology_hourly_kpis.parquet` |
| Input: site_hourly | `Data\aggregates/site_hourly_kpis.parquet` |
| Forecast horizon | 48 hours |
| Top sites | 200 |
| History window | 14 days |
| Model | `seasonal_baseline_v1` |

---

## Output Summary

| Level | Entities forecasted | Total rows |
|-------|---------------------|------------|
| Technology | 2 | 480 |
| Site | 200 | 48,000 |

---

## Technology-Level Forecast Summary


**4G**

- `avg_prb_dl`: mean=34.50, peak=49.91, trough=17.29
- `avg_active_users`: mean=16.10, peak=18.89, trough=12.00
- `avg_dl_user_throughput_kbps`: mean=17086.40, peak=23080.74, trough=12695.03
- `sum_total_traffic_gb`: mean=99510.81, peak=137294.80, trough=53209.65
- `congestion_score`: mean=26.56, peak=37.77, trough=13.90


**5G**

- `avg_prb_dl`: mean=16.89, peak=23.65, trough=9.78
- `avg_active_users`: mean=17.33, peak=18.81, trough=14.97
- `avg_dl_user_throughput_kbps`: mean=48032.39, peak=59108.29, trough=40172.94
- `sum_total_traffic_gb`: mean=31487.17, peak=43587.88, trough=17861.20
- `congestion_score`: mean=14.43, peak=19.32, trough=9.09


---

## Top 20 Highest-Risk Sites (Peak Forecasted PRB)

| Rank | Technology | Site | Peak PRB (%) | Risk |
|------|-----------|------|-------------|------|
| 1 | 4G | site566_0090_LM | 96.4 | Critical |
| 2 | 4G | site956_0177 | 94.5 | Critical |
| 3 | 4G | site1049_0047_LM | 94.2 | Critical |
| 4 | 4G | site2228_0039_LM | 93.2 | Critical |
| 5 | 4G | site147_0102_BO_RO | 92.5 | Critical |
| 6 | 4G | site85_0032_TC | 92.1 | Critical |
| 7 | 4G | site824_0119_LM | 91.4 | Critical |
| 8 | 4G | site1187_0003_LM | 90.9 | Critical |
| 9 | 4G | site2115_0057_LM | 89.9 | High |
| 10 | 4G | site2097_0129_LM | 89.5 | High |
| 11 | 4G | site2008_0221_LM | 89.1 | High |
| 12 | 4G | site1259_0045_LM | 89.0 | High |
| 13 | 4G | site214_0021_LM | 88.8 | High |
| 14 | 4G | site450_0097_TF | 88.8 | High |
| 15 | 4G | site2206_0318_LM | 88.5 | High |
| 16 | 4G | site2494_0204_TF | 88.4 | High |
| 17 | 4G | site1596_0036_LM | 88.1 | High |
| 18 | 5G | site914_0034_TC | 88.0 | High |
| 19 | 4G | site1403_0101_LM | 87.9 | High |
| 20 | 4G | site1242_0076_LM | 87.8 | High |

---

## Congestion Risk Labels (PRB-based)

| Risk Level | PRB Threshold |
|-----------|---------------|
| Low | < 70% |
| Medium | 70% -- 84.9% |
| High | 85% -- 89.9% |
| Critical | >= 90% |

---

## Model Explanation

### Seasonal Baseline (`seasonal_baseline_v1`)

For each entity (technology or site) and each metric:

1. **Gather history**: All observations within the last 14 days.
2. **Same-hour pool**: Filter to rows matching the target hour-of-day (0-23).
3. **Forecast value**:
   ```
   forecast = 0.7 * mean(same-hour history)
            + 0.3 * most_recent_observed_value
   ```
4. **Prediction interval** (approx. 95%):
   ```
   lower = forecast - 1.96 * std(same-hour history)   [clamped to 0]
   upper = forecast + 1.96 * std(same-hour history)
   ```
5. **Fallbacks** (in order):
   - If 1-2 same-hour observations: use them (warn about sparse data).
   - If 0 same-hour observations: use rolling mean of last 14 days.
   - If no data at all: skip the entity/metric (emit warning, output no rows).

To replace this model with Prophet, ARIMA, or an ML approach, implement the
same function signature and output schema while preserving `model_name` field.

---

## Limitations

- **No trend component**: assumes stable week-over-week patterns.
- **No external regressors** (weather, planned events, maintenance windows).
- **Prediction intervals** may be underestimated when same-hour history < 7 obs.
- **Site scope**: Limited to top 200 sites ranked by risk.
- **Cell-level**: Not included in this MVP (cell_hourly_kpis.parquet too large).
- **5G reliability KPIs**: avg_rrc_success_rate, avg_erab_setup_success_rate,
  avg_handover_success_rate are NaN for 5G -- those metrics are not forecasted.
- **Dataset coverage**: ~31 days of history provides exactly 4-5 same-hour
  observations per day-of-week, which is borderline for stable interval estimates.

---

## Warnings (5 total)

- [WARN] site:4G::site205_0017_TC/avg_prb_dl: no same-hour history for hours [10, 11, 12, 13, 14, 15, 16] -- used rolling mean (46.82)
- [WARN] site:4G::site205_0017_TC/avg_active_users: no same-hour history for hours [10, 11, 12, 13, 14, 15, 16] -- used rolling mean (24.62)
- [WARN] site:4G::site205_0017_TC/avg_dl_user_throughput_kbps: no same-hour history for hours [10, 11, 12, 13, 14, 15, 16] -- used rolling mean (17937.15)
- [WARN] site:4G::site205_0017_TC/sum_total_traffic_gb: no same-hour history for hours [10, 11, 12, 13, 14, 15, 16] -- used rolling mean (52.67)
- [WARN] site:4G::site205_0017_TC/congestion_score: no same-hour history for hours [10, 11, 12, 13, 14, 15, 16] -- used rolling mean (36.47)
