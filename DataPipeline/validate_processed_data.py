"""
DataPipeline/validate_processed_data.py
-----------------------------------------
Validate normalized and aggregated data for integrity, completeness, and correctness.
Writes a Markdown report and a JSON stats file.

Usage:
    python DataPipeline/validate_processed_data.py \
        --processed-dir Data/processed \
        --aggregates-dir Data/aggregates \
        --output-dir Data/validation
"""

import argparse
import json
import logging
import re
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
FOOTER_PATTERN = re.compile(r"^\s*total\s+\d+\s+records?\s*$", re.IGNORECASE)

REQUIRED_PROCESSED_FILES = [
    "4g_normalized.parquet",
    "5g_normalized.parquet",
    "all_tech_normalized.parquet",
    "normalization_stats.json",
    "normalization_report.md",
]

REQUIRED_AGGREGATE_FILES = [
    "cell_hourly_kpis.parquet",
    "cell_daily_kpis.parquet",
    "site_hourly_kpis.parquet",
    "site_daily_kpis.parquet",
    "technology_hourly_kpis.parquet",
    "technology_daily_kpis.parquet",
    "latest_cell_snapshot.parquet",
    "kpi_aggregate_report.md",
    "kpi_aggregate_stats.json",
]

# Required columns in the combined normalized Parquet
REQUIRED_NORMALIZED_COLS = [
    "technology", "timestamp", "site_name", "cell_name",
    "cqi", "prb_dl", "prb_ul", "active_users",
    "dl_traffic_gb", "ul_traffic_gb", "total_traffic_gb",
    "dl_user_throughput_kbps", "ul_user_throughput_kbps",
    "drop_rate", "data_quality_score", "missing_critical_kpi_count",
]

# Percentage columns — must be 0-100 when not null
PERCENTAGE_COLS = [
    "prb_dl", "prb_ul", "drop_rate", "rrc_success_rate",
    "erab_setup_success_rate", "handover_success_rate",
    "setup_success_rate", "inter_sgnb_pscell_change_sr",
    "intra_sgnb_pscell_change_sr", "uplink_bler",
    "data_quality_score",
]

# Non-negative columns
NON_NEGATIVE_COLS = [
    "dl_traffic_gb", "ul_traffic_gb", "total_traffic_gb",
    "dl_user_throughput_kbps", "ul_user_throughput_kbps",
    "dl_throughput_kbps", "ul_throughput_kbps",
    "active_users", "delay_ms", "cqi",
]

VALID_TECHNOLOGIES = {"4G", "5G"}


# ---------------------------------------------------------------------------
# Check result accumulators
# ---------------------------------------------------------------------------

class ValidationResult:
    def __init__(self):
        self.passed: list[str] = []
        self.failed: list[str] = []
        self.warnings: list[str] = []
        self.file_stats: dict = {}

    def ok(self, msg: str):
        self.passed.append(msg)
        logger.info(f"  ✔ {msg}")

    def fail(self, msg: str):
        self.failed.append(msg)
        logger.error(f"  ✘ {msg}")

    def warn(self, msg: str):
        self.warnings.append(msg)
        logger.warning(f"  ⚠ {msg}")


# ---------------------------------------------------------------------------
# Validation checks
# ---------------------------------------------------------------------------

def check_files_exist(
    processed_dir: Path,
    aggregates_dir: Path,
    result: ValidationResult,
):
    """Verify all expected output files exist."""
    for fname in REQUIRED_PROCESSED_FILES:
        fpath = processed_dir / fname
        if fpath.exists():
            result.ok(f"File exists: processed/{fname}")
        else:
            result.fail(f"File MISSING: processed/{fname}")

    for fname in REQUIRED_AGGREGATE_FILES:
        fpath = aggregates_dir / fname
        if fpath.exists():
            result.ok(f"File exists: aggregates/{fname}")
        else:
            result.fail(f"File MISSING: aggregates/{fname}")


def validate_parquet_file(
    filepath: Path,
    result: ValidationResult,
    label: str,
    required_cols: list[str] | None = None,
    check_not_empty: bool = True,
) -> pd.DataFrame | None:
    """
    Load a Parquet file, check it exists, is non-empty, has required columns.
    Returns the DataFrame or None on failure.
    """
    if not filepath.exists():
        result.fail(f"[{label}] File not found: {filepath}")
        return None

    try:
        df = pd.read_parquet(filepath, engine="pyarrow")
    except Exception as e:
        result.fail(f"[{label}] Cannot read Parquet: {e}")
        return None

    row_count = len(df)
    col_count = len(df.columns)

    result.file_stats[label] = {
        "path": str(filepath),
        "rows": row_count,
        "columns": col_count,
        "column_names": list(df.columns),
    }

    if check_not_empty:
        if row_count == 0:
            result.fail(f"[{label}] Table is empty (0 rows)")
        else:
            result.ok(f"[{label}] Non-empty: {row_count:,} rows, {col_count} columns")

    if required_cols:
        missing = [c for c in required_cols if c not in df.columns]
        if missing:
            result.fail(f"[{label}] Missing required columns: {missing}")
        else:
            result.ok(f"[{label}] All required columns present")

    return df


def validate_timestamps(df: pd.DataFrame, result: ValidationResult, label: str):
    """Check timestamp column is valid datetime."""
    if "timestamp" not in df.columns and "date" not in df.columns:
        result.warn(f"[{label}] No timestamp/date column found")
        return

    ts_col = "timestamp" if "timestamp" in df.columns else "date"
    ts = pd.to_datetime(df[ts_col], errors="coerce")
    null_count = int(ts.isna().sum())
    total = len(ts)

    if null_count == 0:
        result.ok(f"[{label}] All {total:,} timestamp values are valid")
    elif null_count < total * 0.01:
        result.warn(f"[{label}] {null_count} null timestamps (<1% of {total:,})")
    else:
        result.fail(f"[{label}] {null_count}/{total} ({null_count/total:.1%}) null timestamps")

    # Update file stats with date range
    valid_ts = ts.dropna()
    if not valid_ts.empty:
        result.file_stats[label]["date_range"] = {
            "min": str(valid_ts.min()),
            "max": str(valid_ts.max()),
        }


def validate_technology_values(df: pd.DataFrame, result: ValidationResult, label: str):
    """Check technology column only contains 4G or 5G."""
    if "technology" not in df.columns:
        result.warn(f"[{label}] No 'technology' column")
        return

    unique_techs = set(df["technology"].dropna().astype(str).unique())
    invalid = unique_techs - VALID_TECHNOLOGIES
    if invalid:
        result.fail(f"[{label}] Invalid technology values: {invalid}")
    else:
        result.ok(f"[{label}] Technology values valid: {unique_techs}")

    # Counts per technology
    tech_counts = df["technology"].value_counts().to_dict()
    result.file_stats[label]["technology_counts"] = tech_counts


def validate_range_constraints(df: pd.DataFrame, result: ValidationResult, label: str):
    """Check no impossible values exist after cleaning."""
    # Percentage columns: 0-100
    for col in PERCENTAGE_COLS:
        if col not in df.columns:
            continue
        series = pd.to_numeric(df[col], errors="coerce")
        invalid = series[(series < 0) | (series > 100)].count()
        if invalid > 0:
            result.fail(
                f"[{label}] Column '{col}': {invalid:,} values outside 0-100 range"
            )
        else:
            result.ok(f"[{label}] Column '{col}': all values in 0-100 range (or null)")

    # CQI: 0-15
    if "cqi" in df.columns:
        series = pd.to_numeric(df["cqi"], errors="coerce")
        invalid = series[(series < 0) | (series > 15)].count()
        if invalid > 0:
            result.fail(f"[{label}] Column 'cqi': {invalid:,} values outside 0-15 range")
        else:
            result.ok(f"[{label}] Column 'cqi': all values in 0-15 range (or null)")

    # Non-negative columns
    for col in NON_NEGATIVE_COLS:
        if col == "cqi":
            continue  # Already checked above
        if col not in df.columns:
            continue
        series = pd.to_numeric(df[col], errors="coerce")
        invalid = series[series < 0].count()
        if invalid > 0:
            result.fail(f"[{label}] Column '{col}': {invalid:,} negative values")
        else:
            result.ok(f"[{label}] Column '{col}': no negative values (or null)")


def validate_no_footer_rows(df: pd.DataFrame, result: ValidationResult, label: str):
    """Check no footer/summary rows remain in the data."""
    if df.empty:
        return

    # Check first text-like column for footer pattern
    text_cols = df.select_dtypes(include=["object"]).columns.tolist()
    if not text_cols:
        return

    check_col = text_cols[0]
    footer_mask = df[check_col].astype(str).str.strip().str.match(
        r"(?i)^\s*total\s+\d+\s+records?\s*$"
    )
    footer_count = int(footer_mask.sum())
    if footer_count > 0:
        result.fail(f"[{label}] {footer_count} footer/summary rows still present in data")
    else:
        result.ok(f"[{label}] No footer rows detected")


def validate_data_quality_score(df: pd.DataFrame, result: ValidationResult, label: str):
    """Check data_quality_score column is between 0 and 100."""
    col = "data_quality_score"
    agg_col = "avg_data_quality_score"

    target_col = None
    if col in df.columns:
        target_col = col
    elif agg_col in df.columns:
        target_col = agg_col

    if target_col is None:
        result.warn(f"[{label}] No data_quality_score column found")
        return

    series = pd.to_numeric(df[target_col], errors="coerce")
    invalid = series[(series < 0) | (series > 100)].count()
    if invalid > 0:
        result.fail(
            f"[{label}] Column '{target_col}': {invalid:,} values outside 0-100 range"
        )
    else:
        result.ok(f"[{label}] Column '{target_col}': all values in valid range 0-100 (or null)")


def validate_latest_snapshot(df: pd.DataFrame, result: ValidationResult, label: str):
    """
    Verify latest_cell_snapshot has exactly one row per (technology, cell_name).
    """
    key_cols = [c for c in ["technology", "cell_name"] if c in df.columns]
    if len(key_cols) < 2:
        result.warn(f"[{label}] Cannot validate uniqueness: missing key columns {key_cols}")
        return

    total = len(df)
    unique_keys = df[key_cols].drop_duplicates()
    dup_count = total - len(unique_keys)

    if dup_count == 0:
        result.ok(f"[{label}] All {total:,} rows are unique per (technology, cell_name)")
    else:
        result.fail(
            f"[{label}] {dup_count} duplicate (technology, cell_name) combinations found"
        )


def collect_null_summaries(
    df: pd.DataFrame, result: ValidationResult, label: str
):
    """Compute and store null counts for key KPI columns."""
    kpi_cols = [
        "prb_dl", "active_users", "dl_user_throughput_kbps",
        "cqi", "total_traffic_gb", "drop_rate",
        "avg_prb_dl", "avg_active_users", "avg_dl_user_throughput_kbps",
        "avg_cqi", "sum_total_traffic_gb", "avg_drop_rate",
    ]
    null_info = {}
    for col in kpi_cols:
        if col in df.columns:
            null_count = int(df[col].isna().sum())
            total = len(df)
            null_pct = round(null_count / total * 100, 2) if total > 0 else 0.0
            null_info[col] = {"null_count": null_count, "null_pct": null_pct}

    result.file_stats[label]["null_summary"] = null_info


# ---------------------------------------------------------------------------
# Main validation orchestrator
# ---------------------------------------------------------------------------

def run_validation(
    processed_dir: Path,
    aggregates_dir: Path,
    output_dir: Path,
) -> ValidationResult:
    result = ValidationResult()
    output_dir.mkdir(parents=True, exist_ok=True)

    logger.info("=== Step 1: Checking required files exist ===")
    check_files_exist(processed_dir, aggregates_dir, result)

    logger.info("=== Step 2: Validating normalized combined Parquet ===")
    combined_path = processed_dir / "all_tech_normalized.parquet"
    df_combined = validate_parquet_file(
        combined_path, result, "all_tech_normalized",
        required_cols=REQUIRED_NORMALIZED_COLS,
    )
    if df_combined is not None:
        validate_timestamps(df_combined, result, "all_tech_normalized")
        validate_technology_values(df_combined, result, "all_tech_normalized")
        validate_range_constraints(df_combined, result, "all_tech_normalized")
        validate_no_footer_rows(df_combined, result, "all_tech_normalized")
        validate_data_quality_score(df_combined, result, "all_tech_normalized")
        collect_null_summaries(df_combined, result, "all_tech_normalized")

    logger.info("=== Step 3: Validating 4G normalized Parquet ===")
    df_4g = validate_parquet_file(
        processed_dir / "4g_normalized.parquet", result, "4g_normalized",
    )
    if df_4g is not None:
        validate_timestamps(df_4g, result, "4g_normalized")
        validate_range_constraints(df_4g, result, "4g_normalized")
        validate_no_footer_rows(df_4g, result, "4g_normalized")
        collect_null_summaries(df_4g, result, "4g_normalized")

    logger.info("=== Step 4: Validating 5G normalized Parquet ===")
    df_5g = validate_parquet_file(
        processed_dir / "5g_normalized.parquet", result, "5g_normalized",
    )
    if df_5g is not None:
        validate_timestamps(df_5g, result, "5g_normalized")
        validate_range_constraints(df_5g, result, "5g_normalized")
        validate_no_footer_rows(df_5g, result, "5g_normalized")
        collect_null_summaries(df_5g, result, "5g_normalized")

    logger.info("=== Step 5: Validating aggregate tables ===")
    aggregate_checks = [
        ("cell_hourly_kpis.parquet",         "cell_hourly"),
        ("cell_daily_kpis.parquet",           "cell_daily"),
        ("site_hourly_kpis.parquet",          "site_hourly"),
        ("site_daily_kpis.parquet",           "site_daily"),
        ("technology_hourly_kpis.parquet",    "technology_hourly"),
        ("technology_daily_kpis.parquet",     "technology_daily"),
    ]
    for fname, label in aggregate_checks:
        agg_df = validate_parquet_file(
            aggregates_dir / fname, result, label, check_not_empty=True
        )
        if agg_df is not None:
            validate_timestamps(agg_df, result, label)
            validate_technology_values(agg_df, result, label)
            validate_data_quality_score(agg_df, result, label)
            collect_null_summaries(agg_df, result, label)

    logger.info("=== Step 6: Validating latest cell snapshot ===")
    snapshot_df = validate_parquet_file(
        aggregates_dir / "latest_cell_snapshot.parquet",
        result,
        "latest_cell_snapshot",
        check_not_empty=True,
    )
    if snapshot_df is not None:
        validate_latest_snapshot(snapshot_df, result, "latest_cell_snapshot")
        validate_timestamps(snapshot_df, result, "latest_cell_snapshot")
        validate_technology_values(snapshot_df, result, "latest_cell_snapshot")

    return result


# ---------------------------------------------------------------------------
# Report writers
# ---------------------------------------------------------------------------

def generate_recommended_fixes(result: ValidationResult) -> list[str]:
    fixes = []
    for msg in result.failed:
        if "MISSING" in msg and "File" in msg:
            fixes.append(f"Run the pipeline step that produces the missing file: {msg}")
        elif "empty" in msg.lower():
            fixes.append(f"Re-run normalization or aggregation — output appears empty: {msg}")
        elif "outside 0-100" in msg or "outside 0-15" in msg:
            fixes.append(
                f"Check cleaning rules in normalize_4g_5g.py for the column mentioned in: {msg}"
            )
        elif "negative" in msg:
            fixes.append(
                f"Apply non-negative constraint in normalize_4g_5g.py for: {msg}"
            )
        elif "footer" in msg.lower():
            fixes.append(
                f"Footer detection failed — check FOOTER_PATTERN in normalize_4g_5g.py: {msg}"
            )
        elif "duplicate" in msg.lower():
            fixes.append(
                f"Multiple rows per cell/timestamp — check build_latest_snapshot() in build_kpi_aggregates.py: {msg}"
            )
        elif "technology" in msg.lower() and "Invalid" in msg:
            fixes.append(
                f"Unexpected technology label found — verify LTE_COL_MAP / NR_COL_MAP: {msg}"
            )
    return fixes if fixes else ["No specific fixes recommended — all checks passed."]


def write_validation_report(result: ValidationResult, output_dir: Path):
    total_checks = len(result.passed) + len(result.failed)
    pass_rate = (
        round(len(result.passed) / total_checks * 100, 1) if total_checks > 0 else 0.0
    )

    lines = [
        "# Validation Report\n",
        f"*Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}*\n",
        "---\n",
        "## Summary\n",
        f"| Metric | Value |",
        f"|--------|-------|",
        f"| Total checks | {total_checks} |",
        f"| Passed | {len(result.passed)} |",
        f"| Failed | {len(result.failed)} |",
        f"| Warnings | {len(result.warnings)} |",
        f"| Pass rate | {pass_rate}% |",
        "",
    ]

    # Passed checks
    lines.append("## Passed Checks\n")
    if result.passed:
        for msg in result.passed:
            lines.append(f"- ✔ {msg}")
    else:
        lines.append("- None")
    lines.append("")

    # Failed checks
    lines.append("## Failed Checks\n")
    if result.failed:
        for msg in result.failed:
            lines.append(f"- ✘ {msg}")
    else:
        lines.append("- None")
    lines.append("")

    # Warnings
    lines.append("## Warnings\n")
    if result.warnings:
        for msg in result.warnings:
            lines.append(f"- ⚠️ {msg}")
    else:
        lines.append("- None")
    lines.append("")

    # File stats
    lines.append("## File Statistics\n")
    lines.append("| File | Rows | Columns | Date Range |")
    lines.append("|------|------|---------|------------|")
    for label, info in result.file_stats.items():
        rows = info.get("rows", "?")
        cols = info.get("columns", "?")
        dr = info.get("date_range", {})
        date_range = f"{dr.get('min', '?')} → {dr.get('max', '?')}" if dr else "N/A"
        lines.append(f"| `{label}` | {rows:,} | {cols} | {date_range} |")
    lines.append("")

    # Technology counts
    lines.append("## Technology Counts per File\n")
    for label, info in result.file_stats.items():
        tc = info.get("technology_counts")
        if tc:
            lines.append(f"\n**{label}:** {tc}")
    lines.append("")

    # Null summaries
    lines.append("## Null Summaries for Key KPIs\n")
    for label, info in result.file_stats.items():
        null_info = info.get("null_summary")
        if null_info:
            lines.append(f"\n### {label}\n")
            lines.append("| Column | Null Count | Null % |")
            lines.append("|--------|-----------|--------|")
            for col, ns in null_info.items():
                lines.append(f"| `{col}` | {ns['null_count']:,} | {ns['null_pct']}% |")

    # Recommended fixes
    lines.append("\n## Recommended Fixes\n")
    for fix in generate_recommended_fixes(result):
        lines.append(f"- {fix}")

    md_path = output_dir / "validation_report.md"
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))
    logger.info(f"Validation report written: {md_path}")


def write_validation_stats(result: ValidationResult, output_dir: Path):
    stats = {
        "generated_at": datetime.now().isoformat(),
        "summary": {
            "total_checks": len(result.passed) + len(result.failed),
            "passed": len(result.passed),
            "failed": len(result.failed),
            "warnings": len(result.warnings),
        },
        "passed_checks": result.passed,
        "failed_checks": result.failed,
        "warnings": result.warnings,
        "file_stats": result.file_stats,
        "recommended_fixes": generate_recommended_fixes(result),
    }
    json_path = output_dir / "validation_stats.json"
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(stats, f, indent=2, default=str)
    logger.info(f"Validation stats written: {json_path}")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def parse_args():
    parser = argparse.ArgumentParser(
        description="Validate normalized and aggregated telecom data."
    )
    parser.add_argument(
        "--processed-dir",
        default="Data/processed",
        help="Directory containing normalized Parquet files",
    )
    parser.add_argument(
        "--aggregates-dir",
        default="Data/aggregates",
        help="Directory containing aggregate Parquet files",
    )
    parser.add_argument(
        "--output-dir",
        default="Data/validation",
        help="Directory for validation reports",
    )
    return parser.parse_args()


def main():
    args = parse_args()
    processed_dir = Path(args.processed_dir)
    aggregates_dir = Path(args.aggregates_dir)
    output_dir = Path(args.output_dir)

    result = run_validation(processed_dir, aggregates_dir, output_dir)

    write_validation_report(result, output_dir)
    write_validation_stats(result, output_dir)

    total = len(result.passed) + len(result.failed)
    logger.info(
        f"Validation complete: {len(result.passed)}/{total} checks passed, "
        f"{len(result.failed)} failed, {len(result.warnings)} warnings."
    )

    if result.failed:
        logger.error("Validation FAILED — see report for details.")
        raise SystemExit(1)
    else:
        logger.info("Validation PASSED.")


if __name__ == "__main__":
    main()
