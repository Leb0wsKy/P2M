# Normalization Report

*Generated: 2026-05-09 15:43:46*

---

## 4G/LTE

- **Input file:** `Dataset_new/Dataset/Output_ALL_4G_KPI.csv`
- **Output file:** `Data\processed\4g_normalized.parquet`
- **Rows read:** 16,063,682
- **Valid rows written:** 16,063,681
- **Invalid / footer rows removed:** 1
- **Date range:** 2026-03-21 00:00:00 → 2026-04-20 16:00:00
- **Unique sites:** 2,823
- **Unique cells:** 29,823

### Missing Values per Normalized Column

| Column | Missing | Total | Missing % |
|--------|---------|-------|-----------|
| `timestamp` | 0 | 16,063,681 | 0.0% |
| `site_name` | 0 | 16,063,681 | 0.0% |
| `cell_name` | 0 | 16,063,681 | 0.0% |
| `local_cell_id` | 0 | 16,063,681 | 0.0% |
| `fdd_tdd` | 0 | 16,063,681 | 0.0% |
| `integrity` | 0 | 16,063,681 | 0.0% |
| `cqi` | 2,137,154 | 16,063,681 | 13.3% |
| `prb_dl` | 2,046,767 | 16,063,681 | 12.74% |
| `prb_ul` | 2,046,767 | 16,063,681 | 12.74% |
| `active_users` | 451,797 | 16,063,681 | 2.81% |
| `dl_traffic_gb` | 451,797 | 16,063,681 | 2.81% |
| `ul_traffic_gb` | 451,797 | 16,063,681 | 2.81% |
| `total_traffic_gb` | 451,797 | 16,063,681 | 2.81% |
| `dl_throughput_kbps` | 2,150,696 | 16,063,681 | 13.39% |
| `dl_user_throughput_kbps` | 2,173,845 | 16,063,681 | 13.53% |
| `ul_throughput_kbps` | 2,152,844 | 16,063,681 | 13.4% |
| `ul_user_throughput_kbps` | 2,156,290 | 16,063,681 | 13.42% |
| `drop_rate` | 2,181,001 | 16,063,681 | 13.58% |
| `rrc_success_rate` | 2,176,652 | 16,063,681 | 13.55% |
| `erab_setup_success_rate` | 2,169,151 | 16,063,681 | 13.5% |
| `handover_success_rate` | 2,318,881 | 16,063,681 | 14.44% |
| `interference` | 2,046,771 | 16,063,681 | 12.74% |
| `delay_ms` | 2,016,255 | 16,063,681 | 12.55% |

### Values Converted to Null by Cleaning Rules

| Column | Count Nullified |
|--------|----------------|
| `drop_rate` | 8,344 |

**Columns with >30% missing:** None
**Columns with >70% missing:** None

### Warnings

- None

---

## 5G/NR

- **Input file:** `Dataset_new/Dataset/Output_ALL_5G_KPI.csv`
- **Output file:** `Data\processed\5g_normalized.parquet`
- **Rows read:** 1,858,398
- **Valid rows written:** 1,858,397
- **Invalid / footer rows removed:** 1
- **Date range:** 2026-03-21 00:00:00 → 2026-04-20 14:00:00
- **Unique sites:** 1,121
- **Unique cells:** 3,558

### Missing Values per Normalized Column

| Column | Missing | Total | Missing % |
|--------|---------|-------|-----------|
| `timestamp` | 0 | 1,858,397 | 0.0% |
| `site_name` | 0 | 1,858,397 | 0.0% |
| `cell_name` | 0 | 1,858,397 | 0.0% |
| `nr_cell_id` | 0 | 1,858,397 | 0.0% |
| `integrity` | 0 | 1,858,397 | 0.0% |
| `cqi` | 81,603 | 1,858,397 | 4.39% |
| `prb_dl` | 56,658 | 1,858,397 | 3.05% |
| `prb_ul` | 56,658 | 1,858,397 | 3.05% |
| `active_users` | 0 | 1,858,397 | 0.0% |
| `dl_traffic_gb` | 102 | 1,858,397 | 0.01% |
| `ul_traffic_gb` | 102 | 1,858,397 | 0.01% |
| `total_traffic_gb` | 102 | 1,858,397 | 0.01% |
| `dl_user_throughput_kbps` | 108,695 | 1,858,397 | 5.85% |
| `ul_user_throughput_kbps` | 103,897 | 1,858,397 | 5.59% |
| `drop_rate` | 86,804 | 1,858,397 | 4.67% |
| `setup_success_rate` | 84,167 | 1,858,397 | 4.53% |
| `inter_sgnb_pscell_change_sr` | 340,684 | 1,858,397 | 18.33% |
| `intra_sgnb_pscell_change_sr` | 271,142 | 1,858,397 | 14.59% |
| `interference` | 56,671 | 1,858,397 | 3.05% |
| `delay_ms` | 81,779 | 1,858,397 | 4.4% |
| `uplink_bler` | 76,124 | 1,858,397 | 4.1% |

### Values Converted to Null by Cleaning Rules

- No values were nullified by cleaning rules.

**Columns with >30% missing:** None
**Columns with >70% missing:** None

### Warnings

- None

---

## Combined Dataset

- **Total rows:** 17,922,078
- **Technologies:** 4G, 5G

- **Shared normalized columns:** ['active_users', 'cell_name', 'cqi', 'delay_ms', 'dl_traffic_gb', 'dl_user_throughput_kbps', 'drop_rate', 'integrity', 'interference', 'prb_dl', 'prb_ul', 'site_name', 'timestamp', 'total_traffic_gb', 'ul_traffic_gb', 'ul_user_throughput_kbps']
- **4G-only columns:** ['dl_throughput_kbps', 'erab_setup_success_rate', 'fdd_tdd', 'handover_success_rate', 'local_cell_id', 'rrc_success_rate', 'ul_throughput_kbps']
- **5G-only columns:** ['inter_sgnb_pscell_change_sr', 'intra_sgnb_pscell_change_sr', 'nr_cell_id', 'setup_success_rate', 'uplink_bler']