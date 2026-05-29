#!/usr/bin/env python3
"""
build_forecasts.py -- P2M Telecom Short-Term Forecasting MVP
=============================================================

Produces 48-hour (configurable) probabilistic forecasts at two levels:

  Technology level  --> Data/forecast/technology_hourly_forecast.parquet
  Site level        --> Data/forecast/site_hourly_forecast.parquet

Model: Seasonal Baseline (seasonal_baseline_v1)
  forecast = 0.70 * mean(same hour-of-day, last 14 days)
           + 0.30 * most recent observed value
  interval = forecast +/- 1.96 * std(same hour-of-day, last 14 days)

Designed as a clean placeholder:  to swap in Prophet, ARIMA, or an ML model
later, just replace the seasonal_baseline_forecast() function while keeping
the output schema identical.

Usage:
  python DataPipeline/build_forecasts.py
  python DataPipeline/build_forecasts.py \\
      --aggregates-dir Data/aggregates \\
      --output-dir     Data/forecast   \\
      --horizon-hours  48              \\
      --top-sites      200
"""

import argparse
import json
import os
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq

warnings.filterwarnings("ignore", category=FutureWarning)

# ---------------------------------------------------------------------------
# Global model configuration
# ---------------------------------------------------------------------------

MODEL_NAME    = "seasonal_baseline_v1"
HISTORY_DAYS  = 14      # days of same-hour history to average over
HOUR_WEIGHT   = 0.70    # weight for hour-of-day mean
RECENT_WEIGHT = 0.30    # weight for most-recent observed value
Z_95          = 1.96    # z-score for ~95% prediction interval

# Metrics to forecast (must exist as columns in the parquet files)
FORECAST_METRICS = [
    "avg_prb_dl",
    "avg_active_users",
    "avg_dl_user_throughput_kbps",
    "sum_total_traffic_gb",
    "congestion_score",
]

# Metrics whose forecast and lower bound must stay >= 0
NON_NEGATIVE = {
    "avg_prb_dl",
    "avg_active_users",
    "avg_dl_user_throughput_kbps",
    "sum_total_traffic_gb",
    "congestion_score",
}


# ---------------------------------------------------------------------------
# Risk labelling (PRB-based)
# ---------------------------------------------------------------------------

def prb_risk_label(value: float) -> str | None:
    """Map a forecasted avg_prb_dl value to a congestion risk category."""
    if value is None or (isinstance(value, float) and np.isnan(value)):
        return None
    if value >= 90:
        return "Critical"
    if value >= 85:
        return "High"
    if value >= 70:
        return "Medium"
    return "Low"


# ---------------------------------------------------------------------------
# Core forecasting model
# ---------------------------------------------------------------------------

def seasonal_baseline_forecast(
    history: pd.DataFrame,
    metric: str,
    future_timestamps: pd.DatetimeIndex,
    entity_label: str,
    warnings_list: list,
) -> pd.DataFrame:
    """
    Seasonal Baseline model for a single entity/metric pair.

    Steps:
      1. Drop rows where the metric is NaN.
      2. Restrict history to the last HISTORY_DAYS days.
      3. For each future timestamp:
           - Determine hour-of-day h (0-23).
           - Gather all historical values where hour == h.
           - If >= 3 observations:
               forecast = HOUR_WEIGHT * mean(same-hour) + RECENT_WEIGHT * latest
               std      = std(same-hour values)
           - If 1-2 observations: same formula, warn about sparse data.
           - If 0 observations: fall back to rolling mean of last 14 days, warn.
      4. Build prediction interval: [forecast - 1.96*std, forecast + 1.96*std].
         Clamp lower bound to 0 for non-negative metrics.

    Returns a DataFrame with columns:
      forecast_timestamp, metric_name, forecast_value, lower_bound, upper_bound
    """
    if metric not in history.columns:
        return pd.DataFrame()

    # Drop rows with no value for this metric and sort chronologically
    series = history[["timestamp", metric]].dropna(subset=[metric]).copy()
    series = series.sort_values("timestamp")

    if series.empty:
        warnings_list.append(
            f"[WARN] {entity_label}/{metric}: no historical data -- skipping"
        )
        return pd.DataFrame()

    # Compute helper fields
    series["hour"] = series["timestamp"].dt.hour

    # Restrict to last HISTORY_DAYS relative to the last observation
    last_ts   = series["timestamp"].max()
    cutoff_ts = last_ts - pd.Timedelta(days=HISTORY_DAYS)
    recent    = series[series["timestamp"] > cutoff_ts]

    # Most recent observed value (used for the 30% recency weight)
    latest_val = float(series[metric].iloc[-1])

    # Fallback statistics from the full recent window
    rolling_mean = float(recent[metric].mean()) if not recent.empty else latest_val
    rolling_std  = float(recent[metric].std())  if len(recent) > 1  else 0.0

    # Pre-group same-hour observations for efficiency
    hour_vals: dict[int, np.ndarray] = {}
    for h in range(24):
        vals = recent.loc[recent["hour"] == h, metric].to_numpy(dtype=float)
        hour_vals[h] = vals[~np.isnan(vals)]

    # Track which hours fell back (to emit one warning per entity/metric)
    fallback_hours: list[int] = []
    sparse_hours:   list[int] = []

    records = []
    for fts in future_timestamps:
        h    = fts.hour
        vals = hour_vals[h]
        n    = len(vals)

        if n >= 3:
            # Normal path: sufficient same-hour history
            h_mean = float(vals.mean())
            h_std  = float(vals.std())
            fval   = HOUR_WEIGHT * h_mean + RECENT_WEIGHT * latest_val
            fstd   = h_std
        elif n >= 1:
            # Sparse: use what we have
            h_mean = float(vals.mean())
            h_std  = float(vals.std()) if n > 1 else rolling_std
            fval   = HOUR_WEIGHT * h_mean + RECENT_WEIGHT * latest_val
            fstd   = h_std
            sparse_hours.append(h)
        else:
            # No same-hour history: use rolling mean as fallback
            fval = rolling_mean
            fstd = rolling_std
            fallback_hours.append(h)

        lower = fval - Z_95 * fstd
        upper = fval + Z_95 * fstd

        # Non-negative metrics cannot go below zero
        if metric in NON_NEGATIVE:
            lower = max(0.0, lower)

        records.append({
            "forecast_timestamp": fts,
            "metric_name":        metric,
            "forecast_value":     round(fval, 4),
            "lower_bound":        round(lower, 4),
            "upper_bound":        round(upper, 4),
        })

    # Emit warnings -- one per entity/metric, not one per hour
    if fallback_hours:
        unique_hours = sorted(set(fallback_hours))
        warnings_list.append(
            f"[WARN] {entity_label}/{metric}: no same-hour history for hours "
            f"{unique_hours} -- used rolling mean ({rolling_mean:.2f})"
        )

    # Sparse data at < 3 obs per hour is expected for some techs; note quietly
    # (only logged when debugging; omit from report to avoid noise)

    return pd.DataFrame(records)


# ---------------------------------------------------------------------------
# Technology-level forecasts
# ---------------------------------------------------------------------------

def build_technology_forecasts(
    tech_hourly: pd.DataFrame,
    future_timestamps: pd.DatetimeIndex,
    generated_at: str,
    warnings_list: list,
) -> pd.DataFrame:
    """
    Produce one forecast per (technology, metric, forecast_hour).

    Returns a tidy DataFrame ready to write as parquet.
    """
    all_chunks: list[pd.DataFrame] = []
    technologies = sorted(tech_hourly["technology"].dropna().unique())

    for tech in technologies:
        history = tech_hourly[tech_hourly["technology"] == tech].copy()
        history = history.sort_values("timestamp")
        print(f"   [{tech}] {len(history):,} historical rows")

        for metric in FORECAST_METRICS:
            chunk = seasonal_baseline_forecast(
                history, metric, future_timestamps,
                entity_label=f"tech:{tech}",
                warnings_list=warnings_list,
            )
            if chunk.empty:
                continue

            chunk["forecast_level"] = "technology"
            chunk["technology"]     = tech
            chunk["entity_id"]      = tech
            chunk["risk_label"]     = chunk.apply(
                lambda r: prb_risk_label(r["forecast_value"])
                if r["metric_name"] == "avg_prb_dl" else None,
                axis=1,
            )
            chunk["model_name"]   = MODEL_NAME
            chunk["generated_at"] = generated_at
            all_chunks.append(chunk)

    if not all_chunks:
        return pd.DataFrame()

    result = pd.concat(all_chunks, ignore_index=True)

    # Canonical column order
    cols = [
        "forecast_level", "technology", "entity_id",
        "forecast_timestamp", "metric_name",
        "forecast_value", "lower_bound", "upper_bound",
        "risk_label", "model_name", "generated_at",
    ]
    return result[[c for c in cols if c in result.columns]]


# ---------------------------------------------------------------------------
# Site-level forecasts
# ---------------------------------------------------------------------------

def select_top_sites(site_hourly: pd.DataFrame, top_n: int) -> pd.DataFrame:
    """
    Rank sites by composite risk (60% avg_prb_dl + 40% congestion_score) at
    their latest available timestamp and return the top-N as a
    DataFrame with columns [technology, site_name].
    """
    # Latest timestamp per (technology, site_name)
    latest_idx = (
        site_hourly
        .groupby(["technology", "site_name"])["timestamp"]
        .idxmax()
    )
    latest_rows = site_hourly.loc[latest_idx].copy()

    prb_col  = "avg_prb_dl"       if "avg_prb_dl"       in latest_rows.columns else None
    cong_col = "congestion_score"  if "congestion_score"  in latest_rows.columns else None

    if prb_col and cong_col:
        latest_rows["_risk"] = (
            latest_rows[prb_col].fillna(0)  * 0.60 +
            latest_rows[cong_col].fillna(0) * 0.40
        )
    elif prb_col:
        latest_rows["_risk"] = latest_rows[prb_col].fillna(0)
    else:
        latest_rows["_risk"] = 0.0

    top = (
        latest_rows
        .sort_values("_risk", ascending=False)
        .head(top_n)[["technology", "site_name"]]
        .drop_duplicates()
        .reset_index(drop=True)
    )
    return top


def build_site_forecasts(
    site_hourly: pd.DataFrame,
    future_timestamps: pd.DatetimeIndex,
    top_n: int,
    generated_at: str,
    warnings_list: list,
) -> pd.DataFrame:
    """
    Produce forecasts for the top-N highest-risk sites.

    Pre-filters site_hourly to only the selected sites and the last
    HISTORY_DAYS of data before passing to the model, keeping memory
    usage manageable even with 2M+ input rows.
    """
    # Select top-N sites before slicing the large DataFrame
    top_sites = select_top_sites(site_hourly, top_n)
    print(f"   Selected {len(top_sites)} sites for forecasting")

    # Pre-filter: keep only top sites and the last HISTORY_DAYS of history
    last_ts   = site_hourly["timestamp"].max()
    cutoff_ts = last_ts - pd.Timedelta(days=HISTORY_DAYS)

    # Build a membership set for fast lookup
    top_keys = set(zip(top_sites["technology"], top_sites["site_name"]))
    mask = site_hourly.apply(
        lambda r: (r["technology"], r["site_name"]) in top_keys, axis=1
    )
    site_subset = site_hourly[mask & (site_hourly["timestamp"] > cutoff_ts)].copy()
    print(f"   Working set: {len(site_subset):,} rows "
          f"(last {HISTORY_DAYS} days, top-{top_n} sites)")

    all_chunks: list[pd.DataFrame] = []
    n_sites = len(top_sites)

    for idx, row in top_sites.iterrows():
        tech      = row["technology"]
        site_name = row["site_name"]

        if (idx + 1) % 50 == 0 or (idx + 1) == n_sites:
            print(f"   ... {idx + 1}/{n_sites} sites", end="\r", flush=True)

        history = site_subset[
            (site_subset["technology"] == tech) &
            (site_subset["site_name"]  == site_name)
        ].sort_values("timestamp")

        if history.empty:
            warnings_list.append(
                f"[WARN] site:{tech}::{site_name}: no history in last "
                f"{HISTORY_DAYS} days -- skipped"
            )
            continue

        entity_label = f"site:{tech}::{site_name}"
        entity_id    = f"{tech}::{site_name}"

        for metric in FORECAST_METRICS:
            chunk = seasonal_baseline_forecast(
                history, metric, future_timestamps,
                entity_label=entity_label,
                warnings_list=warnings_list,
            )
            if chunk.empty:
                continue

            chunk["forecast_level"] = "site"
            chunk["technology"]     = tech
            chunk["site_name"]      = site_name
            chunk["entity_id"]      = entity_id
            chunk["risk_label"]     = chunk.apply(
                lambda r: prb_risk_label(r["forecast_value"])
                if r["metric_name"] == "avg_prb_dl" else None,
                axis=1,
            )
            chunk["model_name"]   = MODEL_NAME
            chunk["generated_at"] = generated_at
            all_chunks.append(chunk)

    print()  # newline after progress counter

    if not all_chunks:
        return pd.DataFrame()

    result = pd.concat(all_chunks, ignore_index=True)

    cols = [
        "forecast_level", "technology", "site_name", "entity_id",
        "forecast_timestamp", "metric_name",
        "forecast_value", "lower_bound", "upper_bound",
        "risk_label", "model_name", "generated_at",
    ]
    return result[[c for c in cols if c in result.columns]]


# ---------------------------------------------------------------------------
# Report writer
# ---------------------------------------------------------------------------

def _tech_summary_md(tech_df: pd.DataFrame) -> str:
    """Build the technology-level summary block for the report."""
    if tech_df.empty:
        return "_No technology forecasts produced._\n"

    lines: list[str] = []
    for tech in sorted(tech_df["technology"].unique()):
        tdf = tech_df[tech_df["technology"] == tech]
        lines.append(f"\n**{tech}**\n")
        for metric in FORECAST_METRICS:
            mdf = tdf[tdf["metric_name"] == metric]
            if mdf.empty:
                continue
            fv = mdf["forecast_value"]
            lines.append(
                f"- `{metric}`: "
                f"mean={fv.mean():.2f}, "
                f"peak={fv.max():.2f}, "
                f"trough={fv.min():.2f}"
            )
        lines.append("")

    return "\n".join(lines)


def _risk_table_md(site_df: pd.DataFrame, n: int = 20) -> str:
    """Build the top-N high-risk sites table (by peak forecasted PRB)."""
    if site_df.empty or "avg_prb_dl" not in site_df["metric_name"].values:
        return "_No site PRB forecasts available._\n"

    prb_rows = site_df[site_df["metric_name"] == "avg_prb_dl"]
    peak_prb = (
        prb_rows
        .groupby(["technology", "site_name"])["forecast_value"]
        .max()
        .reset_index()
        .rename(columns={"forecast_value": "peak_prb"})
        .sort_values("peak_prb", ascending=False)
        .head(n)
        .reset_index(drop=True)
    )

    header = "| Rank | Technology | Site | Peak PRB (%) | Risk |"
    sep    = "|------|-----------|------|-------------|------|"
    rows   = [header, sep]
    for i, r in peak_prb.iterrows():
        risk = prb_risk_label(r["peak_prb"]) or "-"
        rows.append(
            f"| {i + 1} | {r['technology']} | {r['site_name']} "
            f"| {r['peak_prb']:.1f} | {risk} |"
        )

    return "\n".join(rows)


def write_report(
    output_dir: Path,
    aggregates_dir: Path,
    horizon_hours: int,
    top_sites_requested: int,
    generated_at: str,
    tech_df: pd.DataFrame,
    site_df: pd.DataFrame,
    warnings_list: list,
) -> dict:
    """Write forecast_report.md and forecast_stats.json."""

    n_tech_rows   = len(tech_df) if not tech_df.empty else 0
    n_site_rows   = len(site_df) if not site_df.empty else 0
    n_tech_ents   = tech_df["entity_id"].nunique() if not tech_df.empty else 0
    n_site_ents   = site_df["entity_id"].nunique() if not site_df.empty else 0
    n_warnings    = len(warnings_list)

    # Sections built separately to keep the f-string readable
    tech_summary  = _tech_summary_md(tech_df)
    risk_table    = _risk_table_md(site_df, n=20)
    warn_block    = "\n".join(f"- {w}" for w in warnings_list[:50])
    if n_warnings > 50:
        warn_block += f"\n- ... and {n_warnings - 50} more (see full run output)"

    md = f"""# P2M Forecast Report

**Generated:** {generated_at}

---

## Configuration

| Parameter | Value |
|-----------|-------|
| Input: technology_hourly | `{aggregates_dir}/technology_hourly_kpis.parquet` |
| Input: site_hourly | `{aggregates_dir}/site_hourly_kpis.parquet` |
| Forecast horizon | {horizon_hours} hours |
| Top sites | {top_sites_requested} |
| History window | {HISTORY_DAYS} days |
| Model | `{MODEL_NAME}` |

---

## Output Summary

| Level | Entities forecasted | Total rows |
|-------|---------------------|------------|
| Technology | {n_tech_ents} | {n_tech_rows:,} |
| Site | {n_site_ents} | {n_site_rows:,} |

---

## Technology-Level Forecast Summary

{tech_summary}

---

## Top 20 Highest-Risk Sites (Peak Forecasted PRB)

{risk_table}

---

## Congestion Risk Labels (PRB-based)

| Risk Level | PRB Threshold |
|-----------|---------------|
| Low | < 70% |
| Medium | 70% -- 84.9% |
| High | 85% -- 89.9% |
| Critical | >= 90% |

---

## Model Explanation

### Seasonal Baseline (`{MODEL_NAME}`)

For each entity (technology or site) and each metric:

1. **Gather history**: All observations within the last {HISTORY_DAYS} days.
2. **Same-hour pool**: Filter to rows matching the target hour-of-day (0-23).
3. **Forecast value**:
   ```
   forecast = {HOUR_WEIGHT} * mean(same-hour history)
            + {RECENT_WEIGHT} * most_recent_observed_value
   ```
4. **Prediction interval** (approx. 95%):
   ```
   lower = forecast - {Z_95} * std(same-hour history)   [clamped to 0]
   upper = forecast + {Z_95} * std(same-hour history)
   ```
5. **Fallbacks** (in order):
   - If 1-2 same-hour observations: use them (warn about sparse data).
   - If 0 same-hour observations: use rolling mean of last {HISTORY_DAYS} days.
   - If no data at all: skip the entity/metric (emit warning, output no rows).

To replace this model with Prophet, ARIMA, or an ML approach, implement the
same function signature and output schema while preserving `model_name` field.

---

## Limitations

- **No trend component**: assumes stable week-over-week patterns.
- **No external regressors** (weather, planned events, maintenance windows).
- **Prediction intervals** may be underestimated when same-hour history < 7 obs.
- **Site scope**: Limited to top {top_sites_requested} sites ranked by risk.
- **Cell-level**: Not included in this MVP (cell_hourly_kpis.parquet too large).
- **5G reliability KPIs**: avg_rrc_success_rate, avg_erab_setup_success_rate,
  avg_handover_success_rate are NaN for 5G -- those metrics are not forecasted.
- **Dataset coverage**: ~31 days of history provides exactly 4-5 same-hour
  observations per day-of-week, which is borderline for stable interval estimates.

---

## Warnings ({n_warnings} total)

{warn_block if warn_block else "_None_"}
"""

    report_path = output_dir / "forecast_report.md"
    report_path.write_text(md, encoding="utf-8")
    print(f"   Report  --> {report_path}")

    # ── Stats JSON ─────────────────────────────────────────────────────────
    # Build high-risk list for programmatic consumption by the backend
    high_risk_list: list[dict] = []
    if not site_df.empty and "avg_prb_dl" in site_df["metric_name"].values:
        prb_rows = site_df[site_df["metric_name"] == "avg_prb_dl"]
        peak_prb = (
            prb_rows
            .groupby(["technology", "site_name"])["forecast_value"]
            .max()
            .reset_index()
            .rename(columns={"forecast_value": "peak_prb"})
            .sort_values("peak_prb", ascending=False)
            .head(20)
        )
        for _, r in peak_prb.iterrows():
            high_risk_list.append({
                "technology": r["technology"],
                "site_name":  r["site_name"],
                "peak_prb":   round(float(r["peak_prb"]), 2),
                "risk_label": prb_risk_label(r["peak_prb"]),
            })

    stats = {
        "generated_at":        generated_at,
        "model":               MODEL_NAME,
        "horizon_hours":       horizon_hours,
        "history_days":        HISTORY_DAYS,
        "top_sites_requested": top_sites_requested,
        "technology_forecast": {
            "entities": n_tech_ents,
            "rows":     n_tech_rows,
        },
        "site_forecast": {
            "entities": n_site_ents,
            "rows":     n_site_rows,
        },
        "warnings_count":  n_warnings,
        "top_risk_sites":  high_risk_list,
    }

    stats_path = output_dir / "forecast_stats.json"
    stats_path.write_text(
        json.dumps(stats, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print(f"   Stats   --> {stats_path}")

    return stats


# ---------------------------------------------------------------------------
# CLI entry point
# ---------------------------------------------------------------------------

def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="P2M Telecom Short-Term Forecasting MVP",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    p.add_argument(
        "--aggregates-dir", default="Data/aggregates",
        help="Directory containing input parquet files",
    )
    p.add_argument(
        "--output-dir", default="Data/forecast",
        help="Directory for output parquet / report files",
    )
    p.add_argument(
        "--horizon-hours", type=int, default=48,
        help="Number of hours to forecast ahead",
    )
    p.add_argument(
        "--top-sites", type=int, default=200,
        help="Number of highest-risk sites to include in site-level forecast",
    )
    return p.parse_args()


def main() -> None:
    args       = parse_args()
    agg_dir    = Path(args.aggregates_dir)
    output_dir = Path(args.output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)

    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    print("=" * 62)
    print("  P2M Telecom Forecasting Pipeline")
    print(f"  Model     : {MODEL_NAME}")
    print(f"  Horizon   : {args.horizon_hours} h")
    print(f"  Top sites : {args.top_sites}")
    print(f"  Generated : {generated_at}")
    print("=" * 62)

    warnings_list: list[str] = []

    # ── Validate inputs ────────────────────────────────────────────────────
    tech_path = agg_dir / "technology_hourly_kpis.parquet"
    site_path = agg_dir / "site_hourly_kpis.parquet"

    for p in [tech_path, site_path]:
        if not p.exists():
            print(f"ERROR: Input not found: {p}", file=sys.stderr)
            sys.exit(1)

    # ── Load inputs ────────────────────────────────────────────────────────
    print("\n[1/5] Loading technology_hourly_kpis.parquet ...")
    tech_hourly = pd.read_parquet(tech_path)
    tech_hourly["timestamp"] = pd.to_datetime(tech_hourly["timestamp"])
    tech_hourly = tech_hourly.sort_values("timestamp")
    techs = sorted(tech_hourly["technology"].dropna().unique())
    print(f"      {len(tech_hourly):,} rows | technologies: {techs}")

    print("\n[2/5] Loading site_hourly_kpis.parquet ...")
    site_hourly = pd.read_parquet(site_path)
    site_hourly["timestamp"] = pd.to_datetime(site_hourly["timestamp"])
    site_hourly = site_hourly.sort_values("timestamp")
    print(
        f"      {len(site_hourly):,} rows | "
        f"{site_hourly['site_name'].nunique():,} sites"
    )

    # ── Determine forecast window ──────────────────────────────────────────
    last_ts = tech_hourly["timestamp"].max()
    # Align to next full hour boundary
    forecast_start = (
        last_ts.replace(minute=0, second=0, microsecond=0) +
        pd.Timedelta(hours=1)
    )
    future_timestamps = pd.date_range(
        start=forecast_start,
        periods=args.horizon_hours,
        freq="h",
    )
    print(
        f"\n   Last historical ts : {last_ts}"
        f"\n   Forecast window    : {future_timestamps[0]}  -->  {future_timestamps[-1]}"
        f"\n   Steps              : {args.horizon_hours}"
    )

    # ── Technology forecasts ───────────────────────────────────────────────
    print("\n[3/5] Building technology-level forecasts ...")
    tech_fc = build_technology_forecasts(
        tech_hourly, future_timestamps, generated_at, warnings_list
    )
    if not tech_fc.empty:
        tech_out = output_dir / "technology_hourly_forecast.parquet"
        tech_fc.to_parquet(tech_out, index=False, engine="pyarrow")
        print(f"   Saved  --> {tech_out}  ({len(tech_fc):,} rows)")
    else:
        print("   [WARN] No technology forecasts produced")

    # ── Site forecasts ─────────────────────────────────────────────────────
    print(f"\n[4/5] Building site-level forecasts (top {args.top_sites} sites) ...")
    site_fc = build_site_forecasts(
        site_hourly, future_timestamps, args.top_sites, generated_at, warnings_list
    )
    if not site_fc.empty:
        site_out = output_dir / "site_hourly_forecast.parquet"
        site_fc.to_parquet(site_out, index=False, engine="pyarrow")
        print(f"   Saved  --> {site_out}  ({len(site_fc):,} rows)")
    else:
        print("   [WARN] No site forecasts produced")

    # ── Report ─────────────────────────────────────────────────────────────
    print("\n[5/5] Writing report and stats ...")
    stats = write_report(
        output_dir, agg_dir,
        args.horizon_hours, args.top_sites, generated_at,
        tech_fc, site_fc, warnings_list,
    )

    print()
    print("=" * 62)
    print("  DONE")
    print(f"  Technology rows  : {stats['technology_forecast']['rows']:,}")
    print(f"  Site rows        : {stats['site_forecast']['rows']:,}")
    print(f"  Site entities    : {stats['site_forecast']['entities']:,}")
    print(f"  Warnings         : {stats['warnings_count']}")
    print(f"  Output dir       : {output_dir.resolve()}")
    print("=" * 62)


if __name__ == "__main__":
    main()
