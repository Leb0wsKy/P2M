"""
DataPipeline/normalize_4g_5g.py
---------------------------------
Normalize raw 4G and 5G telecom CSV files into clean analytics-ready Parquet files.
Processes in chunks to handle multi-GB files safely.

Usage:
    python DataPipeline/normalize_4g_5g.py \
        --lte Data/raw/4g.csv \
        --nr  Data/raw/5g.csv \
        --output-dir Data/processed \
        --chunksize 250000
"""

import argparse
import json
import logging
import os
import re
import warnings
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

# ---------------------------------------------------------------------------
# Logging setup
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
MISSING_VALUES = ["NIL", "nil", "NULL", "null", "N/A", "NA", "-", "--", ""]
TIMESTAMP_FORMAT = "%m-%d-%Y %H:%M"
FOOTER_PATTERN = re.compile(r"^\s*total\s+\d+\s+records?\s*$", re.IGNORECASE)

# Percentage columns (must be 0-100)
PERCENTAGE_COLS = [
    "prb_dl", "prb_ul", "drop_rate", "rrc_success_rate",
    "erab_setup_success_rate", "handover_success_rate", "setup_success_rate",
    "inter_sgnb_pscell_change_sr", "intra_sgnb_pscell_change_sr", "uplink_bler",
]

# Critical KPI columns for data_quality_score
CRITICAL_KPIS = [
    "prb_dl", "active_users", "dl_user_throughput_kbps",
    "cqi", "total_traffic_gb", "drop_rate",
]

# ---------------------------------------------------------------------------
# Column mappings
# ---------------------------------------------------------------------------

# 4G: raw column name -> normalized column name
LTE_COL_MAP = {
    "Time":                                                        "timestamp",
    "site1_":                                                      "site_name",
    "site2___":                                                    "cell_name",
    "LocalCell Id":                                                "local_cell_id",
    "Cell FDD TDD Indication":                                     "fdd_tdd",
    "Integrity":                                                   "integrity",
    "FT_4G/LTE AVERAGE REPORTED CQI":                             "cqi",
    "FT_PHYSICAL RESOURCE BLOCKS LOAD DL(%)":                     "prb_dl",
    "FT_PHYSICAL RESOURCE BLOCKS LOAD UL":                        "prb_ul",
    "FT_AVERAGE NB OF USERS (UEs RRC CONNECTED)":                 "active_users",
    "FT_4G/LTE DL TRAFFIC VOLUME (GBYTES)":                       "dl_traffic_gb",
    "FT_4G/LTE UL TRAFFIC VOLUME (GBYTES)":                       "ul_traffic_gb",
    "FT_4G/LTE DL&UL TRAFFIC VOLUME (GBYTES)":                    "total_traffic_gb",
    "FT_AVE 4G/LTE DL THRPUT (ALL) (KBITS/SEC)":                 "dl_throughput_kbps",
    "FT_AVE 4G/LTE DL USER THRPUT (ALL) (KBPS)(kB/s)":           "dl_user_throughput_kbps",
    "FT_AVE 4G/LTE UL THRPUT (ALL) (KBITS/SEC)":                 "ul_throughput_kbps",
    "FT_Ave 4G/LTE UL User Thrput (ALL) (kbps)":                  "ul_user_throughput_kbps",
    "FT_4G/LTE DROP CALL RATE":                                    "drop_rate",
    "FT_RRC SUCCESS RATE":                                         "rrc_success_rate",
    "FT_ERAB SETUP SUCCESS RATE (ALL)(%)":                         "erab_setup_success_rate",
    "FT_INTRA-RAT HO SUCCESS RATE(%)":                            "handover_success_rate",
    "FT_UL.Interference":                                          "interference",
    "FT_4G/LTE RADIO DOWNLINK DELAY(ms)":                         "delay_ms",
}

# 5G: raw column name -> normalized column name
NR_COL_MAP = {
    "Time":                                                        "timestamp",
    "site1_":                                                      "site_name",
    "site2___":                                                    "cell_name",
    "NR Cell ID":                                                  "nr_cell_id",
    "Integrity":                                                   "integrity",
    "FT_Average Reported CQI":                                     "cqi",
    "FT_Total DL PRB Load(%)":                                     "prb_dl",
    "FT_Total UL PRB Load":                                        "prb_ul",
    "FT_AVERAGE NB OF NSA DC USERS(number)":                       "active_users",
    "FT_5G/NR DL TRAFFIC VOLUME (GBYTES)(GB)":                    "dl_traffic_gb",
    "FT_5G/NR UL TRAFFIC VOLUME (GBYTES)(GB)":                    "ul_traffic_gb",
    "FT_5G/NR DL&UL TRAFFIC VOLUME (GBYTES)":                     "total_traffic_gb",
    "FT_AVE 5G/NR DL USER THRPUT (KBPS)(kbit/s)":                "dl_user_throughput_kbps",
    "FT_AVE 5G/NR UL USER THRPUT (KBPS(kbit/s)":                 "ul_user_throughput_kbps",
    "FT_NSA DRB Drop Rate(%)":                                     "drop_rate",
    "FT_NSA DRB Establishment SR":                                 "setup_success_rate",
    "FT_Inter-SgNB PSCell Change Success Rate (NSA)(%)":           "inter_sgnb_pscell_change_sr",
    "FT_Intra-SgNB PSCell Change SR(%)":                           "intra_sgnb_pscell_change_sr",
    "FT_Interference":                                             "interference",
    "service delay":                                               "delay_ms",
    "Uplink RBLER":                                                "uplink_bler",
}

# 4G non-KPI columns (kept as-is alongside normalized output)
LTE_EXTRA_PASSTHROUGH: list[str] = []

# ---------------------------------------------------------------------------
# Helper: detect footer rows
# ---------------------------------------------------------------------------

def is_footer_row(row_series: pd.Series) -> bool:
    for val in row_series:
        if pd.notna(val) and str(val).strip():
            return bool(FOOTER_PATTERN.match(str(val).strip()))
    return False


# ---------------------------------------------------------------------------
# Cleaning: apply range constraints
# ---------------------------------------------------------------------------

def apply_cleaning_rules(df: pd.DataFrame, technology: str) -> tuple[pd.DataFrame, dict]:
    """
    Apply range-based cleaning rules. Out-of-range values become NaN (not 0).
    Returns (cleaned_df, stats_dict).
    """
    stats: dict[str, int] = {}

    # Percentage columns: must be 0 - 100
    for col in PERCENTAGE_COLS:
        if col in df.columns:
            before = df[col].notna().sum()
            df[col] = df[col].where((df[col] >= 0) & (df[col] <= 100), other=np.nan)
            after = df[col].notna().sum()
            nullified = int(before - after)
            if nullified > 0:
                stats[col] = nullified
                logger.debug(f"  [{technology}] {col}: nullified {nullified} out-of-range values")

    # CQI: must be 0 - 15
    if "cqi" in df.columns:
        before = df["cqi"].notna().sum()
        df["cqi"] = df["cqi"].where((df["cqi"] >= 0) & (df["cqi"] <= 15), other=np.nan)
        after = df["cqi"].notna().sum()
        nullified = int(before - after)
        if nullified > 0:
            stats["cqi"] = nullified

    # Non-negative columns
    for col in ["dl_traffic_gb", "ul_traffic_gb", "total_traffic_gb",
                "dl_throughput_kbps", "dl_user_throughput_kbps",
                "ul_throughput_kbps", "ul_user_throughput_kbps",
                "active_users", "delay_ms"]:
        if col in df.columns:
            before = df[col].notna().sum()
            df[col] = df[col].where(df[col] >= 0, other=np.nan)
            after = df[col].notna().sum()
            nullified = int(before - after)
            if nullified > 0:
                stats[col] = stats.get(col, 0) + nullified

    return df, stats


# ---------------------------------------------------------------------------
# Data quality score
# ---------------------------------------------------------------------------

def compute_data_quality(df: pd.DataFrame) -> pd.DataFrame:
    """
    Add data_quality_score and missing_critical_kpi_count columns.
    data_quality_score = % of critical KPIs that are present (non-null) per row.
    """
    available_critical = [c for c in CRITICAL_KPIS if c in df.columns]
    n = len(available_critical)
    if n == 0:
        df["data_quality_score"] = np.nan
        df["missing_critical_kpi_count"] = np.nan
        return df

    present_mask = df[available_critical].notna()
    df["missing_critical_kpi_count"] = (n - present_mask.sum(axis=1)).astype("Int64")
    df["data_quality_score"] = (present_mask.sum(axis=1) / n * 100).round(2)
    return df


# ---------------------------------------------------------------------------
# Process a single technology CSV
# ---------------------------------------------------------------------------

def normalize_csv(
    csv_path: str,
    technology: str,
    col_map: dict,
    output_parquet: str,
    chunksize: int,
) -> dict:
    """
    Read raw CSV in chunks, normalize columns, clean, and write Parquet.
    Returns statistics dictionary.
    """
    logger.info(f"[{technology}] Normalizing: {csv_path}")

    stats = {
        "technology": technology,
        "input_file": csv_path,
        "output_file": output_parquet,
        "rows_read": 0,
        "valid_rows_written": 0,
        "invalid_footer_rows": 0,
        "timestamp_min": None,
        "timestamp_max": None,
        "unique_sites": set(),
        "unique_cells": set(),
        "cleaning_nullified": {},
        "warnings": [],
    }

    output_path = Path(output_parquet)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    # Delete any existing file so pyarrow ParquetWriter always starts with a
    # clean file descriptor (on Windows, not truncating can corrupt the footer).
    if output_path.exists():
        output_path.unlink()
        logger.info(f"[{technology}] Removed existing Parquet file before writing.")

    # Check which raw columns exist
    # We'll discover them from the first chunk
    raw_cols_available: list[str] = []
    normalized_cols: list[str] = []
    col_map_filtered: dict = {}

    parquet_writer: pq.ParquetWriter | None = None
    schema_set = False
    chunk_num = 0

    # Running missing-value accumulators for normalized columns
    missing_norm: dict[str, int] = {}
    total_norm: dict[str, int] = {}
    ts_min: pd.Timestamp | None = None
    ts_max: pd.Timestamp | None = None

    try:
        reader = pd.read_csv(
            csv_path,
            chunksize=chunksize,
            na_values=MISSING_VALUES,
            keep_default_na=True,
            low_memory=False,
            skiprows=5,      # Skip 5 metadata lines before the real column headers
        )

        for chunk in reader:
            chunk_num += 1
            rows_in_chunk = len(chunk)

            # Remove footer rows
            footer_mask = chunk.apply(is_footer_row, axis=1)
            footer_count = int(footer_mask.sum())
            if footer_count > 0:
                logger.info(f"[{technology}] Chunk {chunk_num}: removing {footer_count} footer rows")
                stats["invalid_footer_rows"] += footer_count
                chunk = chunk[~footer_mask].reset_index(drop=True)

            stats["rows_read"] += rows_in_chunk

            if chunk.empty:
                continue

            # On first chunk: determine available columns
            if chunk_num == 1:
                raw_cols_available = list(chunk.columns)
                missing_raw = [c for c in col_map if c not in raw_cols_available and c != "Time"]
                if missing_raw:
                    stats["warnings"].append(
                        f"These raw columns are missing from CSV: {missing_raw}"
                    )
                    logger.warning(f"[{technology}] Missing raw columns: {missing_raw}")
                # Build filtered map with only available raw columns
                col_map_filtered = {
                    raw: norm for raw, norm in col_map.items()
                    if raw in raw_cols_available or raw == "Time"
                }
                normalized_cols = list(col_map_filtered.values())
                for nc in normalized_cols:
                    missing_norm[nc] = 0
                    total_norm[nc] = 0
                logger.info(
                    f"[{technology}] Mapping {len(col_map_filtered)} raw columns "
                    f"to {len(normalized_cols)} normalized columns"
                )

            # Parse timestamp
            if "Time" in chunk.columns:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    ts_series = pd.to_datetime(
                        chunk["Time"], format=TIMESTAMP_FORMAT, errors="coerce"
                    )
            else:
                ts_series = pd.Series([pd.NaT] * len(chunk))
                stats["warnings"].append("Column 'Time' not found.")

            # Keep only valid-timestamp rows
            valid_mask = ts_series.notna()
            invalid_ts_count = int((~valid_mask).sum())
            if invalid_ts_count > 0:
                stats["invalid_footer_rows"] += invalid_ts_count
                logger.debug(
                    f"[{technology}] Chunk {chunk_num}: dropped {invalid_ts_count} "
                    "rows with unparseable timestamps"
                )

            chunk = chunk[valid_mask].copy()
            ts_series = ts_series[valid_mask]

            if chunk.empty:
                continue

            # Build normalized DataFrame
            # NOTE: timestamp must be assigned first to establish the row-count index;
            # only then can a scalar like technology be broadcast to all N rows.
            norm_df = pd.DataFrame()
            norm_df["timestamp"] = ts_series.values
            norm_df["technology"] = technology

            # Update timestamp range
            chunk_ts_min = ts_series.min()
            chunk_ts_max = ts_series.max()
            if pd.notna(chunk_ts_min):
                ts_min = chunk_ts_min if ts_min is None else min(ts_min, chunk_ts_min)
            if pd.notna(chunk_ts_max):
                ts_max = chunk_ts_max if ts_max is None else max(ts_max, chunk_ts_max)

            # Map and convert columns
            for raw_col, norm_col in col_map_filtered.items():
                if norm_col == "timestamp":
                    continue  # Already handled
                if raw_col not in chunk.columns:
                    norm_df[norm_col] = np.nan
                    continue

                raw_series = chunk[raw_col]

                # String/ID columns — keep as-is
                if norm_col in ("site_name", "cell_name", "local_cell_id", "nr_cell_id",
                                "fdd_tdd", "integrity"):
                    norm_df[norm_col] = raw_series.values
                else:
                    # Numeric conversion
                    norm_df[norm_col] = pd.to_numeric(raw_series, errors="coerce").values

            norm_df = norm_df.reset_index(drop=True)

            # Apply cleaning rules
            norm_df, clean_stats = apply_cleaning_rules(norm_df, technology)
            for col, count in clean_stats.items():
                stats["cleaning_nullified"][col] = (
                    stats["cleaning_nullified"].get(col, 0) + count
                )

            # Compute data quality
            norm_df = compute_data_quality(norm_df)

            # Collect unique sites/cells
            if "site_name" in norm_df.columns:
                stats["unique_sites"].update(
                    norm_df["site_name"].dropna().astype(str).unique()
                )
            if "cell_name" in norm_df.columns:
                stats["unique_cells"].update(
                    norm_df["cell_name"].dropna().astype(str).unique()
                )

            # Accumulate missing stats
            for nc in normalized_cols:
                if nc in norm_df.columns:
                    total_norm[nc] = total_norm.get(nc, 0) + len(norm_df)
                    missing_norm[nc] = missing_norm.get(nc, 0) + int(norm_df[nc].isna().sum())

            stats["valid_rows_written"] += len(norm_df)

            # Write to Parquet using pyarrow ParquetWriter for streaming
            table = pa.Table.from_pandas(norm_df, preserve_index=False)
            if parquet_writer is None:
                parquet_writer = pq.ParquetWriter(str(output_parquet), table.schema)
                schema_set = True
            else:
                # Cast to match schema (new chunks may have compatible but different pyarrow types)
                table = table.cast(parquet_writer.schema)

            parquet_writer.write_table(table)
            logger.info(
                f"[{technology}] Chunk {chunk_num}: wrote {len(norm_df):,} rows "
                f"(cumulative: {stats['valid_rows_written']:,})"
            )

    except FileNotFoundError:
        logger.error(f"[{technology}] File not found: {csv_path}")
        stats["warnings"].append(f"File not found: {csv_path}")
    except Exception as e:
        logger.error(f"[{technology}] Error during normalization: {e}", exc_info=True)
        stats["warnings"].append(f"Error: {str(e)}")
    finally:
        if parquet_writer is not None:
            parquet_writer.close()
            logger.info(f"[{technology}] Parquet written: {output_parquet}")

    # Finalize stats
    stats["timestamp_min"] = str(ts_min) if ts_min else None
    stats["timestamp_max"] = str(ts_max) if ts_max else None
    stats["unique_sites"] = len(stats["unique_sites"])
    stats["unique_cells"] = len(stats["unique_cells"])

    # Missing value percentages per normalized column
    missing_pcts = {}
    for nc in normalized_cols:
        t = total_norm.get(nc, 0)
        m = missing_norm.get(nc, 0)
        pct = round(m / t * 100, 2) if t > 0 else 0.0
        missing_pcts[nc] = {"missing_count": m, "total": t, "missing_pct": pct}
    stats["missing_by_column"] = missing_pcts
    stats["columns_over_30pct_missing"] = [
        c for c, v in missing_pcts.items() if v["missing_pct"] > 30
    ]
    stats["columns_over_70pct_missing"] = [
        c for c, v in missing_pcts.items() if v["missing_pct"] > 70
    ]

    return stats


# ---------------------------------------------------------------------------
# Combine 4G and 5G Parquet files
# ---------------------------------------------------------------------------

def combine_parquets(
    lte_parquet: str,
    nr_parquet: str,
    combined_parquet: str,
):
    """
    Merge 4G and 5G normalized Parquet into one combined file using
    pyarrow.dataset, which handles mismatched schemas natively (missing
    columns are filled with nulls) and reads pyarrow-written files reliably.
    """
    import pyarrow.dataset as ds

    logger.info("Combining 4G and 5G normalized Parquet files...")

    combined_path = Path(combined_parquet)
    combined_path.parent.mkdir(parents=True, exist_ok=True)
    # Remove any existing combined file for a clean write
    if combined_path.exists():
        combined_path.unlink()

    source_paths = [p for p in [lte_parquet, nr_parquet] if Path(p).exists()]
    if not source_paths:
        logger.warning("No Parquet files found to combine.")
        return

    dataset = ds.dataset(source_paths, format="parquet")
    unified_schema = dataset.schema
    logger.info(
        f"  Unified schema: {len(unified_schema)} fields from {len(source_paths)} source(s)"
    )

    writer: pq.ParquetWriter | None = None
    total_rows = 0
    try:
        for batch in dataset.to_batches(batch_size=500_000):
            if writer is None:
                writer = pq.ParquetWriter(combined_parquet, unified_schema)
            writer.write_batch(batch)
            total_rows += batch.num_rows
    finally:
        if writer is not None:
            writer.close()

    if total_rows > 0:
        logger.info(f"Combined Parquet written: {combined_parquet} ({total_rows:,} rows)")
    else:
        logger.warning("No rows written to combined Parquet.")


# ---------------------------------------------------------------------------
# Markdown report
# ---------------------------------------------------------------------------

def write_normalization_report(
    stats_4g: dict,
    stats_5g: dict,
    output_path: str,
):
    lines = [
        "# Normalization Report\n",
        f"*Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}*\n",
        "---\n",
    ]

    for label, stats in [("4G/LTE", stats_4g), ("5G/NR", stats_5g)]:
        lines.append(f"## {label}\n")
        lines.append(f"- **Input file:** `{stats['input_file']}`")
        lines.append(f"- **Output file:** `{stats['output_file']}`")
        lines.append(f"- **Rows read:** {stats['rows_read']:,}")
        lines.append(f"- **Valid rows written:** {stats['valid_rows_written']:,}")
        lines.append(f"- **Invalid / footer rows removed:** {stats['invalid_footer_rows']:,}")
        lines.append(f"- **Date range:** {stats['timestamp_min']} → {stats['timestamp_max']}")
        lines.append(f"- **Unique sites:** {stats['unique_sites']:,}")
        lines.append(f"- **Unique cells:** {stats['unique_cells']:,}")
        lines.append("")

        # Missing per normalized column
        lines.append("### Missing Values per Normalized Column\n")
        lines.append("| Column | Missing | Total | Missing % |")
        lines.append("|--------|---------|-------|-----------|")
        for col, info in stats.get("missing_by_column", {}).items():
            lines.append(
                f"| `{col}` | {info['missing_count']:,} | {info['total']:,} | {info['missing_pct']}% |"
            )
        lines.append("")

        # Cleaning stats
        lines.append("### Values Converted to Null by Cleaning Rules\n")
        clean_nullified = stats.get("cleaning_nullified", {})
        if clean_nullified:
            lines.append("| Column | Count Nullified |")
            lines.append("|--------|----------------|")
            for col, cnt in sorted(clean_nullified.items(), key=lambda x: -x[1]):
                lines.append(f"| `{col}` | {cnt:,} |")
        else:
            lines.append("- No values were nullified by cleaning rules.")
        lines.append("")

        # High-missing columns
        over_30 = stats.get("columns_over_30pct_missing", [])
        over_70 = stats.get("columns_over_70pct_missing", [])
        lines.append(f"**Columns with >30% missing:** {over_30 if over_30 else 'None'}")
        lines.append(f"**Columns with >70% missing:** {over_70 if over_70 else 'None'}")
        lines.append("")

        # Warnings
        lines.append("### Warnings\n")
        warnings_list = stats.get("warnings", [])
        if warnings_list:
            for w in warnings_list:
                lines.append(f"- ⚠️ {w}")
        else:
            lines.append("- None")
        lines.append("")
        lines.append("---\n")

    # Combined dataset section
    lines.append("## Combined Dataset\n")
    total_rows = stats_4g.get("valid_rows_written", 0) + stats_5g.get("valid_rows_written", 0)
    lines.append(f"- **Total rows:** {total_rows:,}")
    lines.append("- **Technologies:** 4G, 5G")
    lines.append("")

    # Shared vs technology-only columns
    lte_cols = set(stats_4g.get("missing_by_column", {}).keys())
    nr_cols = set(stats_5g.get("missing_by_column", {}).keys())
    shared = sorted(lte_cols & nr_cols)
    lte_only = sorted(lte_cols - nr_cols)
    nr_only = sorted(nr_cols - lte_cols)
    lines.append(f"- **Shared normalized columns:** {shared}")
    lines.append(f"- **4G-only columns:** {lte_only}")
    lines.append(f"- **5G-only columns:** {nr_only}")

    with open(output_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    logger.info(f"Normalization report written: {output_path}")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def parse_args():
    parser = argparse.ArgumentParser(
        description="Normalize raw 4G and 5G telecom CSV files to Parquet."
    )
    parser.add_argument("--lte", required=True, help="Path to raw 4G/LTE CSV")
    parser.add_argument("--nr", required=True, help="Path to raw 5G/NR CSV")
    parser.add_argument("--output-dir", default="Data/processed", help="Output directory")
    parser.add_argument("--chunksize", type=int, default=250000, help="Rows per chunk")
    return parser.parse_args()


def main():
    args = parse_args()
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    lte_parquet = str(out_dir / "4g_normalized.parquet")
    nr_parquet = str(out_dir / "5g_normalized.parquet")
    combined_parquet = str(out_dir / "all_tech_normalized.parquet")

    # Normalize 4G
    stats_4g = normalize_csv(
        csv_path=args.lte,
        technology="4G",
        col_map=LTE_COL_MAP,
        output_parquet=lte_parquet,
        chunksize=args.chunksize,
    )

    # Normalize 5G
    stats_5g = normalize_csv(
        csv_path=args.nr,
        technology="5G",
        col_map=NR_COL_MAP,
        output_parquet=nr_parquet,
        chunksize=args.chunksize,
    )

    # Combine
    combine_parquets(lte_parquet, nr_parquet, combined_parquet)

    # Serialize stats (convert sets to lists for JSON)
    def make_serializable(obj):
        if isinstance(obj, set):
            return list(obj)
        return obj

    stats_path = out_dir / "normalization_stats.json"
    with open(stats_path, "w", encoding="utf-8") as f:
        json.dump(
            {"4G": stats_4g, "5G": stats_5g},
            f,
            indent=2,
            default=make_serializable,
        )
    logger.info(f"Normalization stats written: {stats_path}")

    # Markdown report
    md_path = out_dir / "normalization_report.md"
    write_normalization_report(stats_4g, stats_5g, str(md_path))

    logger.info("Normalization pipeline complete.")
    logger.info(
        f"4G rows: {stats_4g['valid_rows_written']:,} | "
        f"5G rows: {stats_5g['valid_rows_written']:,} | "
        f"Combined: {stats_4g['valid_rows_written'] + stats_5g['valid_rows_written']:,}"
    )


if __name__ == "__main__":
    main()
