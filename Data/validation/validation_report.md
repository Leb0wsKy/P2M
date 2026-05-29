# Validation Report

*Generated: 2026-05-09 17:19:43*

---

## Summary

| Metric | Value |
|--------|-------|
| Total checks | 104 |
| Passed | 104 |
| Failed | 0 |
| Warnings | 0 |
| Pass rate | 100.0% |

## Passed Checks

- ✔ File exists: processed/4g_normalized.parquet
- ✔ File exists: processed/5g_normalized.parquet
- ✔ File exists: processed/all_tech_normalized.parquet
- ✔ File exists: processed/normalization_stats.json
- ✔ File exists: processed/normalization_report.md
- ✔ File exists: aggregates/cell_hourly_kpis.parquet
- ✔ File exists: aggregates/cell_daily_kpis.parquet
- ✔ File exists: aggregates/site_hourly_kpis.parquet
- ✔ File exists: aggregates/site_daily_kpis.parquet
- ✔ File exists: aggregates/technology_hourly_kpis.parquet
- ✔ File exists: aggregates/technology_daily_kpis.parquet
- ✔ File exists: aggregates/latest_cell_snapshot.parquet
- ✔ File exists: aggregates/kpi_aggregate_report.md
- ✔ File exists: aggregates/kpi_aggregate_stats.json
- ✔ [all_tech_normalized] Non-empty: 17,922,078 rows, 26 columns
- ✔ [all_tech_normalized] All required columns present
- ✔ [all_tech_normalized] All 17,922,078 timestamp values are valid
- ✔ [all_tech_normalized] Technology values valid: {'4G', '5G'}
- ✔ [all_tech_normalized] Column 'prb_dl': all values in 0-100 range (or null)
- ✔ [all_tech_normalized] Column 'prb_ul': all values in 0-100 range (or null)
- ✔ [all_tech_normalized] Column 'drop_rate': all values in 0-100 range (or null)
- ✔ [all_tech_normalized] Column 'rrc_success_rate': all values in 0-100 range (or null)
- ✔ [all_tech_normalized] Column 'erab_setup_success_rate': all values in 0-100 range (or null)
- ✔ [all_tech_normalized] Column 'handover_success_rate': all values in 0-100 range (or null)
- ✔ [all_tech_normalized] Column 'data_quality_score': all values in 0-100 range (or null)
- ✔ [all_tech_normalized] Column 'cqi': all values in 0-15 range (or null)
- ✔ [all_tech_normalized] Column 'dl_traffic_gb': no negative values (or null)
- ✔ [all_tech_normalized] Column 'ul_traffic_gb': no negative values (or null)
- ✔ [all_tech_normalized] Column 'total_traffic_gb': no negative values (or null)
- ✔ [all_tech_normalized] Column 'dl_user_throughput_kbps': no negative values (or null)
- ✔ [all_tech_normalized] Column 'ul_user_throughput_kbps': no negative values (or null)
- ✔ [all_tech_normalized] Column 'dl_throughput_kbps': no negative values (or null)
- ✔ [all_tech_normalized] Column 'ul_throughput_kbps': no negative values (or null)
- ✔ [all_tech_normalized] Column 'active_users': no negative values (or null)
- ✔ [all_tech_normalized] Column 'delay_ms': no negative values (or null)
- ✔ [all_tech_normalized] No footer rows detected
- ✔ [all_tech_normalized] Column 'data_quality_score': all values in valid range 0-100 (or null)
- ✔ [4g_normalized] Non-empty: 16,063,681 rows, 26 columns
- ✔ [4g_normalized] All 16,063,681 timestamp values are valid
- ✔ [4g_normalized] Column 'prb_dl': all values in 0-100 range (or null)
- ✔ [4g_normalized] Column 'prb_ul': all values in 0-100 range (or null)
- ✔ [4g_normalized] Column 'drop_rate': all values in 0-100 range (or null)
- ✔ [4g_normalized] Column 'rrc_success_rate': all values in 0-100 range (or null)
- ✔ [4g_normalized] Column 'erab_setup_success_rate': all values in 0-100 range (or null)
- ✔ [4g_normalized] Column 'handover_success_rate': all values in 0-100 range (or null)
- ✔ [4g_normalized] Column 'data_quality_score': all values in 0-100 range (or null)
- ✔ [4g_normalized] Column 'cqi': all values in 0-15 range (or null)
- ✔ [4g_normalized] Column 'dl_traffic_gb': no negative values (or null)
- ✔ [4g_normalized] Column 'ul_traffic_gb': no negative values (or null)
- ✔ [4g_normalized] Column 'total_traffic_gb': no negative values (or null)
- ✔ [4g_normalized] Column 'dl_user_throughput_kbps': no negative values (or null)
- ✔ [4g_normalized] Column 'ul_user_throughput_kbps': no negative values (or null)
- ✔ [4g_normalized] Column 'dl_throughput_kbps': no negative values (or null)
- ✔ [4g_normalized] Column 'ul_throughput_kbps': no negative values (or null)
- ✔ [4g_normalized] Column 'active_users': no negative values (or null)
- ✔ [4g_normalized] Column 'delay_ms': no negative values (or null)
- ✔ [4g_normalized] No footer rows detected
- ✔ [5g_normalized] Non-empty: 1,858,397 rows, 24 columns
- ✔ [5g_normalized] All 1,858,397 timestamp values are valid
- ✔ [5g_normalized] Column 'prb_dl': all values in 0-100 range (or null)
- ✔ [5g_normalized] Column 'prb_ul': all values in 0-100 range (or null)
- ✔ [5g_normalized] Column 'drop_rate': all values in 0-100 range (or null)
- ✔ [5g_normalized] Column 'setup_success_rate': all values in 0-100 range (or null)
- ✔ [5g_normalized] Column 'inter_sgnb_pscell_change_sr': all values in 0-100 range (or null)
- ✔ [5g_normalized] Column 'intra_sgnb_pscell_change_sr': all values in 0-100 range (or null)
- ✔ [5g_normalized] Column 'uplink_bler': all values in 0-100 range (or null)
- ✔ [5g_normalized] Column 'data_quality_score': all values in 0-100 range (or null)
- ✔ [5g_normalized] Column 'cqi': all values in 0-15 range (or null)
- ✔ [5g_normalized] Column 'dl_traffic_gb': no negative values (or null)
- ✔ [5g_normalized] Column 'ul_traffic_gb': no negative values (or null)
- ✔ [5g_normalized] Column 'total_traffic_gb': no negative values (or null)
- ✔ [5g_normalized] Column 'dl_user_throughput_kbps': no negative values (or null)
- ✔ [5g_normalized] Column 'ul_user_throughput_kbps': no negative values (or null)
- ✔ [5g_normalized] Column 'active_users': no negative values (or null)
- ✔ [5g_normalized] Column 'delay_ms': no negative values (or null)
- ✔ [5g_normalized] No footer rows detected
- ✔ [cell_hourly] Non-empty: 17,909,111 rows, 43 columns
- ✔ [cell_hourly] All 17,909,111 timestamp values are valid
- ✔ [cell_hourly] Technology values valid: {'4G', '5G'}
- ✔ [cell_hourly] Column 'avg_data_quality_score': all values in valid range 0-100 (or null)
- ✔ [cell_daily] Non-empty: 757,457 rows, 43 columns
- ✔ [cell_daily] All 757,457 timestamp values are valid
- ✔ [cell_daily] Technology values valid: {'4G', '5G'}
- ✔ [cell_daily] Column 'avg_data_quality_score': all values in valid range 0-100 (or null)
- ✔ [site_hourly] Non-empty: 2,092,439 rows, 42 columns
- ✔ [site_hourly] All 2,092,439 timestamp values are valid
- ✔ [site_hourly] Technology values valid: {'4G', '5G'}
- ✔ [site_hourly] Column 'avg_data_quality_score': all values in valid range 0-100 (or null)
- ✔ [site_daily] Non-empty: 88,565 rows, 42 columns
- ✔ [site_daily] All 88,565 timestamp values are valid
- ✔ [site_daily] Technology values valid: {'4G', '5G'}
- ✔ [site_daily] Column 'avg_data_quality_score': all values in valid range 0-100 (or null)
- ✔ [technology_hourly] Non-empty: 1,472 rows, 41 columns
- ✔ [technology_hourly] All 1,472 timestamp values are valid
- ✔ [technology_hourly] Technology values valid: {'4G', '5G'}
- ✔ [technology_hourly] Column 'avg_data_quality_score': all values in valid range 0-100 (or null)
- ✔ [technology_daily] Non-empty: 62 rows, 41 columns
- ✔ [technology_daily] All 62 timestamp values are valid
- ✔ [technology_daily] Technology values valid: {'4G', '5G'}
- ✔ [technology_daily] Column 'avg_data_quality_score': all values in valid range 0-100 (or null)
- ✔ [latest_cell_snapshot] Non-empty: 33,381 rows, 28 columns
- ✔ [latest_cell_snapshot] All 33,381 rows are unique per (technology, cell_name)
- ✔ [latest_cell_snapshot] All 33,381 timestamp values are valid
- ✔ [latest_cell_snapshot] Technology values valid: {'4G', '5G'}

## Failed Checks

- None

## Warnings

- None

## File Statistics

| File | Rows | Columns | Date Range |
|------|------|---------|------------|
| `all_tech_normalized` | 17,922,078 | 26 | 2026-03-21 00:00:00 → 2026-04-20 16:00:00 |
| `4g_normalized` | 16,063,681 | 26 | 2026-03-21 00:00:00 → 2026-04-20 16:00:00 |
| `5g_normalized` | 1,858,397 | 24 | 2026-03-21 00:00:00 → 2026-04-20 14:00:00 |
| `cell_hourly` | 17,909,111 | 43 | 2026-03-21 00:00:00 → 2026-04-20 16:00:00 |
| `cell_daily` | 757,457 | 43 | 2026-03-21 00:00:00 → 2026-04-20 00:00:00 |
| `site_hourly` | 2,092,439 | 42 | 2026-03-21 00:00:00 → 2026-04-20 16:00:00 |
| `site_daily` | 88,565 | 42 | 2026-03-21 00:00:00 → 2026-04-20 00:00:00 |
| `technology_hourly` | 1,472 | 41 | 2026-03-21 00:00:00 → 2026-04-20 16:00:00 |
| `technology_daily` | 62 | 41 | 2026-03-21 00:00:00 → 2026-04-20 00:00:00 |
| `latest_cell_snapshot` | 33,381 | 28 | 2026-03-22 11:00:00 → 2026-04-20 16:00:00 |

## Technology Counts per File


**all_tech_normalized:** {'4G': 16063681, '5G': 1858397}

**cell_hourly:** {'4G': 16050714, '5G': 1858397}

**cell_daily:** {'4G': 678500, '5G': 78957}

**site_hourly:** {'4G': 1516946, '5G': 575493}

**site_daily:** {'4G': 64116, '5G': 24449}

**technology_hourly:** {'4G': 737, '5G': 735}

**technology_daily:** {'5G': 31, '4G': 31}

**latest_cell_snapshot:** {'4G': 29823, '5G': 3558}

## Null Summaries for Key KPIs


### all_tech_normalized

| Column | Null Count | Null % |
|--------|-----------|--------|
| `prb_dl` | 2,103,425 | 11.74% |
| `active_users` | 451,797 | 2.52% |
| `dl_user_throughput_kbps` | 2,282,540 | 12.74% |
| `cqi` | 2,218,757 | 12.38% |
| `total_traffic_gb` | 451,899 | 2.52% |
| `drop_rate` | 2,267,805 | 12.65% |

### 4g_normalized

| Column | Null Count | Null % |
|--------|-----------|--------|
| `prb_dl` | 2,046,767 | 12.74% |
| `active_users` | 451,797 | 2.81% |
| `dl_user_throughput_kbps` | 2,173,845 | 13.53% |
| `cqi` | 2,137,154 | 13.3% |
| `total_traffic_gb` | 451,797 | 2.81% |
| `drop_rate` | 2,181,001 | 13.58% |

### 5g_normalized

| Column | Null Count | Null % |
|--------|-----------|--------|
| `prb_dl` | 56,658 | 3.05% |
| `active_users` | 0 | 0.0% |
| `dl_user_throughput_kbps` | 108,695 | 5.85% |
| `cqi` | 81,603 | 4.39% |
| `total_traffic_gb` | 102 | 0.01% |
| `drop_rate` | 86,804 | 4.67% |

### cell_hourly

| Column | Null Count | Null % |
|--------|-----------|--------|
| `avg_prb_dl` | 2,102,846 | 11.74% |
| `avg_active_users` | 451,509 | 2.52% |
| `avg_dl_user_throughput_kbps` | 2,281,950 | 12.74% |
| `avg_cqi` | 2,218,169 | 12.39% |
| `sum_total_traffic_gb` | 451,611 | 2.52% |
| `avg_drop_rate` | 2,267,040 | 12.66% |

### cell_daily

| Column | Null Count | Null % |
|--------|-----------|--------|
| `avg_prb_dl` | 88,287 | 11.66% |
| `avg_active_users` | 18,832 | 2.49% |
| `avg_dl_user_throughput_kbps` | 89,098 | 11.76% |
| `avg_cqi` | 88,745 | 11.72% |
| `sum_total_traffic_gb` | 18,832 | 2.49% |
| `avg_drop_rate` | 89,084 | 11.76% |

### site_hourly

| Column | Null Count | Null % |
|--------|-----------|--------|
| `avg_prb_dl` | 63,656 | 3.04% |
| `avg_active_users` | 42,284 | 2.02% |
| `avg_dl_user_throughput_kbps` | 66,749 | 3.19% |
| `avg_cqi` | 64,997 | 3.11% |
| `sum_total_traffic_gb` | 42,318 | 2.02% |
| `avg_drop_rate` | 65,087 | 3.11% |

### site_daily

| Column | Null Count | Null % |
|--------|-----------|--------|
| `avg_prb_dl` | 2,626 | 2.97% |
| `avg_active_users` | 1,764 | 1.99% |
| `avg_dl_user_throughput_kbps` | 2,635 | 2.98% |
| `avg_cqi` | 2,635 | 2.98% |
| `sum_total_traffic_gb` | 1,764 | 1.99% |
| `avg_drop_rate` | 2,635 | 2.98% |

### technology_hourly

| Column | Null Count | Null % |
|--------|-----------|--------|
| `avg_prb_dl` | 0 | 0.0% |
| `avg_active_users` | 0 | 0.0% |
| `avg_dl_user_throughput_kbps` | 0 | 0.0% |
| `avg_cqi` | 0 | 0.0% |
| `sum_total_traffic_gb` | 0 | 0.0% |
| `avg_drop_rate` | 0 | 0.0% |

### technology_daily

| Column | Null Count | Null % |
|--------|-----------|--------|
| `avg_prb_dl` | 0 | 0.0% |
| `avg_active_users` | 0 | 0.0% |
| `avg_dl_user_throughput_kbps` | 0 | 0.0% |
| `avg_cqi` | 0 | 0.0% |
| `sum_total_traffic_gb` | 0 | 0.0% |
| `avg_drop_rate` | 0 | 0.0% |

## Recommended Fixes

- No specific fixes recommended — all checks passed.