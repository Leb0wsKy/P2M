"""
clean_dataset.py
================
Cleans the raw LTE radio dataset and writes a validated output CSV.

Input  : Dataset/data_set_radio_1.csv
Output : Dataset/data_set_radio_1_clean.csv

Run from the project root:
    python Backend/scripts/clean_dataset.py
"""

import os
import pandas as pd

# ── Paths (relative to project root) ─────────────────────────────────────────
ROOT       = os.path.join(os.path.dirname(__file__), "..", "..")
INPUT_CSV  = os.path.join(ROOT, "Dataset", "data_set_radio_1.csv")
OUTPUT_CSV = os.path.join(ROOT, "Dataset", "data_set_radio_1_clean.csv")

# ── Column name groups ────────────────────────────────────────────────────────
THRPUT_COL = "ft_ave_4g_lte_dl_user_thrput_without_last_tti_all___kbps__kbit_"

KPI_COLS = [
    "l_traffic_activeuser_dl_avg",
    THRPUT_COL,
    "ft_physical_resource_blocks_load_dl",
    "ft_4g_lte_average_reported_cqi",
    "ot_average_ta",
]

META_COLS = [
    "enodeb_name",
    "latitude_sector",
    "longitude_sector",
    "azimuth",
    "frequency_band",
    "localcell_id",
    "cell_fdd_tdd_indication",
    "referencesignalpwr",
]

RENAME_MAP = {
    "latitude_sector":                                  "latitude",
    "longitude_sector":                                 "longitude",
    "l_traffic_activeuser_dl_avg":                      "active_users",
    THRPUT_COL:                                         "throughput_kbps",
    "ft_physical_resource_blocks_load_dl":              "prb_utilization",
    "ft_4g_lte_average_reported_cqi":                   "cqi",
    "ot_average_ta":                                    "timing_advance",
    "referencesignalpwr":                               "ref_signal_power_dbm",
    "cell_fdd_tdd_indication":                          "cell_mode",
}

FINAL_COLUMN_ORDER = [
    "date", "date_only", "hour", "day_of_week", "is_weekend",
    "enodeb_name", "cell_name", "latitude", "longitude",
    "azimuth", "frequency_band", "localcell_id", "cell_mode", "ref_signal_power_dbm",
    "active_users", "prb_utilization", "throughput_kbps", "cqi", "timing_advance",
]


# ═════════════════════════════════════════════════════════════════════════════
# Load
# ═════════════════════════════════════════════════════════════════════════════
print("=" * 60)
print("  LTE Dataset Cleaning Pipeline")
print("=" * 60)

df = pd.read_csv(INPUT_CSV)
original_count = len(df)
print(f"\nLoaded: {original_count:,} rows  |  {len(df.columns)} columns")


# ═════════════════════════════════════════════════════════════════════════════
# Step 1 — Remove idle / off-air rows
# Drop rows where active_users == 0 AND PRB is NULL
# (rows where active_users == 0 but PRB has a value are kept)
# ═════════════════════════════════════════════════════════════════════════════
print("\n── Step 1: Remove idle/off-air rows ────────────────────────")

idle_mask = (
    (df["l_traffic_activeuser_dl_avg"] == 0) &
    (df["ft_physical_resource_blocks_load_dl"].isna())
)
step1_removed = idle_mask.sum()
df = df[~idle_mask].copy()

print(f"  Removed : {step1_removed:,} idle rows (active_users=0 AND PRB=NULL)")
print(f"  Remaining: {len(df):,} rows")


# ═════════════════════════════════════════════════════════════════════════════
# Step 2 — Aggregate sub-hour duplicates
# Group by (date, cell_name): KPI cols → mean, metadata cols → first
# ═════════════════════════════════════════════════════════════════════════════
print("\n── Step 2: Aggregate sub-hour duplicates ───────────────────")

before_agg = len(df)

agg_spec = {}
for col in KPI_COLS:
    if col in df.columns:
        agg_spec[col] = "mean"
for col in META_COLS:
    if col in df.columns:
        agg_spec[col] = "first"

df = (
    df.groupby(["date", "cell_name"], sort=False)
    .agg(agg_spec)
    .reset_index()
)

step2_removed = before_agg - len(df)
print(f"  Collapsed {step2_removed:,} duplicate sub-hour rows ({before_agg:,} → {len(df):,})")


# ═════════════════════════════════════════════════════════════════════════════
# Step 3 — Convert RSRP scale: stored integer → real dBm
# Formula: ref_signal_power_dbm = referencesignalpwr - 256
# ═════════════════════════════════════════════════════════════════════════════
print("\n── Step 3: Convert RSRP scale ──────────────────────────────")

df["referencesignalpwr"] = df["referencesignalpwr"] - 256

rsrp_min = df["referencesignalpwr"].min()
rsrp_max = df["referencesignalpwr"].max()
print(f"  referencesignalpwr range after conversion: [{rsrp_min:.1f}, {rsrp_max:.1f}] dBm")


# ═════════════════════════════════════════════════════════════════════════════
# Step 4 — Clip throughput outliers per cell (at 95th percentile)
# ═════════════════════════════════════════════════════════════════════════════
print("\n── Step 4: Clip throughput outliers per cell (p95) ─────────")

before_max = df[THRPUT_COL].max()

def clip_to_p95(group):
    p95 = group[THRPUT_COL].quantile(0.95)
    group = group.copy()
    group[THRPUT_COL] = group[THRPUT_COL].clip(upper=p95)
    return group

df = df.groupby("cell_name", group_keys=False).apply(clip_to_p95)

after_max = df[THRPUT_COL].max()
print(f"  Throughput max before clip: {before_max:,.1f} kbps")
print(f"  Throughput max after clip : {after_max:,.1f} kbps")


# ═════════════════════════════════════════════════════════════════════════════
# Step 5 — Add time helper columns
# Parse date string, then derive hour, day_of_week, is_weekend, date_only
# ═════════════════════════════════════════════════════════════════════════════
print("\n── Step 5: Add time helper columns ─────────────────────────")

df["_dt"]        = pd.to_datetime(df["date"], format="%d-%m-%Y %H:%M")
df["hour"]       = df["_dt"].dt.hour
df["day_of_week"] = df["_dt"].dt.dayofweek          # 0=Monday … 6=Sunday
df["is_weekend"] = df["day_of_week"].isin([5, 6]).astype(int)
df["date_only"]  = df["_dt"].dt.date
df.drop(columns=["_dt"], inplace=True)

print(f"  Added: hour, day_of_week, is_weekend, date_only")
print(f"  Date range: {df['date_only'].min()}  →  {df['date_only'].max()}")
print(f"  Hours present: {sorted(df['hour'].unique())}")


# ═════════════════════════════════════════════════════════════════════════════
# Step 6 — Rename columns to short, readable names
# ═════════════════════════════════════════════════════════════════════════════
print("\n── Step 6: Rename columns ──────────────────────────────────")

df.rename(columns=RENAME_MAP, inplace=True)

print("  Renamed columns:")
for old, new in RENAME_MAP.items():
    print(f"    {old}  →  {new}")


# ═════════════════════════════════════════════════════════════════════════════
# Step 7 — Reorder columns to final layout
# ═════════════════════════════════════════════════════════════════════════════
print("\n── Step 7: Reorder columns ─────────────────────────────────")

df = df[FINAL_COLUMN_ORDER]
print(f"  Final columns: {list(df.columns)}")


# ═════════════════════════════════════════════════════════════════════════════
# Step 8 — Save output
# ═════════════════════════════════════════════════════════════════════════════
print("\n── Step 8: Save cleaned dataset ────────────────────────────")

df.to_csv(OUTPUT_CSV, index=False)
print(f"  Saved → {os.path.abspath(OUTPUT_CSV)}")


# ═════════════════════════════════════════════════════════════════════════════
# Step 9 — Validation summary
# ═════════════════════════════════════════════════════════════════════════════
print("\n" + "=" * 60)
print("  Validation Summary")
print("=" * 60)

print(f"\nRow counts:")
print(f"  Original rows     : {original_count:,}")
print(f"  After step 1 (drop idle)  : {original_count - step1_removed:,}  (-{step1_removed:,})")
print(f"  After step 2 (dedup/agg)  : {original_count - step1_removed - step2_removed:,}  (-{step2_removed:,})")
print(f"  Final rows        : {len(df):,}")
print(f"  Total removed     : {original_count - len(df):,}")

print(f"\nNull counts per column:")
null_counts = df.isnull().sum()
for col in df.columns:
    n = null_counts[col]
    pct = 100 * n / len(df)
    flag = "  ← has nulls" if n > 0 else ""
    print(f"  {col:<28} {n:>6,}  ({pct:.1f}%){flag}")

kpi_final = ["active_users", "prb_utilization", "throughput_kbps", "cqi", "timing_advance"]
print(f"\nKPI column statistics:")
print(f"  {'Column':<28} {'Min':>10} {'Max':>12} {'Mean':>12}")
print(f"  {'-'*28} {'-'*10} {'-'*12} {'-'*12}")
for col in kpi_final:
    s = df[col].dropna()
    print(f"  {col:<28} {s.min():>10.3f} {s.max():>12.3f} {s.mean():>12.3f}")

rsrp_range_ok = df["ref_signal_power_dbm"].between(-150, -40).all()
print(f"\nref_signal_power_dbm range check [-150, -40]: {'PASS ✓' if rsrp_range_ok else 'FAIL ✗'}")
print(f"  Min: {df['ref_signal_power_dbm'].min():.1f} dBm  |  Max: {df['ref_signal_power_dbm'].max():.1f} dBm")

print("\n" + "=" * 60)
print("  Cleaning complete.")
print("=" * 60)
