"""
DataPipeline/build_kpi_aggregates.py
--------------------------------------
Build dashboard-ready KPI aggregate tables from the normalized Parquet file.
Produces hourly and daily aggregates at cell, site, and technology levels,
plus composite health scores and alert flags.

Usage:
    python DataPipeline/build_kpi_aggregates.py \
        --input Data/processed/all_tech_normalized.parquet \
        --output-dir Data/aggregates
"""

import argparse
import json
import logging
import time
import warnings
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

try:
    from tqdm import tqdm
    TQDM_AVAILABLE = True
except ImportError:
    TQDM_AVAILABLE = False

# ---------------------------------------------------------------------------
# Logging setup
# ---------------------------------------------------------------------------
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)


def _iter_rows(df: pd.DataFrame, desc: str = ""):
    """Iterate rows with a tqdm progress bar if available, else log periodically."""
    if TQDM_AVAILABLE:
        yield from tqdm(df.iterrows(), total=len(df), desc=desc, unit="row", ncols=90)
    else:
        total = len(df)
        report_every = max(1, total // 20)  # log ~20 checkpoints
        for i, (idx, row) in enumerate(df.iterrows()):
            if i % report_every == 0:
                pct = 100 * i / total
                logger.info(f"  {desc}: {i:,}/{total:,} rows ({pct:.0f}%)")
            yield idx, row

# ---------------------------------------------------------------------------
# DuckDB optional import
# ---------------------------------------------------------------------------
try:
    import duckdb
    DUCKDB_AVAILABLE = True
    logger.info("DuckDB available — will use for aggregation.")
except ImportError:
    DUCKDB_AVAILABLE = False
    logger.info("DuckDB not available — falling back to pandas aggregation.")


# ---------------------------------------------------------------------------
# KPI column definitions
# ---------------------------------------------------------------------------

TRAFFIC_COLS = ["dl_traffic_gb", "ul_traffic_gb", "total_traffic_gb"]
LOAD_COLS = ["prb_dl", "prb_ul"]
USER_COLS = ["active_users"]
THROUGHPUT_COLS = ["dl_user_throughput_kbps", "ul_user_throughput_kbps"]
QUALITY_COLS = ["cqi", "interference"]
DELAY_COLS = ["delay_ms"]

# Reliability KPIs (availability varies by technology)
RELIABILITY_COLS_4G = [
    "rrc_success_rate", "erab_setup_success_rate",
    "handover_success_rate", "drop_rate",
]
# NOTE: 5G reliability columns from TS 28.552 (setup_success_rate,
# inter/intra_sgnb_pscell_change_sr, uplink_bler) are NOT present in the
# source dataset. 5G reliability is computed from drop_rate only.
RELIABILITY_COLS_5G = [
    "drop_rate",  # only 5G reliability input available in this dataset
]

# All possible columns in the normalized dataset
ALL_POSSIBLE_COLS = [
    "technology", "timestamp", "site_name", "cell_name",
    "local_cell_id", "fdd_tdd",
    # integrity is always '100%' (string, no information content) — excluded
    # nr_cell_id, setup_success_rate, inter/intra_sgnb_pscell_change_sr,
    # uplink_bler: referenced in TS 28.552 but absent from this dataset
    "cqi", "prb_dl", "prb_ul", "active_users",
    "dl_traffic_gb", "ul_traffic_gb", "total_traffic_gb",
    "dl_throughput_kbps", "dl_user_throughput_kbps",
    "ul_throughput_kbps", "ul_user_throughput_kbps",
    "drop_rate", "rrc_success_rate", "erab_setup_success_rate",
    "handover_success_rate", "interference", "delay_ms",
    "data_quality_score", "missing_critical_kpi_count",
]


# ---------------------------------------------------------------------------
# Aggregation spec (pure-pandas vectorized, single-pass groupby)
# ---------------------------------------------------------------------------

# Describes what to compute: list of (output_col, source_col, agg_func_str_or_quantile)
# agg_func is one of: "mean", "sum", "max", "count", or a float (quantile level)
AGG_SPEC_TEMPLATE: list[tuple[str, str, object]] = [
    # Traffic
    ("sum_dl_traffic_gb",              "dl_traffic_gb",              "sum"),
    ("sum_ul_traffic_gb",              "ul_traffic_gb",              "sum"),
    ("sum_total_traffic_gb",           "total_traffic_gb",           "sum"),
    # Radio load
    ("avg_prb_dl",                     "prb_dl",                     "mean"),
    ("p95_prb_dl",                     "prb_dl",                     0.95),
    ("max_prb_dl",                     "prb_dl",                     "max"),
    ("avg_prb_ul",                     "prb_ul",                     "mean"),
    ("p95_prb_ul",                     "prb_ul",                     0.95),
    # Users
    ("avg_active_users",               "active_users",               "mean"),
    ("p95_active_users",               "active_users",               0.95),
    ("max_active_users",               "active_users",               "max"),
    # Throughput
    ("avg_dl_user_throughput_kbps",    "dl_user_throughput_kbps",    "mean"),
    ("p05_dl_user_throughput_kbps",    "dl_user_throughput_kbps",    0.05),
    ("p50_dl_user_throughput_kbps",    "dl_user_throughput_kbps",    0.50),
    ("avg_ul_user_throughput_kbps",    "ul_user_throughput_kbps",    "mean"),
    # Quality
    ("avg_cqi",                        "cqi",                        "mean"),
    ("p05_cqi",                        "cqi",                        0.05),
    ("avg_interference",               "interference",               "mean"),
    # Reliability — 4G
    ("avg_rrc_success_rate",           "rrc_success_rate",           "mean"),
    ("avg_erab_setup_success_rate",    "erab_setup_success_rate",    "mean"),
    ("avg_handover_success_rate",      "handover_success_rate",      "mean"),
    ("avg_drop_rate",                  "drop_rate",                  "mean"),
    # Reliability — 5G
    ("avg_setup_success_rate",         "setup_success_rate",         "mean"),
    ("avg_inter_sgnb_pscell_change_sr","inter_sgnb_pscell_change_sr","mean"),
    ("avg_intra_sgnb_pscell_change_sr","intra_sgnb_pscell_change_sr","mean"),
    ("avg_uplink_bler",                "uplink_bler",                "mean"),
    # Delay
    ("avg_delay_ms",                   "delay_ms",                   "mean"),
    ("p95_delay_ms",                   "delay_ms",                   0.95),
    # Data quality
    ("avg_data_quality_score",         "data_quality_score",         "mean"),
]


def build_agg_spec(available_cols: list[str]) -> list[tuple[str, str, object]]:
    """Filter AGG_SPEC_TEMPLATE to only include columns present in the data."""
    return [
        (out, src, func)
        for out, src, func in AGG_SPEC_TEMPLATE
        if src in available_cols
    ]


# ---------------------------------------------------------------------------
# Composite score computation
# ---------------------------------------------------------------------------

def compute_congestion_score(df: pd.DataFrame) -> pd.DataFrame:
    """
    congestion_score = (0.70 * prb_norm + 0.30 * users_norm) * 100
    Null if prb_dl or active_users is missing.
    """
    prb_col = "avg_prb_dl"
    usr_col = "avg_active_users"

    if prb_col not in df.columns or usr_col not in df.columns:
        df["congestion_score"] = np.nan
        df["congestion_label"] = "Unknown"
        return df

    both_valid = df[prb_col].notna() & df[usr_col].notna()
    prb_norm = df[prb_col].clip(0, 100) / 100
    users_norm = (df[usr_col] / 200).clip(0, 1)

    score = (0.70 * prb_norm + 0.30 * users_norm) * 100
    df["congestion_score"] = score.where(both_valid, other=np.nan).round(2)

    label = pd.Series("Unknown", index=df.index)
    label = label.where(df["congestion_score"].isna(), other="Low")
    label = label.where(df["congestion_score"].isna() | (df["congestion_score"] < 45), other="Medium")
    label = label.where(df["congestion_score"].isna() | (df["congestion_score"] < 70), other="High")
    # Fix: apply labels in order
    df["congestion_label"] = "Unknown"
    has_score = df["congestion_score"].notna()
    df.loc[has_score, "congestion_label"] = "Low"
    df.loc[has_score & (df["congestion_score"] >= 45), "congestion_label"] = "Medium"
    df.loc[has_score & (df["congestion_score"] >= 70), "congestion_label"] = "High"
    return df


def compute_user_experience_score(df: pd.DataFrame) -> pd.DataFrame:
    """
    user_experience_score = (0.50 * cqi_norm + 0.50 * throughput_norm) * 100
    Null if cqi or throughput missing.
    """
    cqi_col = "avg_cqi"
    tp_col = "avg_dl_user_throughput_kbps"

    if cqi_col not in df.columns or tp_col not in df.columns:
        df["user_experience_score"] = np.nan
        return df

    both_valid = df[cqi_col].notna() & df[tp_col].notna()

    cqi_norm = (df[cqi_col] / 15).clip(0, 1)

    # Technology-specific throughput normalization
    tp_norm = pd.Series(np.nan, index=df.index)
    if "technology" in df.columns:
        is_4g = df["technology"] == "4G"
        is_5g = df["technology"] == "5G"
        tp_norm = tp_norm.where(~is_4g, (df[tp_col] / 75000).clip(0, 1))
        tp_norm = tp_norm.where(~is_5g, (df[tp_col] / 300000).clip(0, 1))
        # Mixed/unknown rows
        mixed = ~(is_4g | is_5g)
        tp_norm = tp_norm.where(~mixed, (df[tp_col] / 75000).clip(0, 1))
    else:
        tp_norm = (df[tp_col] / 75000).clip(0, 1)

    score = (0.50 * cqi_norm + 0.50 * tp_norm) * 100
    df["user_experience_score"] = score.where(both_valid, other=np.nan).round(2)
    return df


def compute_efficiency_score(df: pd.DataFrame) -> pd.DataFrame:
    """
    efficiency_score based on throughput / prb_dl ratio.
    Null if throughput or prb_dl missing.
    """
    tp_col = "avg_dl_user_throughput_kbps"
    prb_col = "avg_prb_dl"

    if tp_col not in df.columns or prb_col not in df.columns:
        df["efficiency_score"] = np.nan
        return df

    both_valid = df[tp_col].notna() & df[prb_col].notna()
    raw_ratio = df[tp_col] / df[prb_col].clip(lower=1)

    eff = pd.Series(np.nan, index=df.index)
    if "technology" in df.columns:
        is_4g = df["technology"] == "4G"
        is_5g = df["technology"] == "5G"
        eff = eff.where(~is_4g, (raw_ratio / 500).clip(0, 1) * 100)
        eff = eff.where(~is_5g, (raw_ratio / 2000).clip(0, 1) * 100)
        mixed = ~(is_4g | is_5g)
        eff = eff.where(~mixed, (raw_ratio / 500).clip(0, 1) * 100)
    else:
        eff = (raw_ratio / 500).clip(0, 1) * 100

    df["efficiency_score"] = eff.where(both_valid, other=np.nan).round(2)
    return df


def compute_reliability_score(df: pd.DataFrame) -> pd.DataFrame:
    """
    reliability_score = average of available success-rate KPIs and (100 - drop_rate).
    Technology-aware. Missing KPIs are excluded (not treated as 0).
    """
    # 4G: TS 32.450 — RRC SR, ERAB SR, HO SR, drop_rate (4 inputs)
    # 5G: TS 28.552 — only drop_rate available in this dataset (1 input)
    success_4g = ["avg_rrc_success_rate", "avg_erab_setup_success_rate", "avg_handover_success_rate"]
    drop_col = "avg_drop_rate"

    rel = pd.Series(np.nan, index=df.index)
    input_counts = {"4G": [], "5G": []}

    for idx, row in _iter_rows(df, "reliability_score"):
        tech = row.get("technology", None)

        if tech == "4G":
            components = [row[c] for c in success_4g if c in df.columns and pd.notna(row.get(c))]
        else:
            # 5G: no success-rate counters in dataset — drop_rate only
            components = []

        if drop_col in df.columns and pd.notna(row.get(drop_col)):
            components.append(100 - row[drop_col])

        if components:
            rel.at[idx] = round(float(np.mean(components)), 2)
            if tech in input_counts:
                input_counts[tech].append(len(components))

    df["reliability_score"] = rel

    # Log input asymmetry so it's visible
    for tech, counts in input_counts.items():
        if counts:
            avg_inputs = sum(counts) / len(counts)
            logger.info(
                f"  reliability_score [{tech}]: avg {avg_inputs:.1f} input(s) per row "
                f"({'drop_rate only — TS 28.552 counters absent' if tech == '5G' else 'RRC SR + ERAB SR + HO SR + drop_rate'})"
            )

    return df


def compute_composite_health(df: pd.DataFrame) -> pd.DataFrame:
    """
    composite_health_score with proportional reweighting for missing components.

    Base weights (4G, full data):
      inv_congestion        30%  — TS 32.450 load indicator
      user_experience_score 25%  — CQI + throughput
      efficiency_score      15%  — throughput-per-PRB
      reliability_score     20%  — success rates + drop rate
      data_quality_score    10%  — data integrity

    For 5G rows the reliability_score is based on drop_rate only (1 input vs 4G's 4).
    To prevent over-weighting a single-input score, 5G reliability weight is halved
    to 10% and the freed 10% is redistributed proportionally to the other components.
    The proportional reweighting then handles any remaining null components.
    """
    # Base weights — same for all technologies
    BASE_WEIGHTS = {
        "inv_congestion":         0.30,
        "user_experience_score":  0.25,
        "efficiency_score":       0.15,
        "reliability_score":      0.20,
        "data_quality_score":     0.10,
    }
    # 5G override: halve reliability weight, redistribute freed weight proportionally
    # to the remaining four components (keeping their relative ratios).
    RELIABILITY_PENALTY_5G = 0.10   # freed weight when 5G reliability is single-input
    OTHER_BASE_5G = {k: v for k, v in BASE_WEIGHTS.items() if k != "reliability_score"}
    OTHER_TOTAL_5G = sum(OTHER_BASE_5G.values())  # 0.80
    G5_WEIGHTS = {
        k: v + v / OTHER_TOTAL_5G * RELIABILITY_PENALTY_5G
        for k, v in OTHER_BASE_5G.items()
    }
    G5_WEIGHTS["reliability_score"] = BASE_WEIGHTS["reliability_score"] - RELIABILITY_PENALTY_5G

    def _get_weights(row):
        return G5_WEIGHTS if row.get("technology") == "5G" else BASE_WEIGHTS

    def _get_val(key, row):
        if key == "inv_congestion":
            v = row.get("congestion_score", np.nan)
            return 100 - v if pd.notna(v) else np.nan
        return row.get(key if key != "data_quality_score" else "avg_data_quality_score", np.nan)

    health_scores = []

    for _, row in _iter_rows(df, "composite_health"):
        weights = _get_weights(row)
        available_weight = 0.0
        weighted_sum = 0.0
        for key, weight in weights.items():
            val = _get_val(key, row)
            if pd.notna(val):
                available_weight += weight
                weighted_sum += weight * val

        health_scores.append(round(weighted_sum / available_weight, 2) if available_weight > 0 else np.nan)

    df["composite_health_score"] = health_scores

    # health_status
    df["health_status"] = "Unknown"
    has_score = df["composite_health_score"].notna()
    df.loc[has_score, "health_status"] = "Alert"
    df.loc[has_score & (df["composite_health_score"] >= 45), "health_status"] = "Watch"
    df.loc[has_score & (df["composite_health_score"] >= 70), "health_status"] = "Good"

    # low_data_quality_flag from avg_data_quality_score
    if "avg_data_quality_score" in df.columns:
        df["low_data_quality_flag"] = (
            df["avg_data_quality_score"].notna() &
            (df["avg_data_quality_score"] < 50)
        )
    else:
        df["low_data_quality_flag"] = False

    return df


def compute_alert_flags(df: pd.DataFrame) -> pd.DataFrame:
    """Add alert flags. Never trigger from missing data."""

    # high_congestion_flag
    if "congestion_score" in df.columns:
        df["high_congestion_flag"] = (
            df["congestion_score"].notna() & (df["congestion_score"] >= 70)
        )
    else:
        df["high_congestion_flag"] = False

    # severe_congestion_flag
    if "avg_prb_dl" in df.columns:
        df["severe_congestion_flag"] = (
            df["avg_prb_dl"].notna() & (df["avg_prb_dl"] >= 90)
        )
    else:
        df["severe_congestion_flag"] = False

    # low_throughput_flag (technology-aware)
    if "avg_dl_user_throughput_kbps" in df.columns:
        tp = df["avg_dl_user_throughput_kbps"]
        flag = pd.Series(False, index=df.index)
        if "technology" in df.columns:
            is_4g = df["technology"] == "4G"
            is_5g = df["technology"] == "5G"
            flag = flag | (tp.notna() & is_4g & (tp < 4000))
            flag = flag | (tp.notna() & is_5g & (tp < 15000))
        else:
            flag = tp.notna() & (tp < 4000)
        df["low_throughput_flag"] = flag
    else:
        df["low_throughput_flag"] = False

    # high_drop_rate_flag
    if "avg_drop_rate" in df.columns:
        df["high_drop_rate_flag"] = (
            df["avg_drop_rate"].notna() & (df["avg_drop_rate"] > 5)
        )
    else:
        df["high_drop_rate_flag"] = False

    # poor_quality_flag
    if "avg_cqi" in df.columns:
        df["poor_quality_flag"] = (
            df["avg_cqi"].notna() & (df["avg_cqi"] < 7)
        )
    else:
        df["poor_quality_flag"] = False

    return df


# ---------------------------------------------------------------------------
# Core aggregation
# ---------------------------------------------------------------------------

def aggregate_group(
    df: pd.DataFrame,
    group_keys: list[str],
    agg_spec: list[tuple[str, str, object]],
    label: str,
    conn=None,
) -> pd.DataFrame:
    """
    Group df by group_keys and compute aggregations using DuckDB SQL.
    DuckDB runs multi-threaded C++ and handles PERCENTILE_CONT natively,
    making it orders of magnitude faster than pandas groupby for 10M+ rows.
    Falls back to pandas scalar-only agg if DuckDB is unavailable.
    """
    logger.info(f"  Aggregating {label} ({len(df):,} rows, groups: {group_keys})")

    group_cols = [c for c in group_keys if c in df.columns]
    if not group_cols:
        logger.warning(f"  No valid group keys for {label}")
        return pd.DataFrame()

    # Build the SELECT clause from the agg spec
    select_exprs: list[str] = [f'"{c}"' for c in group_cols]
    for out_col, src_col, func in agg_spec:
        if src_col not in df.columns:
            continue
        col = f'"{src_col}"'
        if func == "mean":
            select_exprs.append(f"AVG({col}) AS {out_col}")
        elif func == "sum":
            select_exprs.append(f"SUM({col}) AS {out_col}")
        elif func == "max":
            select_exprs.append(f"MAX({col}) AS {out_col}")
        elif func == "count":
            select_exprs.append(f"COUNT({col}) AS {out_col}")
        elif isinstance(func, float):
            select_exprs.append(
                f"PERCENTILE_CONT({func}) WITHIN GROUP (ORDER BY {col}) AS {out_col}"
            )

    select_exprs.append("COUNT(*) AS row_count")
    group_clause = ", ".join(f'"{c}"' for c in group_cols)
    sql = f"SELECT {', '.join(select_exprs)} FROM df GROUP BY {group_clause}"

    try:
        if conn is None:
            import duckdb as _duckdb
            conn = _duckdb.connect()
        result = conn.execute(sql).df()
        logger.info(f"  {label}: {len(result):,} aggregated rows")
        return result
    except Exception as e:
        logger.warning(f"  DuckDB aggregation failed ({e}), falling back to pandas.")
        named: dict[str, pd.NamedAgg] = {}
        for out_col, src_col, func in agg_spec:
            if src_col not in df.columns or isinstance(func, float):
                continue
            named[out_col] = pd.NamedAgg(column=src_col, aggfunc=func)
        named["row_count"] = pd.NamedAgg(column=group_cols[0], aggfunc="count")
        result = df.groupby(group_cols, sort=False).agg(**named).reset_index()
        logger.info(f"  {label}: {len(result):,} aggregated rows (pandas fallback)")
        return result


def enrich_aggregates(df: pd.DataFrame) -> pd.DataFrame:
    """Add composite scores and alert flags to an aggregated DataFrame."""
    df = compute_congestion_score(df)
    df = compute_user_experience_score(df)
    df = compute_efficiency_score(df)
    df = compute_reliability_score(df)
    df = compute_composite_health(df)
    df = compute_alert_flags(df)
    return df


# ---------------------------------------------------------------------------
# Latest cell snapshot
# ---------------------------------------------------------------------------

def build_latest_snapshot(df: pd.DataFrame) -> pd.DataFrame:
    """
    Return one latest row per (technology, cell_name) based on timestamp.
    """
    logger.info("Building latest cell snapshot...")
    keys = [c for c in ["technology", "cell_name"] if c in df.columns]
    if "timestamp" not in df.columns or not keys:
        logger.warning("Cannot build snapshot: missing timestamp or key columns.")
        return pd.DataFrame()

    latest_idx = df.groupby(keys)["timestamp"].idxmax()
    snapshot = df.loc[latest_idx].reset_index(drop=True)
    logger.info(f"Latest cell snapshot: {len(snapshot):,} rows")
    return snapshot


# ---------------------------------------------------------------------------
# Parquet writer helper
# ---------------------------------------------------------------------------

def write_parquet(df: pd.DataFrame, path: str):
    """Write DataFrame to Parquet, creating parent dirs as needed."""
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    df.to_parquet(path, index=False, engine="pyarrow")
    logger.info(f"Written: {path} ({len(df):,} rows)")


# ---------------------------------------------------------------------------
# Markdown + JSON reports
# ---------------------------------------------------------------------------

def write_kpi_report(
    output_dir: Path,
    stats: dict,
):
    md_lines = [
        "# KPI Aggregate Report\n",
        f"*Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}*\n",
        "---\n",
        "## Summary\n",
    ]
    for key, value in stats.items():
        if isinstance(value, dict):
            md_lines.append(f"\n### {key}\n")
            for k, v in value.items():
                md_lines.append(f"- **{k}:** {v}")
        else:
            md_lines.append(f"- **{key}:** {value}")

    md_lines += [
        "\n---\n",
        "## Output Files\n",
        "| File | Description |",
        "|------|-------------|",
        "| `cell_hourly_kpis.parquet` | Hourly KPIs per cell |",
        "| `cell_daily_kpis.parquet` | Daily KPIs per cell |",
        "| `site_hourly_kpis.parquet` | Hourly KPIs per site |",
        "| `site_daily_kpis.parquet` | Daily KPIs per site |",
        "| `technology_hourly_kpis.parquet` | Hourly KPIs per technology |",
        "| `technology_daily_kpis.parquet` | Daily KPIs per technology |",
        "| `latest_cell_snapshot.parquet` | Most recent record per cell |",
        "\n## Composite Scores\n",
        "| Score | Description |",
        "|-------|-------------|",
        "| `congestion_score` | 0-100; 70+ = High congestion |",
        "| `user_experience_score` | 0-100; based on CQI + throughput |",
        "| `efficiency_score` | 0-100; throughput per PRB unit |",
        "| `reliability_score` | 0-100; success rates and drop rate |",
        "| `composite_health_score` | 0-100; weighted composite |",
        "\n## Alert Flags\n",
        "| Flag | Trigger Condition |",
        "|------|------------------|",
        "| `high_congestion_flag` | congestion_score >= 70 |",
        "| `severe_congestion_flag` | avg_prb_dl >= 90% |",
        "| `low_throughput_flag` | 4G < 4,000 kbps or 5G < 15,000 kbps |",
        "| `high_drop_rate_flag` | avg_drop_rate > 5% |",
        "| `poor_quality_flag` | avg_cqi < 7 |",
        "| `low_data_quality_flag` | avg_data_quality_score < 50% |",
    ]

    md_path = output_dir / "kpi_aggregate_report.md"
    with open(md_path, "w", encoding="utf-8") as f:
        f.write("\n".join(md_lines))
    logger.info(f"KPI aggregate report written: {md_path}")

    json_path = output_dir / "kpi_aggregate_stats.json"
    with open(json_path, "w", encoding="utf-8") as f:
        json.dump(stats, f, indent=2, default=str)
    logger.info(f"KPI aggregate stats written: {json_path}")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def parse_args():
    parser = argparse.ArgumentParser(
        description="Build KPI aggregate tables from normalized Parquet."
    )
    parser.add_argument(
        "--input",
        default="Data/processed/all_tech_normalized.parquet",
        help="Path to normalized combined Parquet file",
    )
    parser.add_argument(
        "--output-dir",
        default="Data/aggregates",
        help="Output directory for aggregated Parquet files",
    )
    return parser.parse_args()


def _step(n: int, total: int, label: str, t0: float) -> None:
    elapsed = time.time() - t0
    logger.info(f"[{n}/{total}] {label}  (elapsed: {elapsed:.1f}s)")


def main():
    pipeline_start = time.time()
    TOTAL_STEPS = 10

    args = parse_args()
    out_dir = Path(args.output_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    input_path = args.input
    if not Path(input_path).exists():
        logger.error(f"Input file not found: {input_path}")
        raise SystemExit(1)

    _step(1, TOTAL_STEPS, f"Reading normalized Parquet: {input_path}", pipeline_start)
    df = pd.read_parquet(input_path, engine="pyarrow")
    logger.info(f"Loaded {len(df):,} rows, {len(df.columns)} columns")

    # Ensure timestamp is datetime
    _step(2, TOTAL_STEPS, "Validating timestamps and creating time buckets", pipeline_start)
    if "timestamp" in df.columns:
        df["timestamp"] = pd.to_datetime(df["timestamp"], errors="coerce")
        # Drop rows with null timestamps (should be none after normalization)
        before = len(df)
        df = df[df["timestamp"].notna()].copy()
        dropped = before - len(df)
        if dropped:
            logger.warning(f"Dropped {dropped} rows with null timestamps after load")
    else:
        logger.error("'timestamp' column not found in input data.")
        raise SystemExit(1)

    # Create time-bucket columns
    df["hour_bucket"] = df["timestamp"].dt.floor("h")
    df["day_bucket"] = df["timestamp"].dt.floor("D")

    available_cols = list(df.columns)
    agg_spec = build_agg_spec(available_cols)

    # Create one shared DuckDB connection and register the DataFrame as a view.
    # DuckDB can then query it with zero-copy access across all aggregation levels.
    _step(3, TOTAL_STEPS, "Initialising DuckDB connection", pipeline_start)
    try:
        import duckdb as _duckdb
        conn = _duckdb.connect()
        conn.register("df", df)
        logger.info("DuckDB connection ready with DataFrame registered.")
    except Exception as e:
        logger.warning(f"Could not create DuckDB connection ({e}); will use pandas fallback.")
        conn = None

    stats: dict = {
        "input_file": input_path,
        "total_rows": len(df),
        "technologies": sorted(df["technology"].dropna().unique().tolist()) if "technology" in df.columns else [],
        "date_range": {
            "min": str(df["timestamp"].min()),
            "max": str(df["timestamp"].max()),
        },
        "output_files": {},
    }

    # ------------------------------------------------------------------ #
    # Cell-level hourly
    # ------------------------------------------------------------------ #
    _step(4, TOTAL_STEPS, "Cell-level hourly aggregation", pipeline_start)
    cell_hourly_keys = ["technology", "hour_bucket", "site_name", "cell_name"]
    cell_hourly_keys = [c for c in cell_hourly_keys if c in available_cols or c in ("hour_bucket",)]
    cell_hourly = aggregate_group(df, cell_hourly_keys, agg_spec, "cell_hourly", conn)
    if not cell_hourly.empty:
        cell_hourly = enrich_aggregates(cell_hourly)
        cell_hourly = cell_hourly.rename(columns={"hour_bucket": "timestamp"})
        write_parquet(cell_hourly, str(out_dir / "cell_hourly_kpis.parquet"))
        stats["output_files"]["cell_hourly_kpis"] = len(cell_hourly)

    # ------------------------------------------------------------------ #
    # Cell-level daily
    # ------------------------------------------------------------------ #
    _step(5, TOTAL_STEPS, "Cell-level daily aggregation", pipeline_start)
    cell_daily_keys = ["technology", "day_bucket", "site_name", "cell_name"]
    cell_daily_keys = [c for c in cell_daily_keys if c in available_cols or c == "day_bucket"]
    cell_daily = aggregate_group(df, cell_daily_keys, agg_spec, "cell_daily", conn)
    if not cell_daily.empty:
        cell_daily = enrich_aggregates(cell_daily)
        cell_daily = cell_daily.rename(columns={"day_bucket": "date"})
        write_parquet(cell_daily, str(out_dir / "cell_daily_kpis.parquet"))
        stats["output_files"]["cell_daily_kpis"] = len(cell_daily)

    # ------------------------------------------------------------------ #
    # Site-level hourly
    # ------------------------------------------------------------------ #
    _step(6, TOTAL_STEPS, "Site-level hourly aggregation", pipeline_start)
    site_hourly_keys = ["technology", "hour_bucket", "site_name"]
    site_hourly_keys = [c for c in site_hourly_keys if c in available_cols or c == "hour_bucket"]
    site_hourly = aggregate_group(df, site_hourly_keys, agg_spec, "site_hourly", conn)
    if not site_hourly.empty:
        site_hourly = enrich_aggregates(site_hourly)
        site_hourly = site_hourly.rename(columns={"hour_bucket": "timestamp"})
        write_parquet(site_hourly, str(out_dir / "site_hourly_kpis.parquet"))
        stats["output_files"]["site_hourly_kpis"] = len(site_hourly)

    # ------------------------------------------------------------------ #
    # Site-level daily
    # ------------------------------------------------------------------ #
    _step(7, TOTAL_STEPS, "Site-level daily aggregation", pipeline_start)
    site_daily_keys = ["technology", "day_bucket", "site_name"]
    site_daily_keys = [c for c in site_daily_keys if c in available_cols or c == "day_bucket"]
    site_daily = aggregate_group(df, site_daily_keys, agg_spec, "site_daily", conn)
    if not site_daily.empty:
        site_daily = enrich_aggregates(site_daily)
        site_daily = site_daily.rename(columns={"day_bucket": "date"})
        write_parquet(site_daily, str(out_dir / "site_daily_kpis.parquet"))
        stats["output_files"]["site_daily_kpis"] = len(site_daily)

    # ------------------------------------------------------------------ #
    # Technology-level hourly
    # ------------------------------------------------------------------ #
    _step(8, TOTAL_STEPS, "Technology-level hourly aggregation", pipeline_start)
    tech_hourly_keys = ["technology", "hour_bucket"]
    tech_hourly = aggregate_group(df, tech_hourly_keys, agg_spec, "technology_hourly", conn)
    if not tech_hourly.empty:
        tech_hourly = enrich_aggregates(tech_hourly)
        tech_hourly = tech_hourly.rename(columns={"hour_bucket": "timestamp"})
        write_parquet(tech_hourly, str(out_dir / "technology_hourly_kpis.parquet"))
        stats["output_files"]["technology_hourly_kpis"] = len(tech_hourly)

    # ------------------------------------------------------------------ #
    # Technology-level daily
    # ------------------------------------------------------------------ #
    _step(9, TOTAL_STEPS, "Technology-level daily aggregation", pipeline_start)
    tech_daily_keys = ["technology", "day_bucket"]
    tech_daily = aggregate_group(df, tech_daily_keys, agg_spec, "technology_daily", conn)
    if not tech_daily.empty:
        tech_daily = enrich_aggregates(tech_daily)
        tech_daily = tech_daily.rename(columns={"day_bucket": "date"})
        write_parquet(tech_daily, str(out_dir / "technology_daily_kpis.parquet"))
        stats["output_files"]["technology_daily_kpis"] = len(tech_daily)

    # ------------------------------------------------------------------ #
    # Latest cell snapshot
    # ------------------------------------------------------------------ #
    _step(10, TOTAL_STEPS, "Building latest cell snapshot + writing reports", pipeline_start)
    snapshot = build_latest_snapshot(df)
    if not snapshot.empty:
        write_parquet(snapshot, str(out_dir / "latest_cell_snapshot.parquet"))
        stats["output_files"]["latest_cell_snapshot"] = len(snapshot)

    # ------------------------------------------------------------------ #
    # Reports
    # ------------------------------------------------------------------ #
    write_kpi_report(out_dir, stats)

    total_elapsed = time.time() - pipeline_start
    logger.info(f"KPI aggregation pipeline complete in {total_elapsed:.1f}s.")
    for name, count in stats["output_files"].items():
        logger.info(f"  {name}: {count:,} rows")


if __name__ == "__main__":
    main()
