"""
Cell Analysis Agent
===================
LLM-powered analysis of radio network cells (4G + 5G).
Data source: Data/aggregates/cell_daily_kpis.parquet  (31-day daily aggregates)

Runs on port 5002.  The Node.js backend proxies /api/cell-analysis here.

Requirements:
    pip install flask flask-cors pandas pyarrow ollama

Ollama must be running locally with a model pulled, e.g.:
    ollama pull gemma3:4b
"""

from flask import Flask, request, jsonify, Response, stream_with_context
from flask_cors import CORS
import pandas as pd
import numpy as np
import json
import os

app = Flask(__name__)
CORS(app)

# ── Configuration ─────────────────────────────────────────────────────────
BASE_DIR     = os.path.dirname(os.path.abspath(__file__))
AGG_DIR      = os.path.join(BASE_DIR, '..', 'Data', 'aggregates')
CELL_DAILY   = os.path.join(AGG_DIR, 'cell_daily_kpis.parquet')
OLLAMA_MODEL = os.environ.get('ANALYSIS_MODEL', 'gemma3:4b')

# ── Load parquet once at startup ───────────────────────────────────────────
print("Loading cell_daily_kpis.parquet…")
_df_all = pd.read_parquet(CELL_DAILY)
_df_all['date'] = pd.to_datetime(_df_all['date'])

# Latest date snapshot for quick single-day lookups
_latest_date = _df_all['date'].max()
_df_latest   = _df_all[_df_all['date'] == _latest_date].set_index('cell_name')

print(f"Loaded {len(_df_all):,} rows | "
      f"{_df_all['cell_name'].nunique():,} unique cells | "
      f"date range: {_df_all['date'].min().date()} -> {_latest_date.date()}")

# ── GPU detection ─────────────────────────────────────────────────────────
try:
    import ollama as _ollama
    _running = _ollama.ps()
    if _running and hasattr(_running, 'models') and _running.models:
        for _m in _running.models:
            print(f"Ollama model in VRAM: {_m.model}  |  size_vram={getattr(_m, 'size_vram', 'unknown')}")
    else:
        print("Ollama running. GPU offloaded automatically when CUDA/ROCm/Metal is available.")
except Exception as _e:
    print(f"Could not query Ollama ({_e}). Ensure Ollama is running before sending requests.")


# ── Helpers ───────────────────────────────────────────────────────────────

def _r(v, d=1):
    """Round a scalar, return '—' if NaN."""
    try:
        f = float(v)
        return round(f, d) if not np.isnan(f) else '—'
    except (TypeError, ValueError):
        return '—'


def _trend(series: pd.Series) -> str:
    """Return 'improving', 'degrading', or 'stable' over the last 7 days."""
    s = series.dropna()
    if len(s) < 4:
        return 'insufficient data'
    mid   = s.iloc[:len(s)//2].mean()
    recent = s.iloc[len(s)//2:].mean()
    delta = recent - mid
    if abs(delta) < 0.03 * abs(mid + 1e-9):
        return 'stable'
    return 'improving' if delta > 0 else 'degrading'


def _flag_list(row: pd.Series) -> list[str]:
    flags = {
        'severe_congestion_flag': 'Severe Congestion (PRB ≥ 90%)',
        'high_congestion_flag':   'High Congestion',
        'high_drop_rate_flag':    'High Drop Rate (> 5%)',
        'low_throughput_flag':    'Low Throughput',
        'poor_quality_flag':      'Poor Quality (CQI < 7)',
        'low_data_quality_flag':  'Low Data Quality',
    }
    return [label for col, label in flags.items() if row.get(col, False)]


def compute_cell_stats(cell_name: str) -> dict | None:
    """Build a rich stats dict for cell_name using the full 31-day history."""
    history = _df_all[_df_all['cell_name'] == cell_name].sort_values('date')
    if history.empty:
        return None

    latest = _df_latest.loc[cell_name] if cell_name in _df_latest.index else history.iloc[-1]

    # 31-day aggregates
    prb_series    = history['avg_prb_dl'].dropna()
    tp_series     = history['avg_dl_user_throughput_kbps'].dropna()
    users_series  = history['avg_active_users'].dropna()
    cqi_series    = history['avg_cqi'].dropna()
    drop_series   = history['avg_drop_rate'].dropna()
    health_series = history['composite_health_score'].dropna()

    # Peak congestion days (top 3 by PRB)
    peak_days = (
        history[['date', 'avg_prb_dl']].dropna()
        .sort_values('avg_prb_dl', ascending=False)
        .head(3)
    )
    peak_days_list = [
        f"{row['date'].date()} ({_r(row['avg_prb_dl'])}%)"
        for _, row in peak_days.iterrows()
    ]

    return {
        'cell_name':     cell_name,
        'site_name':     latest.get('site_name', '—'),
        'technology':    latest.get('technology', '—'),
        'date_range':    f"{history['date'].min().date()} -> {history['date'].max().date()}",
        'num_days':      len(history),

        # Latest-day composite scores
        'health_score':       _r(latest.get('composite_health_score'), 1),
        'health_status':      latest.get('health_status', '—'),
        'congestion_score':   _r(latest.get('congestion_score'), 1),
        'congestion_label':   latest.get('congestion_label', '—'),
        'ux_score':           _r(latest.get('user_experience_score'), 1),
        'efficiency_score':   _r(latest.get('efficiency_score'), 1),
        'reliability_score':  _r(latest.get('reliability_score'), 1),

        # Latest-day raw KPIs
        'latest_prb_dl':       _r(latest.get('avg_prb_dl'), 1),
        'latest_users':        _r(latest.get('avg_active_users'), 1),
        'latest_tp_mbps':      _r((latest.get('avg_dl_user_throughput_kbps') or 0) / 1000, 2),
        'latest_cqi':          _r(latest.get('avg_cqi'), 2),
        'latest_drop_rate':    _r(latest.get('avg_drop_rate'), 2),
        'traffic_gb':          _r(latest.get('sum_total_traffic_gb'), 2),

        # 31-day statistics
        'prb_mean':   _r(prb_series.mean()),   'prb_max':  _r(prb_series.max()),
        'prb_p95':    _r(prb_series.quantile(0.95)),
        'tp_mean_mbps': _r(tp_series.mean() / 1000, 2), 'tp_min_mbps': _r(tp_series.min() / 1000, 2),
        'users_mean': _r(users_series.mean()), 'users_max': _r(users_series.max()),
        'cqi_mean':   _r(cqi_series.mean(), 2), 'cqi_min': _r(cqi_series.min(), 2),
        'drop_mean':  _r(drop_series.mean(), 2), 'drop_max': _r(drop_series.max(), 2),
        'health_mean': _r(health_series.mean()), 'health_min': _r(health_series.min()),

        # Trends
        'health_trend': _trend(health_series),
        'prb_trend':    _trend(prb_series),
        'tp_trend':     _trend(tp_series),

        # Active alert flags on latest day
        'active_flags': _flag_list(latest),
        'peak_congestion_days': peak_days_list,
    }


def build_prompt(cells_data: list) -> str:
    is_group = len(cells_data) > 1
    tech_set = {c['technology'] for c in cells_data}
    tech_str = ' / '.join(sorted(tech_set))
    lines = []

    lines += [
        f"You are a senior {tech_str} radio network engineer at a mobile operator.",
        f"Analyze the following {'group of ' + str(len(cells_data)) + ' cells' if is_group else 'cell'} "
        f"using 31-day daily KPI aggregates and composite scores. Provide a structured technical report.",
        "",
    ]

    for c in cells_data:
        flags_str = ', '.join(c['active_flags']) if c['active_flags'] else 'None'
        lines += [
            f"### Cell: {c['cell_name']}",
            f"  Site: {c['site_name']}  |  Technology: {c['technology']}  |  Period: {c['date_range']} ({c['num_days']} days)",
            "",
            f"  COMPOSITE SCORES (latest day — scale 0–100):",
            f"    Health Score    : {c['health_score']} ({c['health_status']}) — 31-day avg: {c['health_mean']}, min: {c['health_min']}, trend: {c['health_trend']}",
            f"    Congestion Score: {c['congestion_score']} ({c['congestion_label']})",
            f"    User Experience : {c['ux_score']}",
            f"    Efficiency      : {c['efficiency_score']}",
            f"    Reliability     : {c['reliability_score']}",
            f"    Active Flags    : {flags_str}",
            "",
            f"  KPIs — LATEST DAY:",
            f"    PRB Load (DL)   : {c['latest_prb_dl']}%",
            f"    Active Users    : {c['latest_users']}",
            f"    DL Throughput   : {c['latest_tp_mbps']} Mbps",
            f"    CQI             : {c['latest_cqi']}",
            f"    Drop Rate       : {c['latest_drop_rate']}%",
            f"    Daily Traffic   : {c['traffic_gb']} GB",
            "",
            f"  KPIs — 31-DAY STATISTICS:",
            f"    PRB Load        : mean={c['prb_mean']}%  p95={c['prb_p95']}%  max={c['prb_max']}%  trend={c['prb_trend']}",
            f"    DL Throughput   : mean={c['tp_mean_mbps']} Mbps  min={c['tp_min_mbps']} Mbps  trend={c['tp_trend']}",
            f"    Active Users    : mean={c['users_mean']}  max={c['users_max']}",
            f"    CQI             : mean={c['cqi_mean']}  min={c['cqi_min']}",
            f"    Drop Rate       : mean={c['drop_mean']}%  max={c['drop_max']}%",
            f"    Peak congestion days: {', '.join(c['peak_congestion_days']) if c['peak_congestion_days'] else 'none'}",
            "",
        ]

    if is_group:
        lines += [
            "## Required Analysis Structure",
            "1. **Group Status Summary** — collective performance in 2–3 sentences.",
            "2. **Per-Cell Highlights** — one paragraph per cell noting key issues or strengths.",
            "3. **Congestion & Load** — PRB patterns, load imbalance, peak day correlation.",
            "4. **User Experience** — throughput and CQI interpretation, what end-users experience.",
            "5. **Reliability & Quality** — drop rate, reliability score, any quality degradations.",
            "6. **Inter-Cell Observations** — load balance suitability, frequency layering (if mixed tech).",
            "7. **Prioritised Recommendations** — label each HIGH / MEDIUM / LOW, be specific and quantitative.",
        ]
    else:
        lines += [
            "## Required Analysis Structure",
            "1. **Cell Status Summary** — overall health and primary concern in 2–3 sentences.",
            "2. **Congestion & Load Analysis** — PRB trends, peak days, capacity headroom.",
            "3. **User Experience** — throughput and CQI, what end-users likely experience.",
            "4. **Reliability & Quality** — drop rate trend, reliability score interpretation.",
            "5. **Root Cause Hypotheses** — most likely causes for any anomalies observed.",
            "6. **Prioritised Recommendations** — label each HIGH / MEDIUM / LOW, be specific and quantitative.",
        ]

    lines += ["", "Be concise and technical. Reference the actual numbers above. Do not invent data."]
    return "\n".join(lines)


# ── Endpoints ─────────────────────────────────────────────────────────────

@app.post('/analyze')
def analyze():
    body       = request.get_json(force=True)
    cell_names = body.get('cells', [])

    if not cell_names:
        return jsonify({'error': 'No cells specified'}), 400

    cells_data, missing = [], []
    for name in cell_names:
        stats = compute_cell_stats(name)
        if stats:
            cells_data.append(stats)
        else:
            missing.append(name)

    if not cells_data:
        return jsonify({'error': f'No data found for cells: {missing}'}), 404

    prompt = build_prompt(cells_data)

    try:
        import ollama
        response = ollama.chat(
            model=OLLAMA_MODEL,
            messages=[{'role': 'user', 'content': prompt}],
            options={
                'num_gpu': int(os.environ.get('OLLAMA_NUM_GPU', 99)),
                'num_ctx': int(os.environ.get('OLLAMA_CTX', 8192)),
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


@app.get('/health')
def health():
    return jsonify({
        'status':      'ok',
        'cells':       _df_all['cell_name'].nunique(),
        'latest_date': str(_latest_date.date()),
        'model':       OLLAMA_MODEL,
    })


@app.post('/analyze-stream')
def analyze_stream():
    """Streaming version — yields SSE tokens as the LLM generates them."""
    body       = request.get_json(force=True)
    cell_names = body.get('cells', [])

    if not cell_names:
        return jsonify({'error': 'No cells specified'}), 400

    cells_data, missing = [], []
    for name in cell_names:
        stats = compute_cell_stats(name)
        if stats:
            cells_data.append(stats)
        else:
            missing.append(name)

    if not cells_data:
        return jsonify({'error': f'No data found for cells: {missing}'}), 404

    prompt = build_prompt(cells_data)

    @stream_with_context
    def generate():
        try:
            import ollama
            stream = ollama.chat(
                model=OLLAMA_MODEL,
                messages=[{'role': 'user', 'content': prompt}],
                stream=True,
                options={
                    'num_gpu': int(os.environ.get('OLLAMA_NUM_GPU', 99)),
                    'num_ctx': int(os.environ.get('OLLAMA_CTX', 8192)),
                },
            )
            for chunk in stream:
                token = chunk['message']['content']
                if token:
                    yield f"data: {json.dumps({'token': token})}\n\n"
            yield f"data: {json.dumps({'done': True, 'cells_analyzed': [c['cell_name'] for c in cells_data], 'model': OLLAMA_MODEL})}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'error': str(e)})}\n\n"

    return Response(
        generate(),
        content_type='text/event-stream',
        headers={'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no'},
    )


@app.post('/chat')
def chat():
    """General-purpose network Q&A chat backed by Ollama.
    Accepts: { "message": "<user question>" }
    Returns: { "response": "<answer>" }
    """
    body    = request.get_json(force=True)
    message = (body.get('message') or '').strip()
    if not message:
        return jsonify({'error': 'No message provided'}), 400

    # Build a lightweight network context summary so the LLM is grounded
    total_cells   = _df_all['cell_name'].nunique()
    total_sites   = _df_all['site_name'].nunique() if 'site_name' in _df_all.columns else 'N/A'
    latest        = str(_latest_date.date())
    tech_counts   = _df_latest['technology'].value_counts().to_dict() if 'technology' in _df_latest.columns else {}
    tech_str      = ', '.join(f"{t}: {c} cells" for t, c in tech_counts.items())

    flag_cols = [
        'severe_congestion_flag', 'high_congestion_flag',
        'high_drop_rate_flag', 'low_throughput_flag',
        'poor_quality_flag', 'low_data_quality_flag',
    ]
    existing_flags = [c for c in flag_cols if c in _df_latest.columns]
    alert_count = int(_df_latest[existing_flags].any(axis=1).sum()) if existing_flags else 0

    # Top-5 most congested cells
    top_congested = ''
    if 'congestion_score' in _df_latest.columns:
        top5 = (
            _df_latest[['congestion_score', 'technology']]
            .dropna(subset=['congestion_score'])
            .sort_values('congestion_score', ascending=False)
            .head(5)
        )
        top_congested = '\n'.join(
            f"  - {name}: congestion={_r(row['congestion_score'])} ({row.get('technology','?')})"
            for name, row in top5.iterrows()
        )

    system_prompt = f"""You are a senior radio network engineer AI assistant for the P2M telecom analytics platform.
You have access to the following live network summary (latest date: {latest}):

  Total cells  : {total_cells:,}
  Total sites  : {total_sites}
  Technology   : {tech_str}
  Active alerts: {alert_count} flagged cells

Top congested cells:
{top_congested or '  (no data)'}

Answer the user's question concisely and accurately. If you are unsure, say so explicitly.
Use bullet points or numbered lists where helpful. Keep responses focused and professional."""

    try:
        import ollama
        resp = ollama.chat(
            model=OLLAMA_MODEL,
            messages=[
                {'role': 'system', 'content': system_prompt},
                {'role': 'user',   'content': message},
            ],
            options={
                'num_gpu': int(os.environ.get('OLLAMA_NUM_GPU', 99)),
                'num_ctx': int(os.environ.get('OLLAMA_CTX', 4096)),
            },
        )
        return jsonify({'response': resp['message']['content']})
    except ImportError:
        return jsonify({'error': 'ollama package missing. Run: pip install ollama'}), 500
    except Exception as e:
        return jsonify({'response': f'LLM error: {str(e)}'}), 500


if __name__ == '__main__':
    print(f"Cell Analysis Agent  ->  http://localhost:5002")
    print(f"Model: {OLLAMA_MODEL}")
    app.run(port=5002, debug=False)
