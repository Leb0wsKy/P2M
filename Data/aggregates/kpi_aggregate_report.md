# KPI Aggregate Report

*Generated: 2026-05-09 16:56:12*

---

## Summary

- **input_file:** Data/processed/all_tech_normalized.parquet
- **total_rows:** 17922078
- **technologies:** ['4G', '5G']

### date_range

- **min:** 2026-03-21 00:00:00
- **max:** 2026-04-20 16:00:00

### output_files

- **cell_hourly_kpis:** 17909111
- **cell_daily_kpis:** 757457
- **site_hourly_kpis:** 2092439
- **site_daily_kpis:** 88565
- **technology_hourly_kpis:** 1472
- **technology_daily_kpis:** 62
- **latest_cell_snapshot:** 33381

---

## Output Files

| File | Description |
|------|-------------|
| `cell_hourly_kpis.parquet` | Hourly KPIs per cell |
| `cell_daily_kpis.parquet` | Daily KPIs per cell |
| `site_hourly_kpis.parquet` | Hourly KPIs per site |
| `site_daily_kpis.parquet` | Daily KPIs per site |
| `technology_hourly_kpis.parquet` | Hourly KPIs per technology |
| `technology_daily_kpis.parquet` | Daily KPIs per technology |
| `latest_cell_snapshot.parquet` | Most recent record per cell |

## Composite Scores

| Score | Description |
|-------|-------------|
| `congestion_score` | 0-100; 70+ = High congestion |
| `user_experience_score` | 0-100; based on CQI + throughput |
| `efficiency_score` | 0-100; throughput per PRB unit |
| `reliability_score` | 0-100; success rates and drop rate |
| `composite_health_score` | 0-100; weighted composite |

## Alert Flags

| Flag | Trigger Condition |
|------|------------------|
| `high_congestion_flag` | congestion_score >= 70 |
| `severe_congestion_flag` | avg_prb_dl >= 90% |
| `low_throughput_flag` | 4G < 4,000 kbps or 5G < 15,000 kbps |
| `high_drop_rate_flag` | avg_drop_rate > 5% |
| `poor_quality_flag` | avg_cqi < 7 |
| `low_data_quality_flag` | avg_data_quality_score < 50% |