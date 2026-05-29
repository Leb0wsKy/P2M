"""
DataPipeline/inspect_aggregates.py
------------------------------------
Reads the Parquet files produced by build_kpi_aggregates.py and prints a
comprehensive inspection report, then saves it to:
    Data/aggregates/aggregate_inspection_report.md

Usage:
    python DataPipeline/inspect_aggregates.py \
        --aggregates-dir Data/aggregates
"""

import argparse
import sys
from datetime import datetime
from pathlib import Path

import pandas as pd
import numpy as np

# ---------------------------------------------------------------------------
# Optional DuckDB
# ---------------------------------------------------------------------------
try:
    import duckdb
    DUCKDB_AVAILABLE = True
except ImportError:
    DUCKDB_AVAILABLE = False


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _fmt(n, decimals=2):
    """Format a number — int-style if whole, else rounded float."""
    if pd.isna(n):
        return "N/A"
    if isinstance(n, (int, np.integer)) or (isinstance(n, float) and n == int(n)):
        return f"{int(n):,}"
    return f"{n:,.{decimals}f}"


def _pct(part, total):
    if total == 0:
        return "0.0%"
    return f"{100 * part / total:.1f}%"


def _col(df, name):
    """Return column or None if absent."""
    return df[name] if name in df.columns else None


def _load(path: Path, label: str) -> pd.DataFrame | None:
    if not path.exists():
        print(f"  [SKIP] {label}: file not found ({path})")
        return None
    df = pd.read_parquet(path, engine="pyarrow")
    print(f"  [OK]   {label}: {len(df):,} rows, {len(df.columns)} columns")
    return df


def _section(lines: list[str], title: str):
    lines.append(f"\n## {title}\n")


def _subsection(lines: list[str], title: str):
    lines.append(f"\n### {title}\n")


def _table(lines: list[str], headers: list[str], rows: list[list]):
    lines.append("| " + " | ".join(headers) + " |")
    lines.append("| " + " | ".join(["---"] * len(headers)) + " |")
    for row in rows:
        lines.append("| " + " | ".join(str(c) for c in row) + " |")
    lines.append("")


# ---------------------------------------------------------------------------
# Analysis functions
# ---------------------------------------------------------------------------

def section_file_overview(lines: list[str], files: dict):
    _section(lines, "File Overview")
    headers = ["File", "Rows", "Columns"]
    rows = []
    for label, df in files.items():
        if df is not None:
            rows.append([f"`{label}.parquet`", f"{len(df):,}", len(df.columns)])
        else:
            rows.append([f"`{label}.parquet`", "MISSING", "—"])
    _table(lines, headers, rows)


def section_column_inventory(lines: list[str], files: dict):
    _section(lines, "Column Inventory")
    for label, df in files.items():
        if df is None:
            continue
        _subsection(lines, label)
        lines.append("```")
        lines.append(", ".join(df.columns.tolist()))
        lines.append("```\n")


def section_date_ranges(lines: list[str], files: dict):
    _section(lines, "Date Ranges")
    ts_cols = ["timestamp", "date"]
    headers = ["File", "Date Column", "Min", "Max", "Span (days)"]
    rows = []
    for label, df in files.items():
        if df is None:
            continue
        col_found = next((c for c in ts_cols if c in df.columns), None)
        if col_found is None:
            rows.append([f"`{label}`", "—", "—", "—", "—"])
            continue
        col = pd.to_datetime(df[col_found], errors="coerce")
        mn, mx = col.min(), col.max()
        span = (mx - mn).days if pd.notna(mn) and pd.notna(mx) else "—"
        rows.append([f"`{label}`", col_found, str(mn)[:16], str(mx)[:16], span])
    _table(lines, headers, rows)


def section_technology_counts(lines: list[str], files: dict):
    _section(lines, "Technology Distribution")
    for label, df in files.items():
        if df is None or "technology" not in df.columns:
            continue
        _subsection(lines, label)
        counts = df["technology"].value_counts(dropna=False)
        total = len(df)
        headers = ["Technology", "Rows", "Share"]
        rows = [[tech, f"{cnt:,}", _pct(cnt, total)] for tech, cnt in counts.items()]
        _table(lines, headers, rows)


def section_health_status(lines: list[str], cell_daily: pd.DataFrame | None):
    _section(lines, "Cell Health Status Distribution")
    if cell_daily is None or "health_status" not in cell_daily.columns:
        lines.append("*`cell_daily_kpis.parquet` not available or missing `health_status` column.*\n")
        return

    counts = cell_daily["health_status"].value_counts(dropna=False)
    total = len(cell_daily)
    headers = ["Status", "Rows", "Share"]
    rows = [[s, f"{c:,}", _pct(c, total)] for s, c in counts.items()]
    _table(lines, headers, rows)

    if "technology" in cell_daily.columns:
        _subsection(lines, "Health Status by Technology")
        cross = (
            cell_daily.groupby(["technology", "health_status"], dropna=False)
            .size()
            .reset_index(name="count")
        )
        headers = ["Technology", "Status", "Count"]
        rows = [
            [r["technology"], r["health_status"], f"{r['count']:,}"]
            for _, r in cross.iterrows()
        ]
        _table(lines, headers, rows)


def section_worst_cells(lines: list[str], cell_daily: pd.DataFrame | None):
    _section(lines, "Top 20 Worst Cells by composite_health_score (Daily Average)")
    if cell_daily is None:
        lines.append("*`cell_daily_kpis.parquet` not available.*\n")
        return
    if "composite_health_score" not in cell_daily.columns:
        lines.append("*`composite_health_score` column not found.*\n")
        return

    key_cols = [c for c in ["technology", "site_name", "cell_name"] if c in cell_daily.columns]
    if not key_cols:
        lines.append("*No cell identity columns found.*\n")
        return

    avg = (
        cell_daily.groupby(key_cols, dropna=False)["composite_health_score"]
        .mean()
        .reset_index(name="avg_composite_health")
        .dropna(subset=["avg_composite_health"])
        .sort_values("avg_composite_health")
        .head(20)
    )

    headers = key_cols + ["Avg Health Score", "Status"]
    rows = []
    for _, r in avg.iterrows():
        score = r["avg_composite_health"]
        status = "Good" if score >= 70 else ("Watch" if score >= 45 else "Alert")
        row = [r[c] for c in key_cols] + [f"{score:.2f}", status]
        rows.append(row)
    _table(lines, headers, rows)


def section_most_congested(lines: list[str], cell_daily: pd.DataFrame | None):
    _section(lines, "Top 20 Most Congested Cells by congestion_score (Daily Average)")
    if cell_daily is None:
        lines.append("*`cell_daily_kpis.parquet` not available.*\n")
        return
    if "congestion_score" not in cell_daily.columns:
        lines.append("*`congestion_score` column not found.*\n")
        return

    key_cols = [c for c in ["technology", "site_name", "cell_name"] if c in cell_daily.columns]
    extra = [c for c in ["avg_prb_dl", "avg_active_users"] if c in cell_daily.columns]

    grp_cols = {
        "avg_congestion_score": ("congestion_score", "mean"),
    }
    for col in extra:
        grp_cols[f"avg_{col.removeprefix('avg_')}"] = (col, "mean")

    agg_dict = {out: pd.NamedAgg(column=src, aggfunc=fn) for out, (src, fn) in grp_cols.items()}
    avg = (
        cell_daily.groupby(key_cols, dropna=False)
        .agg(**agg_dict)
        .reset_index()
        .dropna(subset=["avg_congestion_score"])
        .sort_values("avg_congestion_score", ascending=False)
        .head(20)
    )

    disp_cols = ["avg_congestion_score"] + [c for c in avg.columns if c not in key_cols + ["avg_congestion_score"]]
    headers = key_cols + ["Avg Congestion", "Congestion Label"] + [c for c in disp_cols if c not in ["avg_congestion_score"]]
    rows = []
    for _, r in avg.iterrows():
        score = r["avg_congestion_score"]
        label = "High" if score >= 70 else ("Medium" if score >= 45 else "Low")
        base = [r[c] for c in key_cols] + [f"{score:.2f}", label]
        extras = [_fmt(r.get(c, float("nan"))) for c in disp_cols if c != "avg_congestion_score"]
        rows.append(base + extras)
    _table(lines, headers, rows)


def section_low_throughput(lines: list[str], cell_daily: pd.DataFrame | None):
    _section(lines, "Top 20 Low Throughput Cells by avg_dl_user_throughput_kbps (Daily Average)")
    if cell_daily is None:
        lines.append("*`cell_daily_kpis.parquet` not available.*\n")
        return
    if "avg_dl_user_throughput_kbps" not in cell_daily.columns:
        lines.append("*`avg_dl_user_throughput_kbps` column not found.*\n")
        return

    key_cols = [c for c in ["technology", "site_name", "cell_name"] if c in cell_daily.columns]
    avg = (
        cell_daily.groupby(key_cols, dropna=False)["avg_dl_user_throughput_kbps"]
        .mean()
        .reset_index(name="avg_dl_tput_kbps")
        .dropna(subset=["avg_dl_tput_kbps"])
        .sort_values("avg_dl_tput_kbps")
        .head(20)
    )

    headers = key_cols + ["Avg DL Throughput (kbps)", "Threshold"]
    rows = []
    for _, r in avg.iterrows():
        tp = r["avg_dl_tput_kbps"]
        tech = r.get("technology", "")
        threshold = "4G < 4,000" if tech == "4G" else "5G < 15,000" if tech == "5G" else "—"
        rows.append([r[c] for c in key_cols] + [f"{tp:,.0f}", threshold])
    _table(lines, headers, rows)


def section_alert_flags(lines: list[str], cell_daily: pd.DataFrame | None):
    _section(lines, "Alert Flag Summary")
    if cell_daily is None:
        lines.append("*`cell_daily_kpis.parquet` not available.*\n")
        return

    flag_cols = [
        ("high_congestion_flag",    "congestion_score >= 70"),
        ("severe_congestion_flag",  "avg_prb_dl >= 90%"),
        ("low_throughput_flag",     "4G < 4,000 kbps or 5G < 15,000 kbps"),
        ("high_drop_rate_flag",     "avg_drop_rate > 5%"),
        ("poor_quality_flag",       "avg_cqi < 7"),
        ("low_data_quality_flag",   "avg_data_quality_score < 50%"),
    ]

    total = len(cell_daily)
    headers = ["Flag", "Trigger Condition", "Triggered Rows", "Share"]
    rows = []
    for flag, condition in flag_cols:
        if flag not in cell_daily.columns:
            rows.append([f"`{flag}`", condition, "column missing", "—"])
            continue
        count = int(cell_daily[flag].sum()) if cell_daily[flag].dtype == bool else int((cell_daily[flag] == True).sum())
        rows.append([f"`{flag}`", condition, f"{count:,}", _pct(count, total)])
    _table(lines, headers, rows)

    # Per-technology breakdown
    if "technology" in cell_daily.columns:
        _subsection(lines, "Alert Flags by Technology")
        existing_flags = [f for f, _ in flag_cols if f in cell_daily.columns]
        if existing_flags:
            tech_rows = []
            for tech, grp in cell_daily.groupby("technology", dropna=False):
                for flag in existing_flags:
                    count = int(grp[flag].sum())
                    tech_rows.append([tech, f"`{flag}`", f"{count:,}", _pct(count, len(grp))])
            _table(lines, ["Technology", "Flag", "Count", "Share"], tech_rows)


def section_4g_vs_5g_daily(lines: list[str], tech_daily: pd.DataFrame | None):
    _section(lines, "4G vs 5G Daily Average KPIs")
    if tech_daily is None:
        lines.append("*`technology_daily_kpis.parquet` not available.*\n")
        return
    if "technology" not in tech_daily.columns:
        lines.append("*`technology` column not found.*\n")
        return

    kpi_cols = [
        ("avg_prb_dl",                 "Avg PRB DL (%)"),
        ("avg_active_users",           "Avg Active Users"),
        ("avg_dl_user_throughput_kbps","Avg DL Throughput (kbps)"),
        ("avg_ul_user_throughput_kbps","Avg UL Throughput (kbps)"),
        ("avg_cqi",                    "Avg CQI"),
        ("avg_drop_rate",              "Avg Drop Rate (%)"),
        ("avg_delay_ms",               "Avg Delay (ms)"),
        ("congestion_score",           "Avg Congestion Score"),
        ("user_experience_score",      "Avg UX Score"),
        ("efficiency_score",           "Avg Efficiency Score"),
        ("reliability_score",          "Avg Reliability Score"),
        ("composite_health_score",     "Avg Composite Health"),
        ("sum_total_traffic_gb",       "Total Traffic (GB)"),
    ]

    # Average across all days per technology
    avail = [(col, label) for col, label in kpi_cols if col in tech_daily.columns]
    agg_dict = {col: pd.NamedAgg(column=col, aggfunc="mean") for col, _ in avail}
    summary = tech_daily.groupby("technology", dropna=False).agg(**agg_dict).reset_index()

    techs = summary["technology"].tolist()
    headers = ["KPI"] + techs
    rows = []
    for col, label in avail:
        row = [label]
        for tech in techs:
            val = summary.loc[summary["technology"] == tech, col].values
            row.append(_fmt(val[0]) if len(val) > 0 else "N/A")
        rows.append(row)
    _table(lines, headers, rows)

    # Daily trend table (all dates)
    _subsection(lines, "Daily Trend — Composite Health Score")
    date_col = "date" if "date" in tech_daily.columns else None
    if date_col and "composite_health_score" in tech_daily.columns:
        pivot = (
            tech_daily[[date_col, "technology", "composite_health_score"]]
            .sort_values(date_col)
        )
        dates = sorted(pivot[date_col].dropna().unique())
        tech_list = sorted(pivot["technology"].dropna().unique())
        headers = ["Date"] + list(tech_list)
        rows = []
        for d in dates:
            day = pivot[pivot[date_col] == d]
            row = [str(d)[:10]]
            for t in tech_list:
                val = day.loc[day["technology"] == t, "composite_health_score"].values
                row.append(_fmt(val[0]) if len(val) > 0 else "N/A")
            rows.append(row)
        _table(lines, headers, rows)
    else:
        lines.append("*Date or composite_health_score column not available for trend table.*\n")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def parse_args():
    parser = argparse.ArgumentParser(
        description="Inspect KPI aggregate Parquet files and produce a report."
    )
    parser.add_argument(
        "--aggregates-dir",
        default="Data/aggregates",
        help="Directory containing the aggregate Parquet files",
    )
    return parser.parse_args()


def main():
    args = parse_args()
    agg_dir = Path(args.aggregates_dir)

    if not agg_dir.exists():
        print(f"ERROR: aggregates directory not found: {agg_dir}", file=sys.stderr)
        raise SystemExit(1)

    print(f"\nInspecting aggregates in: {agg_dir}")
    print("-" * 60)

    # Load files
    files = {
        "cell_hourly_kpis":     _load(agg_dir / "cell_hourly_kpis.parquet",     "cell_hourly_kpis"),
        "cell_daily_kpis":      _load(agg_dir / "cell_daily_kpis.parquet",      "cell_daily_kpis"),
        "site_hourly_kpis":     _load(agg_dir / "site_hourly_kpis.parquet",     "site_hourly_kpis"),
        "site_daily_kpis":      _load(agg_dir / "site_daily_kpis.parquet",      "site_daily_kpis"),
        "technology_hourly_kpis": _load(agg_dir / "technology_hourly_kpis.parquet", "technology_hourly_kpis"),
        "technology_daily_kpis":  _load(agg_dir / "technology_daily_kpis.parquet",  "technology_daily_kpis"),
        "latest_cell_snapshot": _load(agg_dir / "latest_cell_snapshot.parquet", "latest_cell_snapshot"),
    }
    print("-" * 60)

    cell_daily = files.get("cell_daily_kpis")
    tech_daily = files.get("technology_daily_kpis")

    # Build report
    lines: list[str] = [
        "# KPI Aggregate Inspection Report\n",
        f"*Generated: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}*\n",
        f"*Source directory: `{agg_dir}`*\n",
        "---\n",
    ]

    section_file_overview(lines, files)
    section_date_ranges(lines, files)
    section_technology_counts(lines, files)
    section_health_status(lines, cell_daily)
    section_worst_cells(lines, cell_daily)
    section_most_congested(lines, cell_daily)
    section_low_throughput(lines, cell_daily)
    section_alert_flags(lines, cell_daily)
    section_4g_vs_5g_daily(lines, tech_daily)
    section_column_inventory(lines, files)

    report_text = "\n".join(lines)

    # Print to console
    print("\n" + report_text)

    # Save to file
    out_path = agg_dir / "aggregate_inspection_report.md"
    out_path.write_text(report_text, encoding="utf-8")
    print(f"\nReport saved to: {out_path}")


if __name__ == "__main__":
    main()
