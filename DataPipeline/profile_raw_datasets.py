"""
DataPipeline/profile_raw_datasets.py
-------------------------------------
Profile raw 4G and 5G telecom CSV files without loading the full dataset into memory.
Processes in chunks, detects missing values, computes KPI statistics, and writes
JSON + Markdown reports.

Usage:
    python DataPipeline/profile_raw_datasets.py \
        --lte Data/raw/4g.csv \
        --nr  Data/raw/5g.csv \
        --output-dir Data/profiling \
        --chunksize 250000
"""

import argparse
import json
import logging
import math
import os
import re
import sys
import warnings
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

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

# Important KPI columns to profile per technology
IMPORTANT_KPIS_4G = [
    "FT_4G/LTE AVERAGE REPORTED CQI",
    "FT_PHYSICAL RESOURCE BLOCKS LOAD DL(%)",
    "FT_PHYSICAL RESOURCE BLOCKS LOAD UL",
    "FT_AVERAGE NB OF USERS (UEs RRC CONNECTED)",
    "FT_4G/LTE DL TRAFFIC VOLUME (GBYTES)",
    "FT_4G/LTE UL TRAFFIC VOLUME (GBYTES)",
    "FT_4G/LTE DL&UL TRAFFIC VOLUME (GBYTES)",
    "FT_AVE 4G/LTE DL THRPUT (ALL) (KBITS/SEC)",
    "FT_AVE 4G/LTE DL USER THRPUT (ALL) (KBPS)(kB/s)",
    "FT_AVE 4G/LTE UL THRPUT (ALL) (KBITS/SEC)",
    "FT_Ave 4G/LTE UL User Thrput (ALL) (kbps)",
    "FT_4G/LTE DROP CALL RATE",
    "FT_RRC SUCCESS RATE",
    "FT_ERAB SETUP SUCCESS RATE (ALL)(%)",
    "FT_INTRA-RAT HO SUCCESS RATE(%)",
    "FT_UL.Interference",
    "FT_4G/LTE RADIO DOWNLINK DELAY(ms)",
]

IMPORTANT_KPIS_5G = [
    "FT_Average Reported CQI",
    "FT_Total DL PRB Load(%)",
    "FT_Total UL PRB Load",
    "FT_AVERAGE NB OF NSA DC USERS(number)",
    "FT_5G/NR DL TRAFFIC VOLUME (GBYTES)(GB)",
    "FT_5G/NR UL TRAFFIC VOLUME (GBYTES)(GB)",
    "FT_5G/NR DL&UL TRAFFIC VOLUME (GBYTES)",
    "FT_AVE 5G/NR DL USER THRPUT (KBPS)(kbit/s)",
    "FT_AVE 5G/NR UL USER THRPUT (KBPS(kbit/s)",
    "FT_NSA DRB Drop Rate(%)",
    "FT_NSA DRB Establishment SR",
    "FT_Inter-SgNB PSCell Change Success Rate (NSA)(%)",
    "FT_Intra-SgNB PSCell Change SR(%)",
    "FT_Interference",
    "service delay",
    "Uplink RBLER",
]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def is_footer_row(row_series: pd.Series) -> bool:
    """Return True if first non-null value looks like a footer summary row."""
    for val in row_series:
        if pd.notna(val) and str(val).strip():
            return bool(FOOTER_PATTERN.match(str(val).strip()))
    return False


def get_file_size_mb(path: str) -> float:
    try:
        return os.path.getsize(path) / (1024 ** 2)
    except OSError:
        return 0.0


def safe_percentile(values: np.ndarray, pct: float) -> float | None:
    """Compute percentile ignoring NaN. Returns None if no data."""
    clean = values[~np.isnan(values)]
    if len(clean) == 0:
        return None
    return float(np.percentile(clean, pct))


def safe_mean(values: np.ndarray) -> float | None:
    clean = values[~np.isnan(values)]
    if len(clean) == 0:
        return None
    return float(np.mean(clean))


def safe_min(values: np.ndarray) -> float | None:
    clean = values[~np.isnan(values)]
    if len(clean) == 0:
        return None
    return float(np.min(clean))


def safe_max(values: np.ndarray) -> float | None:
    clean = values[~np.isnan(values)]
    if len(clean) == 0:
        return None
    return float(np.max(clean))


# ---------------------------------------------------------------------------
# Accumulator class for incremental statistics
# ---------------------------------------------------------------------------
class RunningStats:
    """Accumulates numeric values across chunks for final statistics."""

    def __init__(self):
        self.count = 0
        self.missing = 0
        # Use reservoir-style sample for percentile estimation (max 1M values)
        self._reservoir: list[float] = []
        self._reservoir_max = 1_000_000
        self._total_seen = 0
        self._sum = 0.0
        self._min: float | None = None
        self._max: float | None = None

    def update(self, series: pd.Series):
        numeric = pd.to_numeric(series, errors="coerce")
        self.count += len(numeric)
        self.missing += int(numeric.isna().sum())
        valid = numeric.dropna().values
        if len(valid) == 0:
            return
        self._sum += float(valid.sum())
        chunk_min = float(valid.min())
        chunk_max = float(valid.max())
        self._min = chunk_min if self._min is None else min(self._min, chunk_min)
        self._max = chunk_max if self._max is None else max(self._max, chunk_max)
        # Reservoir sampling
        for v in valid:
            self._total_seen += 1
            if len(self._reservoir) < self._reservoir_max:
                self._reservoir.append(float(v))
            else:
                idx = int(np.random.randint(0, self._total_seen))
                if idx < self._reservoir_max:
                    self._reservoir[idx] = float(v)

    def summary(self) -> dict:
        arr = np.array(self._reservoir, dtype=float)
        non_missing = self.count - self.missing
        mean_val = (self._sum / non_missing) if non_missing > 0 else None
        return {
            "count": self.count,
            "missing": self.missing,
            "missing_pct": round(self.missing / self.count * 100, 2) if self.count else 0,
            "mean": round(mean_val, 4) if mean_val is not None else None,
            "min": round(self._min, 4) if self._min is not None else None,
            "max": round(self._max, 4) if self._max is not None else None,
            "p50": round(safe_percentile(arr, 50), 4) if len(arr) > 0 and safe_percentile(arr, 50) is not None else None,
            "p95": round(safe_percentile(arr, 95), 4) if len(arr) > 0 and safe_percentile(arr, 95) is not None else None,
        }


# ---------------------------------------------------------------------------
# Core profiling function
# ---------------------------------------------------------------------------
def profile_dataset(
    csv_path: str,
    technology: str,
    chunksize: int,
    important_kpis: list[str],
    site_col: str,
    cell_col: str,
    cell_id_col: str,
) -> dict:
    """
    Profile a single raw CSV file in chunks.

    Returns a dictionary with profiling results.
    """
    logger.info(f"[{technology}] Starting profiling: {csv_path}")
    file_size_mb = get_file_size_mb(csv_path)
    logger.info(f"[{technology}] File size: {file_size_mb:.1f} MB")

    profile = {
        "technology": technology,
        "input_file": csv_path,
        "file_size_mb": round(file_size_mb, 2),
        "total_rows_read": 0,
        "valid_rows": 0,
        "invalid_footer_rows": 0,
        "num_columns": 0,
        "columns": [],
        "timestamp_min": None,
        "timestamp_max": None,
        "unique_sites": 0,
        "unique_cells": 0,
        "unique_cell_ids": 0,
        "missing_value_summary": {},
        "kpi_statistics": {},
        "numeric_columns": [],
        "warnings": [],
    }

    # Accumulators
    all_timestamps: list[pd.Timestamp] = []
    unique_sites: set[str] = set()
    unique_cells: set[str] = set()
    unique_cell_ids: set[str] = set()
    missing_counts: dict[str, int] = {}
    total_col_counts: dict[str, int] = {}
    kpi_stats: dict[str, RunningStats] = {k: RunningStats() for k in important_kpis}

    chunk_num = 0
    try:
        reader = pd.read_csv(
            csv_path,
            chunksize=chunksize,
            na_values=MISSING_VALUES,
            keep_default_na=True,
            dtype=str,       # Read all as string first to catch footers safely
            low_memory=False,
            skiprows=5,      # Skip 5 metadata lines before the real column headers
        )

        for chunk in reader:
            chunk_num += 1
            logger.info(f"[{technology}] Processing chunk {chunk_num} ({len(chunk):,} rows)")

            # Record column info on first chunk
            if chunk_num == 1:
                profile["num_columns"] = len(chunk.columns)
                profile["columns"] = list(chunk.columns)
                for col in chunk.columns:
                    missing_counts[col] = 0
                    total_col_counts[col] = 0

            # Detect and remove footer rows
            footer_mask = chunk.apply(is_footer_row, axis=1)
            footer_count = int(footer_mask.sum())
            if footer_count > 0:
                logger.info(f"[{technology}] Chunk {chunk_num}: removed {footer_count} footer rows")
                profile["invalid_footer_rows"] += footer_count
                chunk = chunk[~footer_mask].reset_index(drop=True)

            profile["total_rows_read"] += len(chunk) + footer_count

            if chunk.empty:
                continue

            # Parse timestamps
            if "Time" in chunk.columns:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    ts = pd.to_datetime(chunk["Time"], format=TIMESTAMP_FORMAT, errors="coerce")
                valid_ts_mask = ts.notna()
                profile["valid_rows"] += int(valid_ts_mask.sum())
                valid_ts = ts[valid_ts_mask]
                if not valid_ts.empty:
                    all_timestamps.extend([valid_ts.min(), valid_ts.max()])
            else:
                profile["valid_rows"] += len(chunk)
                profile["warnings"].append("Column 'Time' not found in dataset.")

            # Unique sets
            if site_col in chunk.columns:
                unique_sites.update(chunk[site_col].dropna().astype(str).unique())
            else:
                if f"Missing site column: {site_col}" not in profile["warnings"]:
                    profile["warnings"].append(f"Missing site column: {site_col}")

            if cell_col in chunk.columns:
                unique_cells.update(chunk[cell_col].dropna().astype(str).unique())
            else:
                if f"Missing cell column: {cell_col}" not in profile["warnings"]:
                    profile["warnings"].append(f"Missing cell column: {cell_col}")

            if cell_id_col in chunk.columns:
                unique_cell_ids.update(chunk[cell_id_col].dropna().astype(str).unique())
            else:
                if f"Missing cell ID column: {cell_id_col}" not in profile["warnings"]:
                    profile["warnings"].append(f"Missing cell ID column: {cell_id_col}")

            # Missing value counts per column
            for col in chunk.columns:
                total_col_counts[col] = total_col_counts.get(col, 0) + len(chunk)
                missing_counts[col] = missing_counts.get(col, 0) + int(chunk[col].isna().sum())

            # KPI statistics
            for kpi_col, stats in kpi_stats.items():
                if kpi_col in chunk.columns:
                    stats.update(chunk[kpi_col])
                else:
                    if f"KPI column not found: {kpi_col}" not in profile["warnings"]:
                        profile["warnings"].append(f"KPI column not found: {kpi_col}")

    except FileNotFoundError:
        logger.error(f"[{technology}] File not found: {csv_path}")
        profile["warnings"].append(f"File not found: {csv_path}")
        return profile
    except Exception as e:
        logger.error(f"[{technology}] Error during profiling: {e}")
        profile["warnings"].append(f"Profiling error: {str(e)}")
        return profile

    # Finalize timestamps
    if all_timestamps:
        profile["timestamp_min"] = str(min(all_timestamps))
        profile["timestamp_max"] = str(max(all_timestamps))

    profile["unique_sites"] = len(unique_sites)
    profile["unique_cells"] = len(unique_cells)
    profile["unique_cell_ids"] = len(unique_cell_ids)

    # Missing value summary
    missing_summary = {}
    for col in profile["columns"]:
        total = total_col_counts.get(col, 0)
        missing = missing_counts.get(col, 0)
        pct = round(missing / total * 100, 2) if total > 0 else 0.0
        missing_summary[col] = {
            "missing_count": missing,
            "total_count": total,
            "missing_pct": pct,
        }

    profile["missing_value_summary"] = missing_summary

    # Warn on high-missingness columns
    high_missing_30 = [c for c, v in missing_summary.items() if v["missing_pct"] > 30]
    high_missing_70 = [c for c, v in missing_summary.items() if v["missing_pct"] > 70]
    if high_missing_30:
        profile["warnings"].append(
            f"{len(high_missing_30)} columns have >30% missing values: {high_missing_30[:10]}"
        )
    if high_missing_70:
        profile["warnings"].append(
            f"{len(high_missing_70)} columns have >70% missing values: {high_missing_70[:10]}"
        )

    # KPI statistics summary
    for kpi_col, stats in kpi_stats.items():
        profile["kpi_statistics"][kpi_col] = stats.summary()

    logger.info(
        f"[{technology}] Profiling complete. "
        f"Total rows: {profile['total_rows_read']:,} | "
        f"Valid: {profile['valid_rows']:,} | "
        f"Footer/invalid: {profile['invalid_footer_rows']:,}"
    )
    return profile


# ---------------------------------------------------------------------------
# Markdown report generator
# ---------------------------------------------------------------------------
def format_profile_section(profile: dict, tech_label: str, cell_id_label: str) -> str:
    lines = []
    lines.append(f"## {tech_label} Dataset\n")
    lines.append(f"- **Input file:** `{profile['input_file']}`")
    lines.append(f"- **File size:** {profile['file_size_mb']} MB")
    lines.append(f"- **Total rows read:** {profile['total_rows_read']:,}")
    lines.append(f"- **Valid rows:** {profile['valid_rows']:,}")
    lines.append(f"- **Invalid / footer rows removed:** {profile['invalid_footer_rows']:,}")
    lines.append(f"- **Number of columns:** {profile['num_columns']}")
    lines.append(f"- **Date range:** {profile['timestamp_min']} → {profile['timestamp_max']}")
    lines.append(f"- **Unique sites:** {profile['unique_sites']:,}")
    lines.append(f"- **Unique cells:** {profile['unique_cells']:,}")
    lines.append(f"- **Unique {cell_id_label}:** {profile['unique_cell_ids']:,}")
    lines.append("")

    # Missing value summary (top missing)
    lines.append("### Missing Values Summary\n")
    lines.append("| Column | Missing Count | Total | Missing % |")
    lines.append("|--------|--------------|-------|-----------|")
    mv = profile.get("missing_value_summary", {})
    # Show all columns sorted by missing_pct desc
    sorted_cols = sorted(mv.items(), key=lambda x: x[1]["missing_pct"], reverse=True)
    for col, info in sorted_cols:
        lines.append(
            f"| `{col}` | {info['missing_count']:,} | {info['total_count']:,} | {info['missing_pct']}% |"
        )
    lines.append("")

    # KPI stats
    lines.append("### Important KPI Statistics\n")
    lines.append("| KPI | Count | Missing % | Mean | Min | Max | p50 | p95 |")
    lines.append("|-----|-------|-----------|------|-----|-----|-----|-----|")
    for kpi_col, stats in profile.get("kpi_statistics", {}).items():
        lines.append(
            f"| `{kpi_col}` | {stats['count']:,} | {stats['missing_pct']}% | "
            f"{stats['mean']} | {stats['min']} | {stats['max']} | {stats['p50']} | {stats['p95']} |"
        )
    lines.append("")

    # Warnings
    lines.append("### Warnings\n")
    warnings_list = profile.get("warnings", [])
    if warnings_list:
        for w in warnings_list:
            lines.append(f"- ⚠️ {w}")
    else:
        lines.append("- None")
    lines.append("")

    return "\n".join(lines)


def write_markdown_report(
    profile_4g: dict,
    profile_5g: dict,
    output_path: str,
):
    lines = [
        "# Raw Dataset Profiling Report\n",
        f"*Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}*\n",
        "---\n",
    ]
    lines.append(format_profile_section(profile_4g, "4G/LTE", "LocalCell IDs"))
    lines.append("---\n")
    lines.append(format_profile_section(profile_5g, "5G/NR", "NR Cell IDs"))

    with open(output_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    logger.info(f"Markdown report written: {output_path}")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------
def parse_args():
    parser = argparse.ArgumentParser(description="Profile raw 4G and 5G telecom CSV files.")
    parser.add_argument("--lte", required=True, help="Path to raw 4G/LTE CSV file")
    parser.add_argument("--nr", required=True, help="Path to raw 5G/NR CSV file")
    parser.add_argument("--output-dir", default="Data/profiling", help="Output directory for reports")
    parser.add_argument("--chunksize", type=int, default=250000, help="Rows per chunk (default: 250000)")
    return parser.parse_args()


def main():
    args = parse_args()
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    # Profile 4G
    profile_4g = profile_dataset(
        csv_path=args.lte,
        technology="4G",
        chunksize=args.chunksize,
        important_kpis=IMPORTANT_KPIS_4G,
        site_col="site1_",
        cell_col="site2___",
        cell_id_col="LocalCell Id",
    )

    # Profile 5G
    profile_5g = profile_dataset(
        csv_path=args.nr,
        technology="5G",
        chunksize=args.chunksize,
        important_kpis=IMPORTANT_KPIS_5G,
        site_col="site1_",
        cell_col="site2___",
        cell_id_col="NR Cell ID",
    )

    # Write JSON outputs
    json_4g_path = output_dir / "4g_raw_profile.json"
    json_5g_path = output_dir / "5g_raw_profile.json"

    with open(json_4g_path, "w", encoding="utf-8") as f:
        json.dump(profile_4g, f, indent=2, default=str)
    logger.info(f"4G profile JSON written: {json_4g_path}")

    with open(json_5g_path, "w", encoding="utf-8") as f:
        json.dump(profile_5g, f, indent=2, default=str)
    logger.info(f"5G profile JSON written: {json_5g_path}")

    # Write Markdown report
    md_path = output_dir / "raw_profile_report.md"
    write_markdown_report(profile_4g, profile_5g, str(md_path))

    logger.info("Profiling pipeline complete.")
    logger.info(f"Outputs: {output_dir}/")


if __name__ == "__main__":
    main()
