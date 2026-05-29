# KPI Aggregate Inspection Report

*Generated: 2026-05-09 17:24:00*

*Source directory: `Data\aggregates`*

---


## File Overview

| File | Rows | Columns |
| --- | --- | --- |
| `cell_hourly_kpis.parquet` | 17,909,111 | 43 |
| `cell_daily_kpis.parquet` | 757,457 | 43 |
| `site_hourly_kpis.parquet` | 2,092,439 | 42 |
| `site_daily_kpis.parquet` | 88,565 | 42 |
| `technology_hourly_kpis.parquet` | 1,472 | 41 |
| `technology_daily_kpis.parquet` | 62 | 41 |
| `latest_cell_snapshot.parquet` | 33,381 | 28 |


## Date Ranges

| File | Date Column | Min | Max | Span (days) |
| --- | --- | --- | --- | --- |
| `cell_hourly_kpis` | timestamp | 2026-03-21 00:00 | 2026-04-20 16:00 | 30 |
| `cell_daily_kpis` | date | 2026-03-21 00:00 | 2026-04-20 00:00 | 30 |
| `site_hourly_kpis` | timestamp | 2026-03-21 00:00 | 2026-04-20 16:00 | 30 |
| `site_daily_kpis` | date | 2026-03-21 00:00 | 2026-04-20 00:00 | 30 |
| `technology_hourly_kpis` | timestamp | 2026-03-21 00:00 | 2026-04-20 16:00 | 30 |
| `technology_daily_kpis` | date | 2026-03-21 00:00 | 2026-04-20 00:00 | 30 |
| `latest_cell_snapshot` | timestamp | 2026-03-22 11:00 | 2026-04-20 16:00 | 29 |


## Technology Distribution


### cell_hourly_kpis

| Technology | Rows | Share |
| --- | --- | --- |
| 4G | 16,050,714 | 89.6% |
| 5G | 1,858,397 | 10.4% |


### cell_daily_kpis

| Technology | Rows | Share |
| --- | --- | --- |
| 4G | 678,500 | 89.6% |
| 5G | 78,957 | 10.4% |


### site_hourly_kpis

| Technology | Rows | Share |
| --- | --- | --- |
| 4G | 1,516,946 | 72.5% |
| 5G | 575,493 | 27.5% |


### site_daily_kpis

| Technology | Rows | Share |
| --- | --- | --- |
| 4G | 64,116 | 72.4% |
| 5G | 24,449 | 27.6% |


### technology_hourly_kpis

| Technology | Rows | Share |
| --- | --- | --- |
| 4G | 737 | 50.1% |
| 5G | 735 | 49.9% |


### technology_daily_kpis

| Technology | Rows | Share |
| --- | --- | --- |
| 5G | 31 | 50.0% |
| 4G | 31 | 50.0% |


### latest_cell_snapshot

| Technology | Rows | Share |
| --- | --- | --- |
| 4G | 29,823 | 89.3% |
| 5G | 3,558 | 10.7% |


## Cell Health Status Distribution

| Status | Rows | Share |
| --- | --- | --- |
| Good | 479,472 | 63.3% |
| Watch | 189,630 | 25.0% |
| Alert | 88,355 | 11.7% |


### Health Status by Technology

| Technology | Status | Count |
| --- | --- | --- |
| 4G | Alert | 86,008 |
| 4G | Good | 411,902 |
| 4G | Watch | 180,590 |
| 5G | Alert | 2,347 |
| 5G | Good | 67,570 |
| 5G | Watch | 9,040 |


## Top 20 Worst Cells by composite_health_score (Daily Average)

| technology | site_name | cell_name | Avg Health Score | Status |
| --- | --- | --- | --- | --- |
| 4G | site1854_0156_TC | site1854_0156__C02_110_g3 | 0.00 | Alert |
| 4G | site1854_0156_TC | site1854_0156__C02_110_k1 | 0.00 | Alert |
| 4G | site1854_0156_TC | site1854_0156__C02_110_k2 | 0.00 | Alert |
| 4G | site1854_0156_TC | site1854_0156__C02_110_g1 | 0.00 | Alert |
| 4G | site1854_0156_TC | site1854_0156__C02_110_k3 | 0.00 | Alert |
| 4G | site1854_0156_TC | site1854_0156__C02_110_g2 | 0.00 | Alert |
| 4G | site135_0013_TC | site135_0013__C01_112_k1 | 22.22 | Alert |
| 4G | site135_0013_TC | site135_0013__C01_112_p3 | 22.22 | Alert |
| 4G | site135_0013_TC | site135_0013__C01_112_p2 | 22.22 | Alert |
| 4G | site36_0131_TC | site36_0131__C01_309_p2 | 30.00 | Alert |
| 4G | site36_0131_TC | site36_0131__C01_309_p1 | 30.00 | Alert |
| 4G | site36_0131_TC | site36_0131__C01_309_p3 | 30.00 | Alert |
| 4G | site2355_0019_LM | site2355_0019__C01_409_l2 | 30.77 | Alert |
| 4G | site669_0106_LM | site669_0106__C02_115_f2 | 30.77 | Alert |
| 4G | site1990_0027_LM | site1990_0027__C06_414_j1 | 30.77 | Alert |
| 4G | site310_0002_LM | site310_0002__C03_409_h4 | 30.77 | Alert |
| 4G | site1989_0021_LM | site1989_0021__C06_110_l2 | 30.77 | Alert |
| 4G | site2356_0135_LM | site2356_0135__C01_116_h1 | 30.77 | Alert |
| 4G | site2096_0051_TF | site2096_0051__C01_313_l1 | 30.77 | Alert |
| 4G | site1842_0095_TF | site1842_0095__C01_309_h4 | 30.77 | Alert |


## Top 20 Most Congested Cells by congestion_score (Daily Average)

| technology | site_name | cell_name | Avg Congestion | Congestion Label | avg_prb_dl | avg_active_users |
| --- | --- | --- | --- | --- | --- | --- |
| 5G | site960_0204_TF | site960_0204__C01_DB3_c3 | 83.15 | High | 82.53 | 169.22 |
| 4G | site824_0119_LM | site824_0119__C01_112_h1 | 83.12 | High | 92.08 | 124.40 |
| 4G | site1299_0004_LM | site1299_0004__C01_309_h1 | 77.56 | High | 88.08 | 105.99 |
| 4G | site326_0009_TF | site326_0009__C02_309_h2 | 77.25 | High | 82.26 | 131.13 |
| 4G | site1071_0020_LM | site1071_0020__C02_309_h2 | 76.74 | High | 89.85 | 92.35 |
| 4G | site1148_0033_LM | site1148_0033__C01_110_h3 | 76.11 | High | 79.80 | 134.99 |
| 4G | site2228_0039_LM | site2228_0039__C05_116_f1 | 73.82 | High | 89.73 | 73.41 |
| 4G | site1071_0020_LM | site1071_0020__C02_309_l2 | 73.77 | High | 88.31 | 79.64 |
| 4G | site102_0093_LM | site102_0093__C01_309_h2 | 73.74 | High | 84.68 | 96.41 |
| 4G | site1903_0099_TF | site1903_0099__C02_110_h1 | 73.60 | High | 83.22 | 102.30 |
| 4G | site688_0082_LM | site688_0082__C01_421_h1 | 73.19 | High | 84.98 | 91.39 |
| 4G | site2053_0111_LM | site2053_0111__C01_110_h2 | 72.53 | High | 85.07 | 86.54 |
| 4G | site1975_0128_LM | site1975_0128__C01_112_h2 | 72.29 | High | 88.38 | 69.46 |
| 4G | site1604_0112_TF | site1604_0112__C01_110_h3 | 72.28 | High | 77.01 | 122.52 |
| 4G | site579_0185_TF | site579_0185__C01_221_l3 | 72.06 | High | 82.77 | 94.10 |
| 4G | site956_0177 | site956_0177__C02_421_h1 | 72.05 | High | 86.60 | 76.18 |
| 4G | site1042_0059_TF | site1042_0059__C02_309_h4 | 71.88 | High | 83.52 | 89.43 |
| 4G | site1299_0004_LM | site1299_0004__C01_309_l1 | 71.37 | High | 84.91 | 79.59 |
| 4G | site1294_0063_LM | site1294_0063__C05_310_h3 | 71.18 | High | 82.91 | 87.63 |
| 4G | site566_0090_LM | site566_0090__C01_420_f3 | 70.98 | High | 89.56 | 55.27 |


## Top 20 Low Throughput Cells by avg_dl_user_throughput_kbps (Daily Average)

| technology | site_name | cell_name | Avg DL Throughput (kbps) | Threshold |
| --- | --- | --- | --- | --- |
| 4G | site1952_0038_TF | site1952_0038__C03_213_g2 | 1,549 | 4G < 4,000 |
| 4G | site1299_0004_LM | site1299_0004__C01_309_f2 | 1,698 | 4G < 4,000 |
| 4G | site956_0177 | site956_0177__C02_421_f2 | 1,890 | 4G < 4,000 |
| 4G | site566_0090_LM | site566_0090__C01_420_f3 | 1,959 | 4G < 4,000 |
| 4G | site2228_0039_LM | site2228_0039__C05_116_f1 | 1,983 | 4G < 4,000 |
| 4G | site562_0089_LM | site562_0089__C03_409_f3 | 2,129 | 4G < 4,000 |
| 4G | site108_0053_LM | site108_0053__C06_110_f2 | 2,178 | 4G < 4,000 |
| 4G | site253_0043_LM | site253_0043__C01_116_f2 | 2,198 | 4G < 4,000 |
| 4G | site333_0291_TF | site333_0291__C03_415_f1 | 2,223 | 4G < 4,000 |
| 4G | site2448_0088_TF | site2448_0088__C01_309_h1 | 2,256 | 4G < 4,000 |
| 4G | site700_0065_LM | site700_0065__C03_217_f2 | 2,285 | 4G < 4,000 |
| 4G | site1616_0211_LM | site1616_0211__C01_119_f3 | 2,325 | 4G < 4,000 |
| 4G | site1912_0118_LM | site1912_0118__C05_112_f4 | 2,341 | 4G < 4,000 |
| 4G | site700_0065_LM | site700_0065__C03_217_f4 | 2,354 | 4G < 4,000 |
| 4G | site2023_0174_LM | site2023_0174__C02_416_f2 | 2,354 | 4G < 4,000 |
| 4G | site1299_0004_LM | site1299_0004__C01_309_f1 | 2,429 | 4G < 4,000 |
| 4G | site553_0107_LM | site553_0107__C02_214_f3 | 2,463 | 4G < 4,000 |
| 4G | site700_0065_LM | site700_0065__C03_217_f3 | 2,469 | 4G < 4,000 |
| 4G | site1975_0128_LM | site1975_0128__C01_112_f2 | 2,504 | 4G < 4,000 |
| 4G | site880_0097_LM | site880_0097__C01_324_j3 | 2,505 | 4G < 4,000 |


## Alert Flag Summary

| Flag | Trigger Condition | Triggered Rows | Share |
| --- | --- | --- | --- |
| `high_congestion_flag` | congestion_score >= 70 | 930 | 0.1% |
| `severe_congestion_flag` | avg_prb_dl >= 90% | 239 | 0.0% |
| `low_throughput_flag` | 4G < 4,000 kbps or 5G < 15,000 kbps | 15,290 | 2.0% |
| `high_drop_rate_flag` | avg_drop_rate > 5% | 22,221 | 2.9% |
| `poor_quality_flag` | avg_cqi < 7 | 8,658 | 1.1% |
| `low_data_quality_flag` | avg_data_quality_score < 50% | 88,412 | 11.7% |


### Alert Flags by Technology

| Technology | Flag | Count | Share |
| --- | --- | --- | --- |
| 4G | `high_congestion_flag` | 894 | 0.1% |
| 4G | `severe_congestion_flag` | 239 | 0.0% |
| 4G | `low_throughput_flag` | 7,259 | 1.1% |
| 4G | `high_drop_rate_flag` | 2,236 | 0.3% |
| 4G | `poor_quality_flag` | 8,645 | 1.3% |
| 4G | `low_data_quality_flag` | 86,004 | 12.7% |
| 5G | `high_congestion_flag` | 36 | 0.0% |
| 5G | `severe_congestion_flag` | 0 | 0.0% |
| 5G | `low_throughput_flag` | 8,031 | 10.2% |
| 5G | `high_drop_rate_flag` | 19,985 | 25.3% |
| 5G | `poor_quality_flag` | 13 | 0.0% |
| 5G | `low_data_quality_flag` | 2,408 | 3.0% |


## 4G vs 5G Daily Average KPIs

| KPI | 4G | 5G |
| --- | --- | --- |
| Avg PRB DL (%) | 33.85 | 16.12 |
| Avg Active Users | 15.12 | 16.26 |
| Avg DL Throughput (kbps) | 17,585.79 | 47,064.46 |
| Avg UL Throughput (kbps) | 2,692.19 | 6,413.63 |
| Avg CQI | 9.72 | 11.45 |
| Avg Drop Rate (%) | 0.14 | 4.34 |
| Avg Delay (ms) | 47.85 | 15,799.09 |
| Avg Congestion Score | 25.97 | 13.72 |
| Avg UX Score | 44.14 | 46.00 |
| Avg Efficiency Score | 98.57 | 100 |
| Avg Reliability Score | 99.51 | 95.66 |
| Avg Composite Health | 76.97 | 81.21 |
| Total Traffic (GB) | 1,702,470.09 | 524,176.37 |


### Daily Trend — Composite Health Score

| Date | 4G | 5G |
| --- | --- | --- |
| 2026-03-21 | 77.54 | 81.60 |
| 2026-03-22 | 76.21 | 81.03 |
| 2026-03-23 | 77.26 | 81.21 |
| 2026-03-24 | 77.23 | 81.13 |
| 2026-03-25 | 77.52 | 81.21 |
| 2026-03-26 | 76.89 | 80.99 |
| 2026-03-27 | 76.15 | 80.77 |
| 2026-03-28 | 77.25 | 81.01 |
| 2026-03-29 | 72.41 | 81.01 |
| 2026-03-30 | 78.50 | 81.62 |
| 2026-03-31 | 77.88 | 81.34 |
| 2026-04-01 | 75.05 | 80.88 |
| 2026-04-02 | 77.26 | 81.35 |
| 2026-04-03 | 77.37 | 81.37 |
| 2026-04-04 | 76.70 | 81.15 |
| 2026-04-05 | 76.65 | 81.12 |
| 2026-04-06 | 78.01 | 81.40 |
| 2026-04-07 | 77.74 | 81.32 |
| 2026-04-08 | 74.78 | 81.28 |
| 2026-04-09 | 75.46 | 80.80 |
| 2026-04-10 | 77.25 | 81.10 |
| 2026-04-11 | 76.79 | 81.03 |
| 2026-04-12 | 75.47 | 80.91 |
| 2026-04-13 | 77.93 | 81.44 |
| 2026-04-14 | 77.22 | 81.14 |
| 2026-04-15 | 77.39 | 81.13 |
| 2026-04-16 | 77.60 | 81.27 |
| 2026-04-17 | 77.82 | 81.27 |
| 2026-04-18 | 77.45 | 81.04 |
| 2026-04-19 | 77.28 | 80.94 |
| 2026-04-20 | 80.12 | 82.61 |


## Column Inventory


### cell_hourly_kpis

```
technology, timestamp, site_name, cell_name, sum_dl_traffic_gb, sum_ul_traffic_gb, sum_total_traffic_gb, avg_prb_dl, p95_prb_dl, max_prb_dl, avg_prb_ul, p95_prb_ul, avg_active_users, p95_active_users, max_active_users, avg_dl_user_throughput_kbps, p05_dl_user_throughput_kbps, p50_dl_user_throughput_kbps, avg_ul_user_throughput_kbps, avg_cqi, p05_cqi, avg_interference, avg_rrc_success_rate, avg_erab_setup_success_rate, avg_handover_success_rate, avg_drop_rate, avg_delay_ms, p95_delay_ms, avg_data_quality_score, row_count, congestion_score, congestion_label, user_experience_score, efficiency_score, reliability_score, composite_health_score, health_status, low_data_quality_flag, high_congestion_flag, severe_congestion_flag, low_throughput_flag, high_drop_rate_flag, poor_quality_flag
```


### cell_daily_kpis

```
technology, date, site_name, cell_name, sum_dl_traffic_gb, sum_ul_traffic_gb, sum_total_traffic_gb, avg_prb_dl, p95_prb_dl, max_prb_dl, avg_prb_ul, p95_prb_ul, avg_active_users, p95_active_users, max_active_users, avg_dl_user_throughput_kbps, p05_dl_user_throughput_kbps, p50_dl_user_throughput_kbps, avg_ul_user_throughput_kbps, avg_cqi, p05_cqi, avg_interference, avg_rrc_success_rate, avg_erab_setup_success_rate, avg_handover_success_rate, avg_drop_rate, avg_delay_ms, p95_delay_ms, avg_data_quality_score, row_count, congestion_score, congestion_label, user_experience_score, efficiency_score, reliability_score, composite_health_score, health_status, low_data_quality_flag, high_congestion_flag, severe_congestion_flag, low_throughput_flag, high_drop_rate_flag, poor_quality_flag
```


### site_hourly_kpis

```
technology, timestamp, site_name, sum_dl_traffic_gb, sum_ul_traffic_gb, sum_total_traffic_gb, avg_prb_dl, p95_prb_dl, max_prb_dl, avg_prb_ul, p95_prb_ul, avg_active_users, p95_active_users, max_active_users, avg_dl_user_throughput_kbps, p05_dl_user_throughput_kbps, p50_dl_user_throughput_kbps, avg_ul_user_throughput_kbps, avg_cqi, p05_cqi, avg_interference, avg_rrc_success_rate, avg_erab_setup_success_rate, avg_handover_success_rate, avg_drop_rate, avg_delay_ms, p95_delay_ms, avg_data_quality_score, row_count, congestion_score, congestion_label, user_experience_score, efficiency_score, reliability_score, composite_health_score, health_status, low_data_quality_flag, high_congestion_flag, severe_congestion_flag, low_throughput_flag, high_drop_rate_flag, poor_quality_flag
```


### site_daily_kpis

```
technology, date, site_name, sum_dl_traffic_gb, sum_ul_traffic_gb, sum_total_traffic_gb, avg_prb_dl, p95_prb_dl, max_prb_dl, avg_prb_ul, p95_prb_ul, avg_active_users, p95_active_users, max_active_users, avg_dl_user_throughput_kbps, p05_dl_user_throughput_kbps, p50_dl_user_throughput_kbps, avg_ul_user_throughput_kbps, avg_cqi, p05_cqi, avg_interference, avg_rrc_success_rate, avg_erab_setup_success_rate, avg_handover_success_rate, avg_drop_rate, avg_delay_ms, p95_delay_ms, avg_data_quality_score, row_count, congestion_score, congestion_label, user_experience_score, efficiency_score, reliability_score, composite_health_score, health_status, low_data_quality_flag, high_congestion_flag, severe_congestion_flag, low_throughput_flag, high_drop_rate_flag, poor_quality_flag
```


### technology_hourly_kpis

```
technology, timestamp, sum_dl_traffic_gb, sum_ul_traffic_gb, sum_total_traffic_gb, avg_prb_dl, p95_prb_dl, max_prb_dl, avg_prb_ul, p95_prb_ul, avg_active_users, p95_active_users, max_active_users, avg_dl_user_throughput_kbps, p05_dl_user_throughput_kbps, p50_dl_user_throughput_kbps, avg_ul_user_throughput_kbps, avg_cqi, p05_cqi, avg_interference, avg_rrc_success_rate, avg_erab_setup_success_rate, avg_handover_success_rate, avg_drop_rate, avg_delay_ms, p95_delay_ms, avg_data_quality_score, row_count, congestion_score, congestion_label, user_experience_score, efficiency_score, reliability_score, composite_health_score, health_status, low_data_quality_flag, high_congestion_flag, severe_congestion_flag, low_throughput_flag, high_drop_rate_flag, poor_quality_flag
```


### technology_daily_kpis

```
technology, date, sum_dl_traffic_gb, sum_ul_traffic_gb, sum_total_traffic_gb, avg_prb_dl, p95_prb_dl, max_prb_dl, avg_prb_ul, p95_prb_ul, avg_active_users, p95_active_users, max_active_users, avg_dl_user_throughput_kbps, p05_dl_user_throughput_kbps, p50_dl_user_throughput_kbps, avg_ul_user_throughput_kbps, avg_cqi, p05_cqi, avg_interference, avg_rrc_success_rate, avg_erab_setup_success_rate, avg_handover_success_rate, avg_drop_rate, avg_delay_ms, p95_delay_ms, avg_data_quality_score, row_count, congestion_score, congestion_label, user_experience_score, efficiency_score, reliability_score, composite_health_score, health_status, low_data_quality_flag, high_congestion_flag, severe_congestion_flag, low_throughput_flag, high_drop_rate_flag, poor_quality_flag
```


### latest_cell_snapshot

```
timestamp, technology, site_name, cell_name, local_cell_id, fdd_tdd, integrity, cqi, prb_dl, prb_ul, active_users, dl_traffic_gb, ul_traffic_gb, total_traffic_gb, dl_throughput_kbps, dl_user_throughput_kbps, ul_throughput_kbps, ul_user_throughput_kbps, drop_rate, rrc_success_rate, erab_setup_success_rate, handover_success_rate, interference, delay_ms, missing_critical_kpi_count, data_quality_score, hour_bucket, day_bucket
```
