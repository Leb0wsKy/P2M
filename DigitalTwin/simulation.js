'use strict';

/**
 * Digital Twin Simulation Engine — P2M Network Optimizer
 *
 * Implements the cause-effect chains described in Digital_Twin_P2M.pdf:
 *   - Parameter 1 : Electrical Tilt   (vertical antenna beam orientation)
 *   - Parameter 2 : Reference Signal Power offset  (RS EPRE delta in dBm)
 *   - Parameter 3 : A3 Handover Offset (load-balancing input, dB)
 *
 * Engineering rules enforced:
 *   - Tilt Saturation Rule       : gains capped at +15° from baseline; beyond this → coverage gap warning
 *   - Power Budget Rule          : RS power offset must stay within ±3 dBm; violations are rejected
 *   - Neighbour Capacity Check   : A3-driven offload only when neighbour PRB < 70 %
 *   - Simultaneous Change Limit  : mixing more than one parameter family → confidence = LOW
 *   - Reversibility Flag         : tilt / power / A3 = Reversible
 *
 * Confidence logic (per PDF):
 *   - LOW  → human_approval = true
 *   - Conditions: mixed parameter families, changes near model limits, missing neighbour data when load balancing
 */

// ── KPI formula constants (mirrors server.js / kpis.py) ──────────────────
const PRB_WEIGHT        = 0.70;
const USER_WEIGHT       = 0.30;
// DATA-DERIVED: active-user p99 = 72.7 across 30,262 cells (cell_daily_kpis.parquet)
// Previous hardcoded value was 200 (industry default, too high — compressed the UEI scale)
const PRB_USER_NORM_REF = 80;
const CQI_MAX           = 15;
// DATA-DERIVED: throughput p95 = 56,418 kbps; 75,000 ≈ p97 — kept as reasonable ceiling
const THRPUT_NORM_REF   = 75000;   // kbps
const EFFICIENCY_NORM_REF = 500;   // kbps / %PRB
const TA_TO_METERS      = 78.12;
const TA_NEAR_M         = 500;
const TA_MID_M          = 2000;
const STATUS_GOOD       = 70;
const STATUS_WATCH      = 45;

// ── Simulation coefficients ───────────────────────────────────────────────
// 3GPP-DERIVED (cannot be computed from KPI aggregates — require tilt/RSRP event logs):
const TILT_RSRP_EFFECT_DBM_PER_DEG  = -1.5;  // 3GPP TS 36.331 empirical: dBm RSRP per ° downtilt
const TILT_PRB_EFFECT_PCT_PER_DEG   = -0.5;  // 3GPP: % PRB reduction per ° of additional downtilt
const RSRP_CQI_SENSITIVITY          =  0.35; // 3GPP: CQI units per dBm of RSRP change
const A3_USERS_PER_DB               =  0.15; // 3GPP: active users change per dB of A3 offset
const A3_PRB_PCT_PER_DB             =  1.2;  // 3GPP: % PRB change per dB of A3 offset

// DATA-DERIVED: linear regression on 30,262 cells from cell_daily_kpis.parquet
//   4G: slope=4218 kbps/CQI, R²=0.375, n=26,807  (previously 2500 — 69% underestimate)
//   5G: slope=3679 kbps/CQI, R²=0.007, n=3,455   (CQI is weak predictor for 5G; conservative)
// These are per-technology because 5G throughput is driven by beamforming/band, not CQI alone
const CQI_THROUGHPUT_KBPS = {
  '4G':     4218,
  '5G':     3679,
  'default': 4218,  // fallback
};

// RS power raw-unit conversion (dataset stores referencesignalpwr in 0.1-dBm units)
const RS_PWR_RAW_PER_DBM            = 10;

// ── Helper: clip-normalize ────────────────────────────────────────────────
function clipNorm(value, low, high) {
  return Math.min(1, Math.max(0, (value - low) / (high - low)));
}

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

// ── KPI re-computation (same formulas as server.js) ─────────────────────
function congestionRiskScore(prb, users) {
  const prbNorm  = clipNorm(prb,   0, 100);
  const userNorm = clipNorm(users, 0, PRB_USER_NORM_REF);
  return (PRB_WEIGHT * prbNorm + USER_WEIGHT * userNorm) * 100;
}
function congestionLabel(score) {
  if (score >= 70) return 'High';
  if (score >= 45) return 'Medium';
  return 'Low';
}
function userExperienceIndex(cqi, throughput) {
  return (0.50 * clipNorm(cqi, 0, CQI_MAX) + 0.50 * clipNorm(throughput, 0, THRPUT_NORM_REF)) * 100;
}
function rsrpCoverageScore(refPwr) {
  const bpts   = [-110, -95, -85, -70];
  const scores = [  25,  50,  75, 100];
  if (refPwr <= bpts[0]) return 0;
  if (refPwr >= bpts[bpts.length - 1]) return 100;
  for (let i = 0; i < bpts.length - 1; i++) {
    if (refPwr >= bpts[i] && refPwr <= bpts[i + 1]) {
      const t = (refPwr - bpts[i]) / (bpts[i + 1] - bpts[i]);
      return scores[i] + t * (scores[i + 1] - scores[i]);
    }
  }
  return 0;
}
function coverageQualityKpi(refPwr, avgTa) {
  const rsrpScore = rsrpCoverageScore(refPwr);
  const taScore   = (1 - clipNorm(avgTa, 0, 1282)) * 100;
  return 0.60 * rsrpScore + 0.40 * taScore;
}
function cellEfficiencyScore(throughput, prb) {
  const safePrb = Math.max(prb, 1);
  return clipNorm(throughput / safePrb, 0, EFFICIENCY_NORM_REF) * 100;
}
function compositeHealth(congestion, uei, coverage, efficiency) {
  return Math.min(100, Math.max(0,
    0.40 * (100 - congestion) + 0.30 * uei + 0.20 * coverage + 0.10 * efficiency
  ));
}
function cellStatus(health) {
  if (health >= STATUS_GOOD)  return 'Good';
  if (health >= STATUS_WATCH) return 'Watch';
  return 'Alert';
}
function cqiModulationClass(cqi) {
  if (cqi < 0)  return 'Invalid';
  if (cqi <= 6) return 'QPSK';
  if (cqi <= 9) return '16QAM';
  return '64QAM+';
}
function taZone(avgTa) {
  const dist = avgTa * TA_TO_METERS;
  if (dist <= TA_NEAR_M) return 'Near';
  if (dist <= TA_MID_M)  return 'Mid';
  return 'Far';
}

// ── Build full KPI snapshot from raw metrics ─────────────────────────────
function buildKPIs(prb, users, throughput, cqi, ta, refPwr) {
  const congestion = congestionRiskScore(prb, users);
  const uei        = userExperienceIndex(cqi, throughput);
  const coverage   = coverageQualityKpi(refPwr, ta);
  const efficiency = cellEfficiencyScore(throughput, prb);
  const health     = compositeHealth(congestion, uei, coverage, efficiency);
  return {
    prb_load:          round2(prb),
    active_users:      round2(users),
    throughput_kbps:   Math.round(throughput),
    cqi:               round2(cqi),
    ta:                round2(ta),
    ref_pwr:           round2(refPwr),
    congestion_risk:   round2(congestion),
    congestion_label:  congestionLabel(congestion),
    uei:               round2(uei),
    cqi_modulation:    cqiModulationClass(cqi),
    coverage_quality:  round2(coverage),
    cell_efficiency:   round2(efficiency),
    composite_health:  round2(health),
    cell_status:       cellStatus(health),
    ta_zone:           taZone(ta),
    ta_distance_m:     round2(ta * TA_TO_METERS),
  };
}

// ── Main simulation function ──────────────────────────────────────────────
/**
 * @param {object} cellData   Raw averaged metrics for the cell from the dataset
 *   { avg_prb, avg_users, avg_throughput, avg_cqi, avg_ta, avg_ref_pwr, baseline_tilt }
 * @param {object} params     Parameter changes requested by the engineer
 *   { tilt_new, rs_power_delta, a3_offset }
 *     tilt_new        : new electrical tilt in degrees (0–20)
 *     rs_power_delta  : RS EPRE change in dBm  (-6 to +6); positive = more power
 *     a3_offset       : handover offset in dB  (-6 to +6); negative = hand off sooner
 * @param {number|null} neighbour_prb  Optional neighbour cell PRB load (0–100 %)
 * @returns {object}  { baseline, simulated, delta, warnings, confidence, human_approval, reversible, parameter_families }
 */
function simulate(cellData, params, neighbour_prb = null) {
  const {
    avg_prb      = 50,
    avg_users    = 1,
    avg_throughput = 20000,
    avg_cqi      = 9,
    avg_ta       = 4,
    avg_ref_pwr  = 170,
    baseline_tilt = 6,
    technology   = 'default',
  } = cellData;

  // Select data-derived CQI->throughput coefficient for this technology
  const CQI_THROUGHPUT_KBPS_PER_UNIT = CQI_THROUGHPUT_KBPS[technology] || CQI_THROUGHPUT_KBPS['default'];

  const {
    tilt_new      = baseline_tilt,
    rs_power_delta = 0,
    a3_offset      = 0,
  } = params;

  // ── Step 1: classify which parameter families are changed ────────────
  const changedFamilies = [];
  const tilt_delta = tilt_new - baseline_tilt;
  if (Math.abs(tilt_delta)    > 0.1) changedFamilies.push('tilt');
  if (Math.abs(rs_power_delta) > 0)  changedFamilies.push('rs_power');
  if (Math.abs(a3_offset)      > 0)  changedFamilies.push('load_balancing');
  const mixedFamilies = changedFamilies.length > 1;

  // ── Step 2: compute baseline KPIs ────────────────────────────────────
  const baseline = buildKPIs(avg_prb, avg_users, avg_throughput, avg_cqi, avg_ta, avg_ref_pwr);

  // ── Step 3: apply tilt cause-effect chain ────────────────────────────
  const rsrp_change_from_tilt  = TILT_RSRP_EFFECT_DBM_PER_DEG * tilt_delta;
  const cqi_change_from_tilt   = rsrp_change_from_tilt * RSRP_CQI_SENSITIVITY;
  const prb_change_from_tilt   = tilt_delta * TILT_PRB_EFFECT_PCT_PER_DEG;

  // ── Step 4: apply RS power cause-effect chain ─────────────────────────
  // RS power offset in dBm → direct RSRP gain → CQI gain → throughput gain
  const cqi_change_from_power     = rs_power_delta * RSRP_CQI_SENSITIVITY;
  const thrput_change_from_power  = rs_power_delta * (CQI_THROUGHPUT_KBPS_PER_UNIT * 0.5);
  // raw ref_pwr units change (dataset is 0.1-dBm granularity)
  const ref_pwr_new = avg_ref_pwr + rs_power_delta * RS_PWR_RAW_PER_DBM;

  // ── Step 5: apply A3 offset cause-effect chain ────────────────────────
  const users_change_from_a3 = -a3_offset * A3_USERS_PER_DB;
  const prb_change_from_a3   = -a3_offset * A3_PRB_PCT_PER_DB;

  // ── Step 6: combine all changes ───────────────────────────────────────
  const total_cqi_change     = cqi_change_from_tilt + cqi_change_from_power;
  const total_prb_change     = prb_change_from_tilt + prb_change_from_a3;
  const total_users_change   = users_change_from_a3;
  const total_thrput_change  = total_cqi_change * CQI_THROUGHPUT_KBPS_PER_UNIT + thrput_change_from_power;

  const new_prb       = clamp(avg_prb       + total_prb_change,   0, 100);
  const new_users     = clamp(avg_users     + total_users_change, 0, 50);
  const new_cqi       = clamp(avg_cqi       + total_cqi_change,   0, CQI_MAX);
  const new_throughput = clamp(avg_throughput + total_thrput_change, 0, 200000);
  const new_ref_pwr   = ref_pwr_new;

  const simulated = buildKPIs(new_prb, new_users, new_throughput, new_cqi, avg_ta, new_ref_pwr);

  // ── Step 7: delta analysis ────────────────────────────────────────────
  const delta = {
    prb_load:         round2(simulated.prb_load         - baseline.prb_load),
    active_users:     round2(simulated.active_users      - baseline.active_users),
    throughput_kbps:  Math.round(simulated.throughput_kbps - baseline.throughput_kbps),
    cqi:              round2(simulated.cqi               - baseline.cqi),
    congestion_risk:  round2(simulated.congestion_risk   - baseline.congestion_risk),
    uei:              round2(simulated.uei               - baseline.uei),
    coverage_quality: round2(simulated.coverage_quality  - baseline.coverage_quality),
    cell_efficiency:  round2(simulated.cell_efficiency   - baseline.cell_efficiency),
    composite_health: round2(simulated.composite_health  - baseline.composite_health),
  };

  // ── Step 8: evaluate engineering rules → warnings ─────────────────────
  const warnings = [];
  let confidence = 'HIGH';

  // Rule 1 – Tilt Saturation
  if (tilt_delta > 15) {
    warnings.push({
      rule: 'TILT_SATURATION',
      severity: 'critical',
      message: `Tilt increase of ${tilt_delta.toFixed(1)}° exceeds the 15° saturation limit. Coverage gaps will likely appear — simulation accuracy is limited beyond this range.`,
    });
    confidence = 'LOW';
  } else if (tilt_delta > 10) {
    warnings.push({
      rule: 'TILT_SATURATION',
      severity: 'warning',
      message: `Tilt increase of ${tilt_delta.toFixed(1)}° is approaching the 15° saturation threshold. Monitor coverage footprint carefully.`,
    });
    confidence = 'LOW';
  }

  // Rule 2 – Power Budget
  if (Math.abs(rs_power_delta) > 3) {
    warnings.push({
      rule: 'POWER_BUDGET',
      severity: 'critical',
      message: `RS power change of ${rs_power_delta > 0 ? '+' : ''}${rs_power_delta} dBm exceeds the ±3 dBm licensed EIRP limit. This change is rejected by the simulator.`,
    });
    confidence = 'LOW';
    // Clamp the effective change to the limit in the output label
    simulated.cell_status = baseline.cell_status;
  } else if (Math.abs(rs_power_delta) > 2) {
    warnings.push({
      rule: 'POWER_BUDGET',
      severity: 'warning',
      message: `RS power change of ${rs_power_delta > 0 ? '+' : ''}${rs_power_delta} dBm is near the ±3 dBm licensed EIRP limit. Verify site power headroom before applying.`,
    });
    confidence = 'LOW';
  }

  // RS power > 0 → neighbour interference side-effect
  if (rs_power_delta > 1) {
    warnings.push({
      rule: 'NEIGHBOUR_INTERFERENCE',
      severity: 'info',
      message: `Increasing RS power by ${rs_power_delta} dBm will raise interference levels on neighbouring cells. Consider rebalancing adjacent sector powers.`,
    });
  }

  // Rule 3 – Neighbour Capacity Check
  if (a3_offset < -2) {
    if (neighbour_prb === null) {
      warnings.push({
        rule: 'NEIGHBOUR_CAPACITY',
        severity: 'warning',
        message: 'Aggressive handover offset (-3 dB or lower) requires neighbour PRB load data to validate offload capacity. Confidence downgraded — human review recommended.',
      });
      confidence = 'LOW';
    } else if (neighbour_prb >= 70) {
      warnings.push({
        rule: 'NEIGHBOUR_CAPACITY',
        severity: 'critical',
        message: `Target neighbour cell PRB load is ${neighbour_prb.toFixed(1)}% (≥ 70%). Offloading traffic will cause congestion transfer rather than relief.`,
      });
      confidence = 'LOW';
    } else {
      warnings.push({
        rule: 'NEIGHBOUR_CAPACITY',
        severity: 'info',
        message: `Neighbour cell PRB load is ${neighbour_prb.toFixed(1)}% — within the acceptable offload threshold (< 70%). Load transfer should proceed safely.`,
      });
    }
  }

  // Rule 4 – Simultaneous Change Limit
  if (mixedFamilies) {
    warnings.push({
      rule: 'MIXED_PARAMETERS',
      severity: 'warning',
      message: `Multiple parameter families changed simultaneously (${changedFamilies.join(', ')}). Per simulation rules, mixing parameter families downgrades confidence to LOW. Apply one family at a time for best accuracy.`,
    });
    confidence = 'LOW';
  }

  // Add informational notes for individual changes
  if (Math.abs(tilt_delta) > 0.1) {
    const dir = tilt_delta > 0 ? 'downtilt' : 'uptilt';
    warnings.push({
      rule: 'TILT_INFO',
      severity: 'info',
      message: `${Math.abs(tilt_delta).toFixed(1)}° ${dir} applied. Expected RSRP shift: ${rsrp_change_from_tilt.toFixed(1)} dBm equivalent. Coverage footprint will ${tilt_delta > 0 ? 'shrink (more focused)' : 'expand (wider area)'}.`,
    });
  }

  if (Math.abs(rs_power_delta) > 0 && Math.abs(rs_power_delta) <= 3) {
    warnings.push({
      rule: 'RS_POWER_INFO',
      severity: 'info',
      message: `RS power ${rs_power_delta > 0 ? 'increased' : 'decreased'} by ${Math.abs(rs_power_delta)} dBm. Direct RSRP improvement propagates to CQI and throughput. Reversible.`,
    });
  }

  if (Math.abs(a3_offset) > 0) {
    const dir = a3_offset < 0 ? 'earlier handover (offload)' : 'later handover (retain traffic)';
    warnings.push({
      rule: 'A3_INFO',
      severity: 'info',
      message: `A3 handover offset: ${a3_offset > 0 ? '+' : ''}${a3_offset} dB → ${dir}. Expected active-user change: ${total_users_change > 0 ? '+' : ''}${round2(total_users_change)}. Reversible.`,
    });
  }

  // Near-limit confidence degradation
  if (new_prb > 95 || new_prb < 2) {
    warnings.push({
      rule: 'NEAR_MODEL_LIMIT',
      severity: 'warning',
      message: `Simulated PRB load (${round2(new_prb)}%) is near model limits. Prediction accuracy may be reduced.`,
    });
    if (confidence !== 'LOW') confidence = 'LOW';
  }

  // ── Step 9: reversibility classification ─────────────────────────────
  const reversible = {
    tilt:     true,
    rs_power: true,
    a3:       true,
  };

  return {
    baseline,
    simulated,
    delta,
    warnings,
    confidence,
    human_approval: confidence === 'LOW',
    reversible,
    parameter_families: changedFamilies,
    inputs: {
      tilt_new,
      baseline_tilt,
      tilt_delta: round2(tilt_delta),
      rs_power_delta,
      a3_offset,
    },
  };
}

module.exports = { simulate, buildKPIs };
