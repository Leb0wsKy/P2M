"""
Radio Network KPI Derivation Functions
========================================
Derived KPIs from raw LTE/4G performance counters.

Raw inputs used:
    - l_traffic_activeuser_dl_avg         : Average active DL users
    - ft_physical_resource_blocks_load_dl : PRB utilization (%) [0–100]
    - ft_ave_4g_lte_dl_user_thrput_...    : Avg DL user throughput (kbps)
    - ft_4g_lte_average_reported_cqi      : Average CQI [0–15]
    - ot_average_ta                       : Average Timing Advance [TA units]
    - referencesignalpwr                  : Reference Signal Power (dBm)

Each function accepts either scalar values or a pandas Series/array.
A final function computes the composite cell health score from all 4 KPIs.
"""

import numpy as np
import pandas as pd
from typing import Union

# ---------------------------------------------------------------------------
# Type alias
# ---------------------------------------------------------------------------
Numeric = Union[float, int, np.ndarray, "pd.Series"]


# ---------------------------------------------------------------------------
# Constants & thresholds  (tune to your operator's baselines)
# ---------------------------------------------------------------------------

# Congestion Risk
PRB_WEIGHT = 0.70          # PRB load carries most of the congestion signal
USER_WEIGHT = 0.30         # Active user count adds saturation context
PRB_USER_NORM_REF = 200    # Reference max active users for normalization

# User Experience Index (UEI)
CQI_MAX = 15               # CQI scale upper bound (3GPP)
THRPUT_NORM_REF_KBPS = 75_000  # Reference "excellent" DL throughput (kbps)
                                # Adjust to your cell type / band

# Coverage Quality
TA_TO_METERS = 78.12       # 1 TA unit ≈ 78.12 m  (LTE Ts * c / 2)
TA_NEAR_M   = 500          # 0–500 m   → near zone
TA_MID_M    = 2_000        # 500–2000 m → mid zone
                            # >2000 m   → far zone
RSRP_EXCELLENT = -70       # dBm: excellent coverage
RSRP_GOOD      = -85       # dBm: good
RSRP_FAIR      = -95       # dBm: fair
RSRP_POOR      = -110      # dBm: poor (below = very poor)

# Cell Efficiency (spectral ratio)
EFFICIENCY_NORM_REF = 500  # kbps per 1% PRB: reference "excellent" ratio

# Composite weights (must sum to 1.0)
COMPOSITE_WEIGHTS = {
    "congestion_risk":   0.40,
    "user_experience":   0.30,
    "coverage_quality":  0.20,
    "cell_efficiency":   0.10,
}

# Status thresholds on composite HEALTH score (higher = healthier)
STATUS_GOOD  = 70   # score >= 70 → Good
STATUS_WATCH = 45   # score >= 45 → Watch  |  < 45 → Alert


# ---------------------------------------------------------------------------
# Helper utilities
# ---------------------------------------------------------------------------

def _clip_normalize(value: Numeric, low: float, high: float) -> Numeric:
    """
    Linearly normalize `value` from [low, high] to [0, 1], clipped at bounds.
    Works on scalars, numpy arrays, and pandas Series.
    """
    normed = (value - low) / (high - low)
    if isinstance(normed, pd.Series):
        return normed.clip(0.0, 1.0)
    return float(np.clip(normed, 0.0, 1.0))


def _to_100(value: Numeric) -> Numeric:
    """Scale a [0, 1] normalized value to [0, 100]."""
    return value * 100


# ---------------------------------------------------------------------------
# KPI 1 — Congestion Risk Score
# ---------------------------------------------------------------------------

def congestion_risk_score(
    prb_load_pct: Numeric,
    active_users_dl: Numeric,
    prb_weight: float = PRB_WEIGHT,
    user_weight: float = USER_WEIGHT,
    user_norm_ref: float = PRB_USER_NORM_REF,
) -> Numeric:
    """
    Compute the Congestion Risk Score [0–100].

    A high score signals the cell is approaching or exceeding capacity.

    Formula:
        score = (prb_weight × PRB%) + (user_weight × normalize(active_users))
        Both components are clipped to [0, 1] before weighting.

    Args:
        prb_load_pct    : ft_physical_resource_blocks_load_dl  [0–100 %]
        active_users_dl : l_traffic_activeuser_dl_avg
        prb_weight      : Weight for PRB component (default 0.70)
        user_weight     : Weight for active-user component (default 0.30)
        user_norm_ref   : Max reference active users for normalization

    Returns:
        Congestion Risk Score in [0, 100].
        Thresholds:  < 45 → Low  |  45–70 → Medium  |  > 70 → High (alert)

    Network engineering interpretation:
        PRB load is the primary saturation signal. Active users add context —
        a cell with 90 % PRB but only 2 users is saturated by a data hog,
        while 90 % PRB with 150 users means genuine congestion.
    """
    prb_norm  = _clip_normalize(prb_load_pct, 0.0, 100.0)
    user_norm = _clip_normalize(active_users_dl, 0.0, user_norm_ref)
    raw = prb_weight * prb_norm + user_weight * user_norm
    return _to_100(raw)


def congestion_label(score: Numeric) -> Union[str, "pd.Series"]:
    """
    Map a congestion risk score to a human-readable label.

    Returns: 'Low' | 'Medium' | 'High'
    """
    if isinstance(score, pd.Series):
        return pd.cut(
            score,
            bins=[-np.inf, 45, 70, np.inf],
            labels=["Low", "Medium", "High"],
        )
    if score >= 70:
        return "High"
    if score >= 45:
        return "Medium"
    return "Low"


# ---------------------------------------------------------------------------
# KPI 2 — User Experience Index (UEI)
# ---------------------------------------------------------------------------

def user_experience_index(
    cqi: Numeric,
    dl_throughput_kbps: Numeric,
    cqi_weight: float = 0.50,
    thrput_weight: float = 0.50,
    thrput_norm_ref: float = THRPUT_NORM_REF_KBPS,
) -> Numeric:
    """
    Compute the User Experience Index (UEI) [0–100].

    A high score means users are experiencing good radio conditions AND
    achieving adequate throughput. A low score despite high throughput may
    indicate that a few users are pulling averages up while most are in bad RF.

    Formula:
        cqi_norm    = CQI / 15              (CQI is already [0–15])
        thrput_norm = clip(DL_kbps / ref, 0, 1)
        UEI         = (cqi_weight × cqi_norm + thrput_weight × thrput_norm) × 100

    Args:
        cqi                 : ft_4g_lte_average_reported_cqi  [0–15]
        dl_throughput_kbps  : ft_ave_4g_lte_dl_user_thrput…   [kbps]
        cqi_weight          : Weight for CQI component (default 0.50)
        thrput_weight       : Weight for throughput component (default 0.50)
        thrput_norm_ref     : Reference "excellent" throughput in kbps

    Returns:
        UEI in [0, 100].
        Thresholds:  > 70 → Good  |  45–70 → Fair  |  < 45 → Poor

    Network engineering interpretation:
        CQI maps directly to modulation scheme:
            0–6  → QPSK       (noise-limited, poor spectral efficiency)
            7–9  → 16-QAM     (acceptable)
            10–15 → 64/256-QAM (excellent, high spectral efficiency)
        Combining CQI with actual throughput catches overloaded cells where
        RF is fine but throughput is throttled by congestion.
    """
    cqi_norm    = _clip_normalize(cqi, 0.0, float(CQI_MAX))
    thrput_norm = _clip_normalize(dl_throughput_kbps, 0.0, thrput_norm_ref)
    raw = cqi_weight * cqi_norm + thrput_weight * thrput_norm
    return _to_100(raw)


def cqi_modulation_class(cqi: Numeric) -> Union[str, "pd.Series"]:
    """
    Map average CQI to the dominant modulation scheme.

    Returns: 'QPSK' | '16QAM' | '64QAM+' | 'Invalid'
    """
    if isinstance(cqi, pd.Series):
        return pd.cut(
            cqi,
            bins=[-np.inf, 0, 6, 9, 15],
            labels=["Invalid", "QPSK", "16QAM", "64QAM+"],
        )
    cqi = float(cqi)
    if cqi < 0:
        return "Invalid"
    if cqi <= 6:
        return "QPSK"
    if cqi <= 9:
        return "16QAM"
    return "64QAM+"


# ---------------------------------------------------------------------------
# KPI 3 — Coverage Quality KPI
# ---------------------------------------------------------------------------

def ta_to_distance_m(avg_ta: Numeric) -> Numeric:
    """
    Convert average Timing Advance (TA units) to estimated UE distance in metres.

    Formula:  distance_m = TA × 78.12  (LTE: Ts = 1/30.72 MHz, c = 3×10^8 m/s)

    Args:
        avg_ta : ot_average_ta  [TA integer units, typically 0–1282 for LTE]

    Returns:
        Estimated average UE-to-cell distance in metres.
    """
    return avg_ta * TA_TO_METERS


def ta_distance_zone(avg_ta: Numeric) -> Union[str, "pd.Series"]:
    """
    Classify average TA into cell coverage zone.

    Returns: 'Near' (<500m) | 'Mid' (500–2000m) | 'Far' (>2000m)
    """
    dist = ta_to_distance_m(avg_ta)
    if isinstance(dist, pd.Series):
        return pd.cut(
            dist,
            bins=[-np.inf, TA_NEAR_M, TA_MID_M, np.inf],
            labels=["Near", "Mid", "Far"],
        )
    if dist <= TA_NEAR_M:
        return "Near"
    if dist <= TA_MID_M:
        return "Mid"
    return "Far"


def rsrp_coverage_score(reference_signal_pwr: Numeric) -> Numeric:
    """
    Map Reference Signal Power (proxy for RSRP posture) to a coverage score [0–100].

    Uses a piecewise linear scale anchored to standard RSRP thresholds:
        ≥ -70 dBm  → 100  (excellent)
          -85 dBm  →  75  (good)
          -95 dBm  →  50  (fair)
         -110 dBm  →  25  (poor)
        < -110 dBm →   0  (very poor)

    Args:
        reference_signal_pwr : referencesignalpwr  [dBm]  — configured RS power,
                                used as a cell-level coverage posture indicator.

    Returns:
        Coverage score in [0, 100].

    Note:
        referencesignalpwr is the configured transmit power, not a measured RSRP.
        It correlates with expected cell-edge signal level and is a valid proxy
        for coverage posture when measured RSRP per-UE is unavailable.
    """
    breakpoints = np.array([-110.0, -95.0, -85.0, -70.0])
    scores      = np.array([  25.0,  50.0,  75.0, 100.0])

    if isinstance(reference_signal_pwr, pd.Series):
        return reference_signal_pwr.apply(
            lambda v: float(np.interp(v, breakpoints, scores, left=0.0, right=100.0))
        )
    return float(np.interp(reference_signal_pwr, breakpoints, scores, left=0.0, right=100.0))


def coverage_quality_kpi(
    reference_signal_pwr: Numeric,
    avg_ta: Numeric,
    rsrp_weight: float = 0.60,
    ta_weight: float = 0.40,
) -> Numeric:
    """
    Compute the Coverage Quality KPI [0–100].

    Combines signal power posture (RSRP proxy) with UE distance (TA).
    A high score means strong signal AND users are being served at normal range.
    A low score may indicate overshooting, poor RSRP, or distant UEs.

    Formula:
        rsrp_score = rsrp_coverage_score(reference_signal_pwr)   [0–100]
        ta_score   = clip(1 − (avg_TA / max_TA_reference), 0, 1) × 100
                     (inverted: closer UEs = better score)
        KPI        = rsrp_weight × rsrp_score + ta_weight × ta_score

    Args:
        reference_signal_pwr : referencesignalpwr  [dBm]
        avg_ta               : ot_average_ta       [TA units]
        rsrp_weight          : Weight for RSRP component (default 0.60)
        ta_weight            : Weight for TA component   (default 0.40)

    Returns:
        Coverage Quality KPI in [0, 100].
        Thresholds:  > 70 → Good  |  45–70 → Fair  |  < 45 → Poor
    """
    rsrp_score = rsrp_coverage_score(reference_signal_pwr)

    # TA score: inverted — low TA (near UEs) → good coverage posture
    # Max reference TA ~1282 (LTE theoretical max ≈ 100 km)
    ta_norm_inv = 1.0 - _clip_normalize(avg_ta, 0.0, 1282.0)
    ta_score    = _to_100(ta_norm_inv)

    return rsrp_weight * rsrp_score + ta_weight * ta_score


# ---------------------------------------------------------------------------
# KPI 4 — Cell Efficiency (Spectral Ratio)
# ---------------------------------------------------------------------------

def cell_efficiency_score(
    dl_throughput_kbps: Numeric,
    prb_load_pct: Numeric,
    norm_ref: float = EFFICIENCY_NORM_REF,
) -> Numeric:
    """
    Compute the Cell Efficiency Score [0–100].

    Measures how much useful throughput is extracted per unit of radio resource
    consumed. A low score under heavy load indicates interference, poor
    modulation (bad RF), or scheduler inefficiency.

    Formula:
        raw_ratio = DL_throughput_kbps / max(PRB_load_pct, 1)   [kbps / %PRB]
        score     = clip(raw_ratio / norm_ref, 0, 1) × 100

    Args:
        dl_throughput_kbps : ft_ave_4g_lte_dl_user_thrput…   [kbps]
        prb_load_pct       : ft_physical_resource_blocks_load_dl  [0–100 %]
        norm_ref           : Reference ratio for "excellent" efficiency
                             (kbps per 1 % PRB; default 500)

    Returns:
        Cell Efficiency Score in [0, 100].
        Thresholds:  > 70 → Efficient  |  45–70 → Average  |  < 45 → Inefficient

    Network engineering interpretation:
        High PRB usage + low throughput = resources wasted on retransmissions,
        HARQ, or UEs stuck in bad RF. This metric surfaces those cells for
        tilt / power / neighbour optimisation.
    """
    if isinstance(prb_load_pct, pd.Series):
        safe_prb = prb_load_pct.clip(lower=1.0)
    else:
        safe_prb = max(float(prb_load_pct), 1.0)

    raw_ratio = dl_throughput_kbps / safe_prb
    return _to_100(_clip_normalize(raw_ratio, 0.0, norm_ref))


# ---------------------------------------------------------------------------
# KPI 5 — Composite Cell Health Score
# ---------------------------------------------------------------------------

def composite_cell_health(
    congestion_score: Numeric,
    uei_score: Numeric,
    coverage_score: Numeric,
    efficiency_score: Numeric,
    weights: dict = None,
) -> Numeric:
    """
    Compute the Composite Cell Health Score [0–100].

    Aggregates the 4 KPIs into a single cell status indicator using a
    weighted average. All inputs must already be on the [0–100] scale.

    Default weights:
        Congestion Risk  : 40 %   (most operationally urgent)
        User Experience  : 30 %
        Coverage Quality : 20 %
        Cell Efficiency  : 10 %

    IMPORTANT — score direction:
        Coverage Quality and Cell Efficiency are "higher = better" metrics.
        Congestion Risk and UEI are also "higher = better" here (UEI high = good).
        The composite therefore reads:  HIGH score = HEALTHY cell.
        For alerting, invert: alert_score = 100 − composite.

    Args:
        congestion_score  : output of congestion_risk_score()   [0–100]
        uei_score         : output of user_experience_index()   [0–100]
        coverage_score    : output of coverage_quality_kpi()    [0–100]
        efficiency_score  : output of cell_efficiency_score()   [0–100]
        weights           : optional dict with keys matching COMPOSITE_WEIGHTS

    Returns:
        Composite Cell Health Score in [0, 100].
        Thresholds (health):  > 70 → Good  |  45–70 → Watch  |  < 45 → Alert
    """
    w = weights or COMPOSITE_WEIGHTS

    # Congestion is "higher = worse", so invert it for the health composite
    congestion_health = 100.0 - congestion_score

    score = (
        w["congestion_risk"]  * congestion_health +
        w["user_experience"]  * uei_score         +
        w["coverage_quality"] * coverage_score    +
        w["cell_efficiency"]  * efficiency_score
    )

    if isinstance(score, pd.Series):
        return score.clip(0.0, 100.0)
    return float(np.clip(score, 0.0, 100.0))


def cell_status(health_score: Numeric) -> Union[str, "pd.Series"]:
    """
    Map composite health score to operational status label.

    Returns: 'Good' | 'Watch' | 'Alert'
    """
    if isinstance(health_score, pd.Series):
        return pd.cut(
            health_score,
            bins=[-np.inf, STATUS_WATCH, STATUS_GOOD, np.inf],
            labels=["Alert", "Watch", "Good"],
        )
    if health_score >= STATUS_GOOD:
        return "Good"
    if health_score >= STATUS_WATCH:
        return "Watch"
    return "Alert"


# ---------------------------------------------------------------------------
# Convenience: apply all KPIs to a DataFrame in one call
# ---------------------------------------------------------------------------

def compute_all_kpis(df: pd.DataFrame) -> pd.DataFrame:
    """
    Apply all KPI functions to a DataFrame containing the raw columns.

    Expected column names (exact match):
        - l_traffic_activeuser_dl_avg
        - ft_physical_resource_blocks_load_dl
        - ft_ave_4g_lte_dl_user_thrput_without_last_tti_all___kbps__kbit_
        - ft_4g_lte_average_reported_cqi
        - ot_average_ta
        - referencesignalpwr

    Returns:
        Original DataFrame with additional KPI columns appended:
            kpi_congestion_risk      [0–100]
            kpi_congestion_label     Low / Medium / High
            kpi_uei                  [0–100]
            kpi_cqi_modulation       QPSK / 16QAM / 64QAM+
            kpi_ta_distance_m        metres
            kpi_ta_zone              Near / Mid / Far
            kpi_coverage_quality     [0–100]
            kpi_cell_efficiency      [0–100]
            kpi_composite_health     [0–100]
            kpi_cell_status          Good / Watch / Alert
    """
    out = df.copy()

    # --- Column name aliases (adjust if your df uses different names) ---
    col_users    = "l_traffic_activeuser_dl_avg"
    col_prb      = "ft_physical_resource_blocks_load_dl"
    col_thrput   = "ft_ave_4g_lte_dl_user_thrput_without_last_tti_all___kbps__kbit_"
    col_cqi      = "ft_4g_lte_average_reported_cqi"
    col_ta       = "ot_average_ta"
    col_refpwr   = "referencesignalpwr"

    # KPI 1 — Congestion Risk
    out["kpi_congestion_risk"]  = congestion_risk_score(out[col_prb], out[col_users])
    out["kpi_congestion_label"] = congestion_label(out["kpi_congestion_risk"])

    # KPI 2 — User Experience Index
    out["kpi_uei"]             = user_experience_index(out[col_cqi], out[col_thrput])
    out["kpi_cqi_modulation"]  = cqi_modulation_class(out[col_cqi])

    # KPI 3 — Coverage Quality
    out["kpi_ta_distance_m"]   = ta_to_distance_m(out[col_ta])
    out["kpi_ta_zone"]         = ta_distance_zone(out[col_ta])
    out["kpi_coverage_quality"]= coverage_quality_kpi(out[col_refpwr], out[col_ta])

    # KPI 4 — Cell Efficiency
    out["kpi_cell_efficiency"] = cell_efficiency_score(out[col_thrput], out[col_prb])

    # KPI 5 — Composite Health
    out["kpi_composite_health"] = composite_cell_health(
        congestion_score  = out["kpi_congestion_risk"],
        uei_score         = out["kpi_uei"],
        coverage_score    = out["kpi_coverage_quality"],
        efficiency_score  = out["kpi_cell_efficiency"],
    )
    out["kpi_cell_status"] = cell_status(out["kpi_composite_health"])

    return out


# ---------------------------------------------------------------------------
# Quick smoke test
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    sample = pd.read_csv('C:\\Users\\Admin\\Desktop\\P2m\\Dataset\\data_set_radio_1.csv')
    # Take first 5 rows for a quick test
    sample = sample.head(5)
    result = compute_all_kpis(sample)
    kpi_cols = ["cell_name"] + [c for c in result.columns if c.startswith("kpi_")]
    print(result[kpi_cols].to_string(index=False))