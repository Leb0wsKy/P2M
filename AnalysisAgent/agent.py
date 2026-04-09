"""
Cell Analysis Agent
===================
Local LLM-powered analysis of LTE cell performance data.

Runs on port 5002.  The Node.js backend proxies /api/cell-analysis to here.

Requirements:
    pip install flask flask-cors pandas ollama

Ollama must be running locally and have a model pulled, e.g.:
    ollama pull mistral
"""

from flask import Flask, request, jsonify
from flask_cors import CORS
import pandas as pd
import os

app = Flask(__name__)
CORS(app)

# ── Configuration ─────────────────────────────────────────────────────────
BASE_DIR         = os.path.dirname(os.path.abspath(__file__))
DATASET_PATH     = os.path.join(BASE_DIR, '..', 'Dataset', 'data_set_radio_1.csv')
CELLS_INFO_PATH  = os.path.join(BASE_DIR, '..', 'Dataset', 'cells_info.csv')
OLLAMA_MODEL     = os.environ.get('ANALYSIS_MODEL', 'mistral')

THRPUT_COL = 'ft_ave_4g_lte_dl_user_thrput_without_last_tti_all___kbps__kbit_'
TA_TO_M    = 78.12  # 1 TA unit → metres

NUMERIC_COLS = [
    'l_traffic_activeuser_dl_avg',
    'ft_physical_resource_blocks_load_dl',
    THRPUT_COL,
    'ft_4g_lte_average_reported_cqi',
    'ot_average_ta',
    'referencesignalpwr',
]

# ── Load datasets once at startup ─────────────────────────────────────────
print("Loading dataset…")
df = pd.read_csv(DATASET_PATH)
for col in NUMERIC_COLS:
    df[col] = pd.to_numeric(df[col], errors='coerce')

cells_info = pd.read_csv(CELLS_INFO_PATH)
print(f"Loaded {len(df)} rows for {df['cell_name'].nunique()} cells.")

# ── GPU detection ─────────────────────────────────────────────────────────
# Ollama handles GPU offloading automatically; we check at startup so the
# operator knows which device is in use before the first request.
try:
    import ollama as _ollama
    _running = _ollama.ps()   # returns list of loaded models with device info
    if _running and hasattr(_running, 'models') and _running.models:
        for _m in _running.models:
            _dev = getattr(_m, 'details', None)
            print(f"Ollama model in VRAM: {_m.model}  |  size_vram={getattr(_m, 'size_vram', 'unknown')}")
    else:
        # No model loaded yet — show system GPU info via /api/tags absence
        print("Ollama is running. GPU will be used automatically if a CUDA/ROCm/Metal device is available.")
        print("Run  'ollama ps'  after the first request to confirm GPU offloading.")
except Exception as _e:
    print(f"Could not query Ollama at startup ({_e}). Make sure Ollama is running before sending requests.")


# ── Helpers ───────────────────────────────────────────────────────────────

def _s(series):
    """Return mean/min/max/std dict rounded to 2 dp."""
    s = series.dropna()
    return {
        'mean': round(float(s.mean()), 2),
        'min':  round(float(s.min()),  2),
        'max':  round(float(s.max()),  2),
        'std':  round(float(s.std()),  2),
    }


def compute_cell_stats(cell_name: str) -> dict | None:
    rows = df[df['cell_name'] == cell_name]
    if rows.empty:
        return None

    info = cells_info[cells_info['cell_name'] == cell_name]
    band    = int(info['frequency_band'].iloc[0]) if not info.empty else 'unknown'
    azimuth = int(info['azimuth'].iloc[0])        if not info.empty else 'unknown'

    ta_raw = _s(rows['ot_average_ta'])
    ta_m   = {k: round(v * TA_TO_M, 1) for k, v in ta_raw.items()}

    dates        = rows['date'].sort_values()
    date_range   = f"{dates.iloc[0]}  →  {dates.iloc[-1]}"
    num_snapshots = len(rows)

    # Identify top-3 peak hours by PRB load
    peak = (
        rows.groupby('date')['ft_physical_resource_blocks_load_dl']
        .mean()
        .sort_values(ascending=False)
        .head(3)
    )
    peak_hours = {dt: round(v, 1) for dt, v in peak.items()}

    return {
        'cell_name':          cell_name,
        'band':               band,
        'azimuth':            azimuth,
        'date_range':         date_range,
        'num_snapshots':      num_snapshots,
        'peak_load_hours':    peak_hours,
        'prb_load_pct':       _s(rows['ft_physical_resource_blocks_load_dl']),
        'active_users':       _s(rows['l_traffic_activeuser_dl_avg']),
        'dl_throughput_kbps': _s(rows[THRPUT_COL]),
        'cqi':                _s(rows['ft_4g_lte_average_reported_cqi']),
        'ta_distance_m':      ta_m,
        'rsrp_dbm':           _s(rows['referencesignalpwr']),
    }


def build_prompt(cells_data: list) -> str:
    is_group = len(cells_data) > 1
    lines = []

    intro = (
        f"You are a senior LTE radio network engineer. "
        f"Analyze the following {'group of ' + str(len(cells_data)) + ' cells' if is_group else 'cell'} "
        f"based on hourly measurement data and provide a structured technical report."
    )
    lines += [intro, ""]

    for c in cells_data:
        lines += [
            f"### Cell: {c['cell_name']}",
            f"- LTE Band: {c['band']}  |  Azimuth: {c['azimuth']}°",
            f"- Dataset period: {c['date_range']}  ({c['num_snapshots']} hourly snapshots)",
            f"- PRB Load (%):             mean={c['prb_load_pct']['mean']}  min={c['prb_load_pct']['min']}  max={c['prb_load_pct']['max']}  std={c['prb_load_pct']['std']}",
            f"- Active DL Users:          mean={c['active_users']['mean']}  max={c['active_users']['max']}",
            f"- DL Throughput (kbps):     mean={c['dl_throughput_kbps']['mean']}  min={c['dl_throughput_kbps']['min']}  max={c['dl_throughput_kbps']['max']}",
            f"- CQI:                      mean={c['cqi']['mean']}  min={c['cqi']['min']}  max={c['cqi']['max']}",
            f"- Coverage radius via TA (m): mean={c['ta_distance_m']['mean']}  max={c['ta_distance_m']['max']}",
            f"- Reference Signal Pwr (dBm): mean={c['rsrp_dbm']['mean']}",
            f"- Top peak-load snapshots: {c['peak_load_hours']}",
            "",
        ]

    if is_group:
        lines += [
            "## Required Analysis Structure",
            "1. **Overall Group Status** — summarise collective performance in 2–3 sentences.",
            "2. **Per-Cell Highlights** — one paragraph per cell noting its key strengths or issues.",
            "3. **Congestion & Load Distribution** — PRB usage patterns, load imbalance between cells.",
            "4. **User Experience Assessment** — CQI and throughput interpretation per band.",
            "5. **Coverage Assessment** — TA distance analysis and signal quality observations.",
            "6. **Inter-Cell Observations** — handover suitability, frequency layering effectiveness.",
            "7. **Prioritised Recommendations** — label each as HIGH / MEDIUM / LOW, be specific and quantitative.",
        ]
    else:
        lines += [
            "## Required Analysis Structure",
            "1. **Cell Status Summary** — overall health and key concern in 2–3 sentences.",
            "2. **Congestion & Load Analysis** — PRB usage, user load trends, peak hours interpretation.",
            "3. **User Experience Assessment** — throughput and CQI analysis, what users likely experience.",
            "4. **Coverage Assessment** — TA distance distribution and signal quality interpretation.",
            "5. **Root Cause Hypotheses** — possible causes for any anomalies or degradations observed.",
            "6. **Prioritised Recommendations** — label each as HIGH / MEDIUM / LOW, be specific and quantitative.",
        ]

    lines += ["", "Be concise, technical, and reference the actual numbers provided above."]
    return "\n".join(lines)


# ── Endpoint ──────────────────────────────────────────────────────────────

@app.post('/analyze')
def analyze():
    body       = request.get_json(force=True)
    cell_names = body.get('cells', [])

    if not cell_names:
        return jsonify({'error': 'No cells specified'}), 400

    cells_data = []
    missing    = []
    for name in cell_names:
        stats = compute_cell_stats(name)
        if stats:
            cells_data.append(stats)
        else:
            missing.append(name)

    if not cells_data:
        return jsonify({'error': f'No data found for: {missing}'}), 404

    prompt = build_prompt(cells_data)

    try:
        import ollama
        response = ollama.chat(
            model=OLLAMA_MODEL,
            messages=[{'role': 'user', 'content': prompt}],
            options={
                # Offload all transformer layers to GPU.
                # Ollama already does this automatically when a GPU is present;
                # setting num_gpu=99 makes it explicit and prevents partial
                # CPU fallback on systems with limited VRAM (Ollama will reduce
                # the count automatically if VRAM is insufficient).
                'num_gpu': int(os.environ.get('OLLAMA_NUM_GPU', 99)),
                # Increase context window if needed (default 2048 is tight for
                # multi-cell prompts).
                'num_ctx': int(os.environ.get('OLLAMA_CTX', 4096)),
            },
        )
        analysis_text = response['message']['content']
    except ImportError:
        return jsonify({'error': 'ollama package missing. Run: pip install ollama'}), 500
    except Exception as e:
        return jsonify({'error': f'LLM error: {str(e)}'}), 500

    return jsonify({
        'analysis':       analysis_text,
        'cells_analyzed': [c['cell_name'] for c in cells_data],
        'missing_cells':  missing,
        'model':          OLLAMA_MODEL,
    })


if __name__ == '__main__':
    print(f"Cell Analysis Agent  →  http://localhost:5002")
    print(f"Model: {OLLAMA_MODEL}")
    app.run(port=5002, debug=False)
