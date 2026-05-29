# P2M Analytics — Technical Report README

## 1. Project Overview

P2M Analytics is an enterprise-grade radio network decision-support and telemetry visualization platform. Developed specifically for cellular operations, engineering, and optimization teams, it integrates high-volume telemetry ingestion, multi-dimensional performance indexing, predictive seasonal forecasting, physical parameter simulation (Digital Twin), and a localized multi-source map visualization.

### The Problem

Modern cellular networks generate billions of raw performance counters daily across heterogeneous technologies (4G LTE, 5G NR). Network optimization engineers face three major challenges:
1. **Data Volatility & Volume**: Extracting actionable signals from massive log tables is extremely compute-intensive.
2. **Siloed Insights**: KPIs, mathematical forecasts, spatial cell layouts, and hardware configurations are typically split across disconnected tools.
3. **Operational Risk**: Tweaking actual sector parameters (such as antenna electrical tilt, reference signal transmit power, or handoff thresholds) directly on a production network can lead to extensive coverage holes or cascading drop-call spikes.

### The P2M Decision-Support Solution

P2M Analytics acts as a **decision-support platform** rather than an autonomous closed-loop optimization system. It presents engineers with aggregated KPI reports, AI-driven diagnostics, what-if simulations, and trend forecasting, while enforcing **Human-in-the-Loop** checkpoints for safety.

The platform is structured around nine core modules:
* **Dataset Ingestion Pipeline**: Handles chunked parsing, range filtering, null imputation metrics, and optimized Parquet serialization of multi-GB logs.
* **KPI Dashboard**: Displays high-level network topology states, health index distributions, major performance alerts, and aggregated traffic volumes.
* **Time Series Analyzer**: Offers granular temporal tracking of key performance factors grouped by hour and network generation (4G/5G).
* **Rush Hour Profiler**: Extracts recurrent daily traffic and resource usage patterns to dynamically identify network bottleneck hours.
* **Alerting Engine**: Flags problematic cells using multi-conditional rules spanning congestion, quality, and drop rates.
* **Cell Analysis Engine**: Deep-dives into a single cell, evaluating composite quality indexes and running statistical trend diagnostics.
* **Site Management Portal**: Groups cell telemetry at the physical tower level to monitor sector interaction and site-wide health.
* **Map Visualization Module**: Maps cells and sectors with precise real world coordinate boundaries and overlapping azimuth wedges centered around Sousse, Tunisia.
* **Digital Twin Simulator**: Uses 3GPP-compliant physical modeling to predict the outcome of antenna and power configuration changes.
* **AI Chatbot & RAG**: Integrates local Large Language Models (LLMs) combined with a local document vector store (Retrieval-Augmented Generation) to output grounded, citation-verified diagnostic recommendations.

---

## 2. Dataset Description

The platform processes high-resolution network telemetry containing daily and hourly telemetry logs for both 4G LTE and 5G NR active connections. 

The dataset is structured across several files:
* **4G LTE KPI Logs**: Consists of dense columns mapping traffic volumes, Physical Resource Block (PRB) loads, radio link establishments, and handover counters.
* **5G NR KPI Logs**: Follows standard 3GPP TS 28.552 specification counters mapping dense active NSA (Non-Standalone) users, NR PRB loads, SgNB modifications, and system delays.
* **Cell Coordinate Mapping**: Described in [Dataset/cells_info.csv](Dataset/cells_info.csv) and [Dataset/data_set_radio_1.csv](Dataset/data_set_radio_1.csv), identifying the physical locations (latitude, longitude, azimuth, and sector boundaries) of cells located in Sousse, Tunisia.

The main categories of variables mapped by the dataset include:
1. **Identifiers**: Cell Name (`cell_name`), Site Name (`site_name`), technology generation (`technology`), and local identifiers.
2. **Channel Quality & Integrity**: Channel Quality Indicator (`cqi`), Uplink Block Error Rate (`uplink_bler`), and interference metrics.
3. **Usage & Load**: Active users (`active_users`), Downlink/Uplink PRB Load (`prb_dl` / `prb_ul`), and overall traffic in gigabytes (`dl_traffic_gb` / `ul_traffic_gb` / `total_traffic_gb`).
4. **User Experience & Delay**: Downlink/Uplink User Throughput in kbps (`dl_user_throughput_kbps` / `ul_user_throughput_kbps`), cell system throughput, and downlink packet delay in milliseconds (`delay_ms`).
5. **Reliability & Success Rates**: Radio Resource Control (`rrc_success_rate`), E-RAB Setup Success Rate (`erab_setup_success_rate`), Handover Success Rate (`handover_success_rate`), and Call Drop Rate (`drop_rate`).

### 2.1 Why the Dataset is Not Used Directly

Raw CSV telemetry cannot be executed directly by the runtime layers for three primary reasons:
* **I/O Overhead**: Telecom CSV files are dense, high-frequency time-series datasets. Parsing and performing multi-pass aggregations on raw ASCII text files inside an Express or Python API for every web client paint request is prohibitively slow.
* **Value Inconsistencies**: Raw counts contain various null/empty markers (such as `"NIL"`, `"-"`, `"NULL"`). Percentage fields can occasionally overflow $100\%$ due to counter timing errors, and throughput values can contain uncleaned negatives that skew statistical calculations.
* **Lack of Indexing**: Analytical queries (such as calculating the daily trend across 30,000 cells) require columnar aggregations rather than row-based pointer scans. 

To overcome these, raw data is standardly cleaned, normalized, validated, and serialized into column-optimized Parquet tables.

---

## 3. Data Pipeline

The project implements a multi-stage Python data processing framework that structures raw logs into high-performance analytical Parquet files.

```
       +───────────────────────────────────────+
       │             Raw CSV Logs              │
       +───────────────────────────────────────+
                           │
                           ▼
       +───────────────────────────────────────+
       │    profile_raw_datasets.py (Prep)     │
       +───────────────────────────────────────+
                           │
                           ▼
       +───────────────────────────────────────+
       │     normalize_4g_5g.py (Cleaning)     │
       +───────────────────────────────────────+
                           │
                           ▼
       +───────────────────────────────────────+
       │   build_kpi_aggregates.py (Scoring)   │
       +───────────────────────────────────────+
             │                           │
             ▼                           ▼
+───────────────────────────+    +───────────────────────────+
│ build_forecasts.py (Proj) │    │ validate_processed.py(QA) │
+───────────────────────────+    +───────────────────────────+
             │                           │
             ▼                           ▼
       +───────────────────────────────────────+
       │     Parquet Files & DuckDB Store      │
       +───────────────────────────────────────+
                           │
                           ▼
       +───────────────────────────────────────+
       │        Backend Express server.js      │
       +───────────────────────────────────────+
                           │
                           ▼
       +───────────────────────────────────────+
       │        Frontend React Dashboard       │
       +───────────────────────────────────────+
```

### 3.1 Pipeline Script Reference

#### 3.1.1 Profiling Phase
* **File Path**: [DataPipeline/profile_raw_datasets.py](DataPipeline/profile_raw_datasets.py)
* **Goal**: Analyzes raw structures, counts missing keys, and gathers descriptive column limits.
* **Input**: Raw 4G & 5G columns and CSV records.
* **Output**: [Data/profiling/4g_raw_profile.json](Data/profiling/4g_raw_profile.json), [Data/profiling/5g_raw_profile.json](Data/profiling/5g_raw_profile.json), and [Data/profiling/raw_profile_report.md](Data/profiling/raw_profile_report.md).
* **Transformations**: Generates pandas-profile structures summarizing missing columns, zero frequencies, card-counts, and quantile boundary frames.

#### 3.1.2 Normalization Phase
* **File Path**: [DataPipeline/normalize_4g_5g.py](DataPipeline/normalize_4g_5g.py)
* **Goal**: Maps column headers, cleans illegal outliers to nulls, and measures single-row integrity.
* **Input**: Raw CSV input.
* **Output**: `Data/processed/all_tech_normalized.parquet`
* **Transformations**:
  * Skips leading file-header metadata and detects trailing aggregate footer rows.
  * Maps 4G keys based on `LTE_COL_MAP` and 5G keys via `NR_COL_MAP`.
  * Normalizes percentages to $[0, 100]$. Out-of-range cells are nullified to prevent arithmetic distortions.
  * Restricts CQI values to $[0, 15]$.
  * Verifies that traffic volumes, delays, and connected users are non-negative.
  * Computes a row-level `data_quality_score` reflecting the presence ratio of critical KPIs:
    $$\text{data\_quality\_score} = \frac{\sum \text{Present Critical KPIs}}{\text{Total Critical KPIs}} \times 100$$
    Critical KPIs evaluated are: `prb_dl`, `active_users`, `dl_user_throughput_kbps`, `cqi`, `total_traffic_gb`, and `drop_rate`.

#### 3.1.3 Accumulation Phase
* **File Path**: [DataPipeline/build_kpi_aggregates.py](DataPipeline/build_kpi_aggregates.py)
* **Goal**: Builds aggregated analytical dataframes, applies multi-layer scoring models, and sets alarm triggers.
* **Input**: Data/processed/all_tech_normalized.parquet
* **Output**: Writes inside Data/aggregates/ directional parquet tables for cell daily, site daily, and technology hourly metrics.
* **Transformations**: Condenses time blocks using vectorized Panda groups, runs composite multi-dimensional scoring equations, and implements alarm flag evaluations.

#### 3.1.4 Prediction Phase
* **File Path**: [DataPipeline/build_forecasts.py](DataPipeline/build_forecasts.py)
* **Goal**: Predicts network bottlenecks and metrics $48$ hours out.
* **Input**: Core aggregates under Data/aggregates/
* **Output**: Precomputes technology_hourly_forecast.parquet and site_hourly_forecast.parquet inside Data/forecast/.
* **Transformations**: Implements the signature seasonal baseline projection algorithm over the past $14$ days' time blocks, computing mean and standard deviation intervals.

#### 3.1.5 Validation Phase
* **File Path**: [DataPipeline/validate_processed_data.py](DataPipeline/validate_processed_data.py)
* **Goal**: Checks generated analytical outputs against hard structural, semantic, and mathematical rules.
* **Input**: Processed Parquet files.
* **Output**: Integrity stats logged to [Data/validation/validation_stats.json](Data/validation/validation_stats.json) and a detailed review in [Data/validation/validation_report.md](Data/validation/validation_report.md).
* **Transformations**: Validates column schemas, schema constraints, non-empty ranges, and mathematically correlates scores to ensure composite indexes lie tightly in $[0, 100]$.

---

## 4. Why Parquet Files Are Used

P2M Analytics utilizes **Apache Parquet** as its structured storage engine for analytical operations. 

Compared to flat file systems like CSV, Parquet yields specific technical benefits for telecommunications diagnostics:
1. **Columnar Layout Projection**: In a telecom dataset with over $50$ columns, calculating average PRB utilization from CSV files requires reading the entire document from disk. Parquet reads only the target `prb_dl` block, dramatically reducing disk I/O.
2. **High-Ratio File Compression**: Parquet utilizes dictionary encoding, bit-packing, and run-length encoding (RLE). It compresses repetitive telemetry values (like technology identifier `"4G"`, site names, or silent nighttime load counts) down to a fraction of their disk footprint.
3. **Optimized DuckDB Query Performance**: DuckDB can query Parquet files directly, performing predicate pushdown (filtering rows at the storage layer prior to unpacking) and projection pushdown (loading only requested fields).

### 4.1 Analytical Parquet Collection Reference

The pipeline generates several optimized Parquet tables:

| File Name | Aggregation Level | Primary Variables Included | Target Backend Consumer |
| :--- | :--- | :--- | :--- |
| cell_daily_kpis.parquet | Cell-level, Daily | `composite_health_score`, `congestion_score`, `user_experience_score`, `efficiency_score`, `reliability_score`, `avg_prb_dl`, `avg_dl_user_throughput_kbps` | `/api/cells`, `/api/cells/:cellName`, `/api/alerts` |
| site_daily_kpis.parquet | Site-level, Daily | Tower-aggregated scores, cell sector groupings, active site counts, alert indicators | `/api/sites`, `/api/sites/:siteName`, `/api/map/sites` |
| technology_hourly_kpis.parquet | Tech-level, Hourly | `sum_total_traffic_gb`, `avg_active_users`, hourly load curves for 4G/5G | `/api/timeseries/hourly`, `/api/rush-hour` |
| technology_daily_kpis.parquet | Tech-level, Daily | Historical daily averages of performance counters grouped by 4G vs 5G | `/api/technology-summary` |
| site_hourly_forecast.parquet | Site-level, Hourly ($48\text{hr}$ out) | Projected metric lines, `lower_bound`, `upper_bound`, and dynamic risk labels | `/api/forecast/site-detail` |
| technology_hourly_forecast.parquet | Tech-level, Hourly ($48\text{hr}$ out) | Multi-day forward-looking resource parameters stratified by 4G/5G | `/api/forecast/technology` |

---

## 5. Backend Data Access and API Layer

The application server, located in [Backend/server.js](Backend/server.js), is written in Node.js/Express. It uses **DuckDB** to query Parquet files directly via SQL. By using a light embedded database, the backend handles complex multi-day aggregates in milliseconds without the resource footprint of a separate database server.

```
+───────────────────────────+
│   HTTP Request (Client)   │
+───────────────────────────+
              │
              ▼
+───────────────────────────+
│ Express Router (server.js)│
+───────────────────────────+
              │
              ▼
+───────────────────────────+
│ SQL Query execution       │
│ via embedded DuckDB       │
+───────────────────────────+
              │
              ▼
+───────────────────────────+
│ Columnar Parquet Tables   │
│ (Data/aggregates/*)       │
+───────────────────────────+
```

### 5.1 Route Mapping Reference

The backend exposes several key API endpoints:

| Endpoint | Method | Purpose | Data Source File | Supported Parameters |
| :--- | :--- | :--- | :--- | :--- |
| `/api/kpis` | GET | Resolves network-wide top-level cards (Total cells, average health, traffic, active alerts) | cell_daily_kpis.parquet | None |
| `/api/technology-summary` | GET | Captures cumulative performance averages split by 4G and 5G | technology_daily_kpis.parquet | None |
| `/api/daily-trend` | GET | Returns a $14$-day historical line tracking health, load, and user counts | technology_daily_kpis.parquet | None |
| `/api/timeseries/dates` | GET | Lists unique dates populated inside the hourly analytics file | technology_hourly_kpis.parquet | None |
| `/api/timeseries/hourly` | GET | Retrieves composite parameters grouped by hour to render historical line series | technology_hourly_kpis.parquet | `date` (format: `YYYY-MM-DD`) |
| `/api/rush-hour` | GET | Analyzes raw hourly traffic to identify peak system bottleneck periods | technology_hourly_kpis.parquet | None |
| `/api/alerts` | GET | Lists active system alerts ordered by composite severity | cell_daily_kpis.parquet | `severity` (Critical, High, Medium, Low), `tech` (4G, 5G), `search` |
| `/api/cells` | GET | Returns listing of all registered cells and their basic status markers | cell_daily_kpis.parquet | `tech`, `status`, `search`, `limit` |
| `/api/cells/:cellName` | GET | Details historical KPI parameters for a single selected network cell | cell_daily_kpis.parquet | None |
| `/api/sites` | GET | Summarizes physical network towers of clustered cells | site_daily_kpis.parquet | `tech`, `status`, `search` |
| `/api/cell-locations` | GET| Feeds geographical placement markers, coordinates, and azimuths | [Dataset/data_set_radio_1.csv](Dataset/data_set_radio_1.csv) / synthetic fallback | `compact`, `limit` |
| `/api/location-metadata` | GET | Provides data source status labels informing the map what coordinates are active | [Dataset/data_set_radio_1.csv](Dataset/data_set_radio_1.csv) | None |
| `/api/forecast/technology` | GET | Returns hourly traffic predictions for the next $48$ hours split by 4G vs 5G | technology_hourly_forecast.parquet | `metric` |
| `/api/forecast/sites` | GET | Aggregates forecasted risks across physical towers to display upcoming hotspots | site_hourly_forecast.parquet | `metric`, `limit` |
| `/api/forecast/site-detail`| GET | Returns predicted timelines of parameters for a specific focal site | site_hourly_forecast.parquet | `site_name`, `metric` |
| `/api/simulate` | POST | Feeds current state metrics directly to the Digital Twin physics engine | In-memory cell metrics lookup / user parameters | `cell_name`, `tilt_new`, `rs_power_delta`, `a3_offset`, `neighbour_prb` |
| `/api/cell-analysis` | POST | Delegates cell metadata to the Flask diagnostic agent | cell_daily_kpis.parquet | `cell_name` |
| `/api/chat` | POST | Entrypoint proxy query feeding questions to the localized diagnostic chat engine | Ingested local RAG store / Ollama | `message` |

---

## 6. KPI Calculation Methodology

This section details the telemetry normalization, scoring formulations, and engineering principles used to translate raw telecommunications counters into structured health indices.

### Weights and Component Scoring Constants

$$
\begin{array}{l|c|c}
\textbf{KPI Dimension Score} & \textbf{Contributing Variables} & \textbf{Component Base Weight } (W_i) \\
\hline
\text{Congestion Score} & \text{Average DL PRB Load, Average Active Users} & 0.30 \\
\text{User Experience Score} & \text{Average CQI, Average User Throughput} & 0.25 \\
\text{Efficiency Score} & \text{Throughput per PRB Ratio} & 0.15 \\
\text{Reliability Score} & \text{RRC Success Rate, ERAB Success Rate, HO Success Rate, Drop Call Rate} & 0.20 \\
\text{Data Quality Score} & \text{Missing Critical KPIs Rate} & 0.10 \\
\end{array}
$$

The mathematical formulation for each sub-dimension and status label is detailed below.

---

### 6.1 PRB Utilization

Physical Resource Blocks (PRBs) define the minimum chunk of spectrum partition allocated to a user. 

* **Source Variables**:
  * Downlink Load: `prb_dl` (represents the percentage of time-frequency slots occupied in the downlink).
  * Uplink Load: `prb_ul` (slots occupied in the uplink).
* **Formula**:
  $$\text{avg\_prb\_dl} = \frac{1}{N}\sum_{i=1}^N \text{prb\_dl}_i$$
* **Interpretation Thresholds**:
  * **Low Load ($< 45\%$)**: Substandard resource utilization; cell possesses extensive capacity headroom.
  * **Medium Load ($[45\%, 70\%$)**: Balanced, stable state. Normal operating profile.
  * **High Load ($[70\%, 90\%$)**: Approaching saturation. Scheduling delays can begin scaling.
  * **Severe Congestion ($\ge 90\%$)**: Physical limits saturated. Causes user throttling and resource starvation.

---

### 6.2 Throughput

Throughput measures the successful data transfer rate over the radio link.

* **Source Variables**:
  * Downlink User Throughput: `dl_user_throughput_kbps` (average data rate experienced by active users).
  * Downlink System Throughput: `dl_throughput_kbps` (total bandwidth delivered across the entire sector).
  * Uplink User Throughput: `ul_user_throughput_kbps`.
* **Formula**:
  $$\text{avg\_dl\_user\_throughput\_kbps} = \frac{1}{N}\sum_{i=1}^N \text{dl\_user\_throughput\_kbps}_i$$
* **Unit Mapping**: Calculated as kbps in the processing pipelines; scaled by dividing by $1000$ in the interface to display user-friendly Mbps.

---

### 6.3 Active Users

Active Users measures users with active connections. Typically, a high active user count coupled with high PRB load mathematically confirms capacity-driven congestion rather than localized RF interference.

* **Source Variables**:
  * 4G LTE Active Connected Users: `active_users` (mapping average RRC-connected state UEs).
  * 5G NR NSA Connected Users: `active_users` (mapping active NSA dual-connectivity users).
* **Formula**:
  $$\text{avg\_active\_users} = \frac{1}{N}\sum_{i=1}^N \text{active\_users}_i$$

---

### 6.4 CQI (Channel Quality Indicator)

The Channel Quality Indicator (CQI) is a feedback value sent by the user equipment (UE) to the tower, indicating the maximum link modulation scheme it can support.

* **Source Variables**:
  * 4G: `cqi` (from average reported CQI counters).
  * 5G: `cqi` (average reported CQI).
* **Formula**:
  $$\text{avg\_cqi} = \frac{1}{N}\sum_{i=1}^N \text{cqi}_i$$
* **Scale**: Represented as a bounded integer in $[0, 15]$ corresponding to the supported modulation scheme:
  * **CQI $[1, 6]$ (QPSK)**: Poor signal quality. Cell requires robust coding overhead.
  * **CQI $[7, 9]$ (16QAM)**: Moderate channel conditions.
  * **CQI $\ge 10$ (64QAM/256QAM)**: Excellent signal-to-interference ratio (SINR).

---

### 6.5 Drop Rate

The Drop Rate measures connection stability, representing the percentage of established connections that terminate abnormally.

* **Source Variables**:
  * 4G: `drop_rate` (represents failed E-RAB releases).
  * 5G: `drop_rate` (NSA DRB drop rate).
* **Formula**:
  $$\text{avg\_drop\_rate} = \frac{1}{N}\sum_{i=1}^N \text{drop\_rate}_i$$
* **Analysis Implications**: Any value exceeding $5\%$ triggers critical quality flags.

---

### 6.6 Traffic

Traffic represents the absolute volume of data transferred over the network.

* **Source Variables**:
  * Downlink Traffic: `dl_traffic_gb` (sum of delivered gigabytes).
  * Uplink Traffic: `ul_traffic_gb` (sum of uploaded gigabytes).
  * Total Volume: `total_traffic_gb`.
* **Formula**:
  $$\text{sum\_total\_traffic\_gb} = \sum_{i=1}^N \text{total\_traffic\_gb}_i$$

---

### 6.7 Composite Health Score

The health score combines performance across several operational dimensions into a single index. It is calculated dynamically in [DataPipeline/build_kpi_aggregates.py](DataPipeline/build_kpi_aggregates.py) with proportional reweighting for missing components to ensure missing telemetry fields do not artificially drag down the score.

* **Component Elements**:
  1. Inverse Congestion ($100 - \text{congestion\_score}$): $30\%$
  2. User Experience Score ($\text{user\_experience\_score}$): $25\%$
  3. Efficiency Score ($\text{efficiency\_score}$): $15\%$
  4. Reliability Score ($\text{reliability\_score}$): $20\%$
  5. Data Quality Score ($\text{avg\_data\_quality\_score}$): $10\%$

* **Calculation Formula**:
  $$\text{composite\_health\_score} = \frac{\sum (W_j \times V_j)}{\sum W_{\text{available}}}$$
  where:
  * $W_j$ represents the weights listed above.
  * $V_j$ is the value of the non-null score components.
  * **5G Tech Correction Adjustment**: Because the 5G dataset lacks standard establishment and handover counters (TS 28.552), 5G reliability is computed solely from `drop_rate`. To prevent over-weighting this single parameter, the 5G reliability weight is automatically halved to $10\%$, and the freed $10\%$ is distributed proportionally among the other four dimensions.
  
* **Health Categorization**:
  * **Good ($\ge 70$)**: Fully optimized, healthy operating limits.
  * **Watch ($[45, 70$)**: Moderate degradation; monitor closely.
  * **Alert ($< 45$)**: Poor performance; requires immediate intervention.

---

### 6.8 Congestion Score

Calculated inside [DataPipeline/build_kpi_aggregates.py](DataPipeline/build_kpi_aggregates.py):

* **Formulation Model**:
  $$\text{congestion\_score} = (0.70 \times \text{prb\_norm} + 0.30 \times \text{users\_norm}) \times 100$$
  where:
  * $\text{prb\_norm} = \text{clamp}\left(\frac{\text{avg\_prb\_dl}}{100}, 0, 1\right)$
  * $\text{users\_norm} = \text{clamp}\left(\frac{\text{avg\_active\_users}}{200}, 0, 1\right)$
* **Score Boundaries**:
  * **Low**: $< 45$
  * **Medium**: $[45, 70)$
  * **High**: $\ge 70$

---

### 6.9 User Experience Score

Evaluates perceived user speed and physical signal availability.

* **Formulation Model**:
  $$\text{user\_experience\_score} = (0.50 \times \text{cqi\_norm} + 0.50 \times \text{throughput\_norm}) \times 100$$
  where:
  * $\text{cqi\_norm} = \text{clamp}\left(\frac{\text{avg\_cqi}}{15}, 0, 1\right)$
  * $\text{throughput\_norm}$ is technology-aware to account for the different throughput profiles of 4G and 5G:
    * **4G LTE Normalization**: $\text{clamp}\left(\frac{\text{avg\_dl\_user\_throughput\_kbps}}{75000}, 0, 1\right)$
    * **5G NR Normalization**: $\text{clamp}\left(\frac{\text{avg\_dl\_user\_throughput\_kbps}}{300000}, 0, 1\right)$

---

### 6.10 Efficiency Score

Measures spectral and capacity efficiency by evaluating data throughput delivered per physical resource block.

* **Formulation Model**:
  $$\text{efficiency\_score} = \text{clamp}\left(\frac{\text{throughput\_per\_PRB\_ratio}}{\text{Normalizer}}, 0, 1\right) \times 100$$
  where:
  * $\text{throughput\_per\_PRB\_ratio} = \frac{\text{avg\_dl\_user\_throughput\_kbps}}{\text{clamp}(\text{avg\_prb\_dl}, 1, \infty)}$
  * **Technology Normalizers**:
    * **4G normalizer**: $500$
    * **5G normalizer**: $2000$ (reflects higher spectral efficiency capabilities of 5G).

---

### 6.11 Reliability Score

Computes cumulative system performance from access stability counters.

* **Formulation Model**:
  * **4G LTE Model**:
    $$\text{reliability\_score} = \text{mean}\Big(\text{avg\_rrc\_success\_rate}, \text{avg\_erab\_setup\_success\_rate}, \text{avg\_handover\_success\_rate}, 100 - \text{avg\_drop\_rate}\Big)$$
  * **5G NR Model** (limited to drop call metrics):
    $$\text{reliability\_score} = 100 - \text{avg\_drop\_rate}$$

---

## 7. Dashboard Module

Implemented in [Frontend/src/pages/Dashboard.js](Frontend/src/pages/Dashboard.js). The Dashboard is the central analytical landing page, using data from `/api/kpis`, `/api/technology-summary`, and `/api/daily-trend` inside a structured, responsive layout.

### Dashboard Key Metrics

* **Total Cells**: Identifies distinct populated cell names active under the active telemetry date.
* **Network Health**: Computed as the overall arithmetic mean of `composite_health_score` across all active entities.
* **Active Alerts**: Represents the sum of all cell instances triggering any of the performance alert flags on the latest day.
* **Average Throughput**: Total combined download speed throughput divided by active cells.
* **Resource PRB Load**: Arithmetic average DL PRB utilization percentage.
* **System Traffic Vol**: Sum of `sum_total_traffic_gb` delivered in the active $24$-hour period.

### Performance Visualizations

* **Health Distribution Profile**: A doughnut chart categorizing total active cells into health status buckets: Good ($\ge 70$), Watch ($[45, 70)$), and Alert ($< 45$).
* **Technology Cross-Comparison**: A side-by-side bar chart contrasting 4G and 5G metrics across key dimensions including traffic volume, active users, and average throughput.
* **14-Day Network Trend**: Area charts tracking daily average health, PRB usage, and subscriber counts up to the latest reporting interval.

---

## 8. Time Series Module

The Time Series module, located in [Frontend/src/pages/TimeSeries.js](Frontend/src/pages/TimeSeries.js), allows engineers to analyze daily and hourly network telemetry to track how traffic shifts throughout the day. It imports date list schemas from `/api/timeseries/dates` and hourly parameters from `/api/timeseries/hourly?date=YYYY-MM-DD`.

### Data Aggregation and Processing Logic

For the selected date, the system runs an optimized query using DuckDB:
```sql
SELECT 
  HOUR(timestamp) as hour,
  technology,
  AVG(dl_user_throughput_kbps) as avg_throughput,
  AVG(active_users) as avg_users,
  AVG(prb_dl) as avg_prb
FROM technology_hourly_kpis
WHERE CAST(timestamp AS DATE) = ?
GROUP BY hour, technology
ORDER BY hour, technology;
```

This aggregation supports clear comparison of 4G and 5G performance trends over the day.

---

## 9. Rush Hour Analysis

The Rush Hour Analysis module, implemented in [Frontend/src/pages/RushHour.js](Frontend/src/pages/RushHour.js), identifies peak congestion windows by analyzing hourly patterns over the entire historical dataset.

### Analysis Logic

The `/api/rush-hour` endpoint analyzes historical hourly telemetry:
1. Filters out system errors and groups telemetry records strictly by hour of day ($[0, 23]$).
2. Computes the historical average for three major metrics: total traffic volume, active user counts, and average PRB loads.
3. Groups hours into distinct daily periods (such as Morning peak, Midday, Evening rush, or Night minimums).
4. Highlights high-utilization hours where network congestion approaches physical capacity limits, allowing operations teams to plan site maintenance or schedule parameter updates during off-peak hours.

---

## 10. Alerting System

The alerting system automatically flags degraded cells based on a set of mathematical threshold rules. This logic is executed during dataset compilation and is queried by `/api/alerts` using the rules defined below.

### Alert Rules and Conditions

* **High Congestion**:
  $$\text{flag\_active} = \left(\text{congestion\_score} \ge 70\right)$$
* **Severe Physical Congestion**:
  $$\text{flag\_active} = \left(\text{avg\_prb\_dl} \ge 90\%\right)$$
* **Low User Throughput**:
  * For 4G LTE: $\text{avg\_dl\_user\_throughput\_kbps} < 4000\text{ kbps}$ ($4\text{ Mbps}$)
  * For 5G NR: $\text{avg\_dl\_user\_throughput\_kbps} < 15000\text{ kbps}$ ($15\text{ Mbps}$)
* **High Connection Drops**:
  $$\text{flag\_active} = \left(\text{avg\_drop\_rate} > 5.0\%\right)$$
* **Poor Channel Quality**:
  $$\text{flag\_active} = \left(\text{avg\_cqi} < 7.0\right)$$
* **Substandard Data Quality**:
  $$\text{flag\_active} = \left(\text{avg\_data\_quality\_score} < 50\%\right)$$

### Alert Severity Level Definitions

Using these rules, cells are classified into four severity levels to help engineers prioritize troubleshooting efforts:

```
+─────────────────────────────────────────────────────────────+
│                       Critical Alert                        │
│             Health < 45  OR  avg_prb_dl >= 90%              │
│                 (Requires urgent site visit)                │
+─────────────────────────────────────────────────────────────+
                              │
                              ▼
+─────────────────────────────────────────────────────────────+
│                         High Alert                          │
│        CongestionScore >= 70  OR  Low User Throughput       │
│                 (Capacity upgrade required)                 │
+─────────────────────────────────────────────────────────────+
                              │
                              ▼
+─────────────────────────────────────────────────────────────+
│                        Medium Alert                         │
│            cqi < 7  OR  avg_drop_rate > 5%                  │
│               (Optimize radio frequency/tilt)               │
+─────────────────────────────────────────────────────────────+
                              │
                              ▼
+─────────────────────────────────────────────────────────────+
│                          Low Alert                          │
│                  data_quality_score < 50%                   │
│                (Inspect bad counters sensor)                │
+─────────────────────────────────────────────────────────────+
```

---

## 11. Cell Analysis Module

Deep cell analysis is implemented in [Frontend/src/pages/CellsAnalysis.js](Frontend/src/pages/CellsAnalysis.js). It provides an in-depth performance profile of individual cells, utilizing `/api/cells/:cellName` to load detailed performance metrics and active alerts.

### Metrics Profile Analysis

* **Key Indicators**: Displays `composite_health_score`, `congestion_score`, `user_experience_score`, `efficiency_score`, and `reliability_score`.
* **Trend Analysis**: Evaluates performance over the last $7$ days. It takes the difference between the most recent day's metric and the $7$-day baseline average:
  $$\Delta M = M_{\text{latest}} - M_{\text{baseline\_7d}}$$
* **Trend Classifications**:
  * **Improving**: $\Delta M > +2.0\%$ (metric is increasing positively)
  * **Degrading**: $\Delta M < -2.0\%$ (alerting engineers to deteriorating conditions)
  * **Stable**: $-2.0\% \le \Delta M \le +2.0\%$

---

## 12. AI Cell Analysis

Intelligent cell analysis is handled by the Flask analytical agent located at [AnalysisAgent/agent.py](AnalysisAgent/agent.py), cooperating with local LLM runtimes (via Ollama on port 5002) and accessed via the `/api/cell-analysis` proxies on the web server.

### Prompt Synthesis and Contextual Grounding

To prevent hallucinations and generate accurate, context-specific results, the backend builds a rich prompt containing the targeted cell's exact performance metrics:

```
[System Instructions]
You are a senior telecommunications optimization engineer analyzing a network incident.
Only use the following quantitative telemetry data. Do not hallucinate or invent out-of-bounds metrics.

[Focal Cell Metrics]
Cell ID: CELL_NAME
Technology: 4G
Health Score: 42.1 (Alert)
Congestion Score: 78.4 (High)
Efficiency Score: 12.5 (Poor)
Reliability Score: 98.2 (Good)
PRB Load: 88.5%
Throughput: 3120 kbps
Average CQI: 6.2
Drop Rate: 0.15%

[Analysis Task]
Diagnose the main issues affecting user experience, identify root causes, and provide recommended actions.
```

### Generated Diagnostics

* **Diagnosis**: Synthesizes the provided metrics to identify primary bottlenecks (such as capacity saturation or physical link issues).
* **Root Cause Hypothesis**: Evaluates KPI relationships (high load + low CQI = interference and capacity degradation; low CQI + low throughput + low PRB load = weak coverage).
* **Recommendations**: Suggests targeted operations actions (such as tilt adjustments, carrier additions, or power tweaks).

---

## 13. Site Management Module

The Site Management module, located in [Frontend/src/pages/CellManagement.js](Frontend/src/pages/CellManagement.js), aggregates performance metrics from the cell level up to the physical site (tower) level. This view helps engineers identify whether an issue is isolated to a single sector or is site-wide (often indicating hardware or backhaul issues).

### Site Aggregation Calculations

The `/api/sites` and `/api/sites/:siteName` endpoints aggregate individual cell telemetry:
* **Site Health Score**: Arithmetic mean of the parent site's active cell health scores:
  $$\text{site\_health} = \frac{1}{C}\sum_{c=1}^C \text{composite\_health\_score}_c$$
* **Site Congestion Score**: Mean of child sector congestion scores.
* **Site User Throughput**: Mean user throughput across all sectors.
* **Site Active Users**: Sum of active users across all sectors.
* **Site Total Traffic**: Combined volume of all child sectors.
* **Active Alerts**: Counts the total number of child sectors currently triggering alert flags.

---

## 14. Map Visualization Module

The map visualization page is located in `Frontend/src/pages/CellMap.js`. Map telemetry is loaded positively through:

* **Extricted Sousse Dataset Focus**: The map module visualizes a small extracted subset of the dataset focused on the Sousse area. This extract contains the necessary geographic fields (latitude, longitude, azimuth, and sector configurations) for map rendering.

### Rendering and sector geometries

* **Physical Site Centers**: Renders physical sites using central leaf markers.
* **Beam Geometry Polygons**: Displays cell coverage sectors using SVG coordinates. Sectors are rendered as a wedge with a radius of $120$ meters, an opening beam angle of $60$ degrees, and oriented along the sector's exact physical azimuth.
* **Sousse Initial Map Zoom**: The map initializes centered on the Sousse coast:
  $$\text{Center} = \Big[35.8256, 10.63699\Big]$$
  with an initial zoom level of $13$, ensuring the physical cell coverage patterns are clearly visible on load.
* **Alert & Health Styling**: Wedge coloring indicates performance health. Excellent connections ($\ge 70$) are colored green, warning levels ($[45, 70)$) yellow, and alert-level sectors ($< 45$) red.

```
                    N (0°)
                      ▲
                      │  Sector Beam Wedge (e.g., Azimuth 45°)
                      │       / \
                      │      /   \
                      │     /     \
                      │    /       \
                      │   /_________\  Radius ~120m
                      │  (___________) Beam Angle ~60°
                      │       \     /
                      │        \   /
                      │         \ /
                      │          ● Site Center (Lat, Lng)
──────────────────────┼──────────────────────▶ E (90°)
                      │
                      │
```

---

## 15. AI Chat / RAG Module

The AI Chat and Retrieval-Augmented Generation (RAG) module provides grounded, document-verified answers to engineering questions. It is managed by [AnalysisAgent/rag_pipeline.py](AnalysisAgent/rag_pipeline.py) and integrated into the chat flow in [AnalysisAgent/agent.py](AnalysisAgent/agent.py).

### 15.1 Document Corpus

The vector store indexes real documentation across three specialized directories:
* `Documentation/rag_corpus/official/`: 3GPP and ITU telecommunications standards.
* `Documentation/rag_corpus/project/`: P2M project specifications, including proposal and simulation designs.
* `Documentation/rag_corpus/internal_sops/`: Standard Operating Procedures (SOPs) for troubleshooting and local cell configurations.

### 15.2 Ingestion and Chunking

1. **Document Loading**: Parses `.pdf` (using `pypdf`), `.md`, and `.txt` documents.
2. **Text Chunking**: Chunks documents into overlapping segments of $500$ characters with a $50$-character overlap. Each chunk retains source metadata:
   $$\text{metadata} = \{\text{source\_file}, \text{page}, \text{chunk\_id}\}$$
3. **Embedding Vectorization**: Generates embeddings using the HuggingFace `sentence-transformers/all-MiniLM-L6-v2` model.
4. **Vector Store**: Indexes and stores chunks in a local **ChromaDB** database located at [Data/rag/chroma](Data/rag/chroma) with the collection name `p2m_rag_corpus`.

### 15.3 Semantic Retrieval and Output

When an engineer asks a question (such as *"What are the thresholds for severe PRB congestion?"*):
1. **Vector Query**: Generates an embedding of the query and retrieves the top $k=3$ most similar chunks.
2. **Retrieve Citations**: Extracts source metadata, including file names and page numbers.
3. **Prompt Composition**: Compiles a grounded prompt combining the retrieved context with strict generation instructions:
   ```
   [Grounded RAG Context]
   Source: sops/congestion_procedures.pdf (Page 4): "PRB load values >= 90% indicate severe congestion and require immediate antenna tilt verification."
   
   [Engineer Query]
   What is severe congestion under P2M?
   
   [System Instruction]
   Answer relying ONLY on the Grounded RAG Context. You must include citation numbers like [1]. If the context does not contain the answer, say so clearly. Do not invent answers.
   ```
4. **API Response**: Returns the grounded answer text, a `rag_enabled = true` flag, and a detailed list of sources including chunk IDs, file paths, and excerpt snippets.

---

## 16. Digital Twin Module

The Digital Twin is a what-if simulation tool, implemented in [DigitalTwin/simulation.js](DigitalTwin/simulation.js), that lets engineers simulate parameter changes on a cell before applying them to physical hardware.

```
       +───────────────────────────────────────+
       │       Engineering Inputs (UI)         │
       │       Electrical Tilt: 0° -> 20°      │
       │       Reference Power: +/- 3dBm       │
       │       A3 Handover Offset: +/- 6dB     │
       +───────────────────────────────────────+
                           │
                           ▼
       +───────────────────────────────────────+
       │     Digital Twin Engine (JS Model)    │
       +───────────────────────────────────────+
             │             │             │
             ▼             ▼             ▼
       +───────────+ +───────────+ +───────────+
       │ RSRP/CQI  │ │ PRB/User  │ │ Neighbor  │
       │ Shift     │ │ Offload   │ │ Capacity  │
       │ Equations │ │ Equations │ │ Checks    │
       +───────────+ +───────────+ +───────────+
             │             │             │
             ▼             ▼             ▼
       +───────────────────────────────────────+
       │        Simulated Performance KPIs      │
       │     PRB load, Users, CQI, Throughput   │
       +───────────────────────────────────────+
                           │
                           ▼
       +───────────────────────────────────────+
       │   Composite Quality Score Updates     │
       │   Health Index, UEI, Coverage Score   │
       +───────────────────────────────────────+
```

### 16.1 Simulation Input Parameters

Engineers can tweak three parameters in the simulator:
* **Electrical Antenna Downtilt ($T$ in degrees)**: The vertical angle of the antenna beam. Range: $0^\circ$ to $20^\circ$ (default is the cell baseline tilt, typically $\theta_{\text{base}} = 6^\circ$).
* **Reference Signal Transmit Power Offset ($\Delta P_{\text{RS}}$ in dBm)**: Adjusts downlink power coverage. Restricted by physical limits to $\pm 3\text{ dBm}$.
* **A3 Handoff Hysteresis Offset ($\Delta H_{\text{A3}}$ in dB)**: Fine-tunes handover thresholds to manage load balancing between adjacent sectors. Range: $\pm 6\text{ dB}$.

### 16.2 Cause-Effect Sensitivity Models

The simulation engine uses empirical 3GPP-derived sensitivity coefficients:
* $\alpha_{\text{tilt\_rsrp}} = -1.5\text{ dBm/degree}$: Downlink RSRP loss outside the main vertical lobe per degree of downtilt.
* $\beta_{\text{tilt\_prb}} = -0.5\%\text{ PRB/degree}$: Expected reduction in physical PRB load per degree of downtilt.
* $\gamma_{\text{rsrp\_cqi}} = 0.35\text{ CQI units / dBm}$: Improvement in reported CQI per additional dBm of RSRP.
* $\mu_{\text{a3\_users}} = 0.15\text{ users / dB}$: Active user change rate per additional dB of A3 handoff offset.
* $\delta_{\text{a3\_prb}} = 1.2\%\text{ PRB / dB}$: PRB load relief rate per additional dB of handover offset.

### 16.3 Step-by-Step Simulation Logic

1. **Calculate parameter changes**:
   $$\Delta T = T_{\text{new}} - T_{\text{baseline}}$$
2. **Apply Tilt physical constraints**:
   $$\Delta \text{RSRP}_{\text{tilt}} = -1.5 \times \Delta T$$
   $$\Delta \text{CQI}_{\text{tilt}} = \Delta \text{RSRP}_{\text{tilt}} \times 0.35$$
   $$\Delta \text{PRB}_{\text{tilt}} = \Delta T \times (-0.5)$$
3. **Apply Reference Signal Power adjustments**:
   $$\Delta \text{CQI}_{\text{power}} = \Delta P_{\text{RS}} \times 0.35$$
   $$\text{ref\_pwr}_{\text{new}} = \text{ref\_pwr}_{\text{baseline}} + 10 \times \Delta P_{\text{RS}}$$
4. **Apply A3 Handover adjustments**:
   $$\Delta \text{Users}_{\text{a3}} = -\Delta H_{\text{A3}} \times 0.15$$
   $$\Delta \text{PRB}_{\text{a3}} = -\Delta H_{\text{A3}} \times 1.2$$
5. **Compute combined metric shifts**:
   $$\Delta \text{CQI}_{\text{total}} = \Delta \text{CQI}_{\text{tilt}} + \Delta \text{CQI}_{\text{power}}$$
   $$\Delta \text{PRB}_{\text{total}} = \Delta \text{PRB}_{\text{tilt}} + \Delta \text{PRB}_{\text{a3}}$$
   $$\Delta \text{Users}_{\text{total}} = \Delta \text{Users}_{\text{a3}}$$
   $$\Delta \text{Throughput}_{\text{total}} = \Delta \text{CQI}_{\text{total}} \times C_{\text{cqi\_tp}} + \Delta P_{\text{RS}} \times \left(C_{\text{cqi\_tp}} \times 0.5\right)$$
   where the throughput coefficient ($C_{\text{cqi\_tp}}$) is technology-aware:
   * **4G LTE standard**: $4218\text{ kbps/CQI}$
   * **5G NR standard**: $3679\text{ kbps/CQI}$
6. **Recompute Simulated Quality Indexes**:
   * **Simulated Congestion Risk**:
     $$\text{Congestion}_{\text{sim}} = \left(0.70 \times \text{clamp}\left(\frac{\text{PRB}_{\text{sim}}}{100}\right) + 0.30 \times \text{clamp}\left(\frac{\text{Users}_{\text{sim}}}{80}\right)\right) \times 100$$
   * **Simulated User Experience Index (UEI)**:
     $$\text{UEI}_{\text{sim}} = \left(0.50 \times \text{clamp}\left(\frac{\text{CQI}_{\text{sim}}}{15}\right) + 0.50 \times \text{clamp}\left(\frac{\text{Throughput}_{\text{sim}}}{75000}\right)\right) \times 100$$
   * **Simulated Coverage Quality**:
     $$\text{Coverage}_{\text{sim}} = 0.60 \times \text{RSRP\_Score}\left(\text{ref\_pwr}_{\text{new}}\right) + 0.40 \times \left(1 - \text{clamp}\left(\frac{\text{TA}_{\text{baseline}}}{1282}\right)\right) \times 100$$
   * **Simulated Efficiency Score**:
     $$\text{Efficiency}_{\text{sim}} = \text{clamp}\left(\frac{\text{Throughput}_{\text{sim}}}{\text{clamp}(\text{PRB}_{\text{sim}}, 1)}, 0, 500\right) \times 100$$
   * **Simulated Composite Health**:
     $$\text{Health}_{\text{sim}} = 0.40 \times \left(100 - \text{Congestion}_{\text{sim}}\right) + 0.30 \times \text{UEI}_{\text{sim}} + 0.20 \times \text{Coverage}_{\text{sim}} + 0.10 \times \text{Efficiency}_{\text{sim}}$$

### 16.4 Simulation Constraints & Confidence Indicators

* **Tilt Saturation Warning**: If $\Delta T > 15^\circ$, the system triggers a `TILT_SATURATION` warning, alerts the team to coverage gaps, downgrades confidence to `LOW`, and flags `human_approval = true`.
* **Power Budget Constraint**: If the requested power offset is out of range ($|\Delta P_{\text{RS}}| > 3\text{ dBm}$), a `POWER_BUDGET` violation is generated, any changes are rejected, and simulated metrics revert to base levels.
* **Handover Capacity Gate**: If $\Delta H_{\text{A3}} < -2\text{ dB}$ is requested without passing a valid neighbor cell utilization load (`neighbour_prb`), a safety warning is triggered. If `neighbour_prb >= 70%` is passed, the target cell release is blocked to prevent cascading overload on neighboring cells.
* **Simultaneous Parameter Constraint**: Adjusting multiple parameters at once downgrades simulation confidence to `LOW` and flags `human_approval = true`.

---

## 17. Forecast Module

The short-term predictive forecasting system is managed by [DataPipeline/build_forecasts.py](DataPipeline/build_forecasts.py), projecting performance trends $48$ hours into the future.

### 17.1 Mathematical Model: Seasonal Baseline

The forecasting system uses a seasonal baseline model:

* **Forecast Calculation**:
  $$\hat{Y}_{t} = 0.70 \times \bar{Y}_{\text{hour}(t)} + 0.30 \times Y_{\text{latest}}$$
  where:
  * $\bar{Y}_{\text{hour}(t)}$: is the historical mean for that specific hour of the day over the last $14$ days.
  * $Y_{\text{latest}}$: is the most recent observed value, preserving recent trend direction.
* **Interval Bounds Formulation**:
  $$\text{Interval Bounds} = \hat{Y}_{t} \pm 1.96 \times \sigma_{\text{hour}(t)}$$
  where:
  * $\sigma_{\text{hour}(t)}$: is the historical standard deviation for that specific hour of the day over the last $14$ days.

All lower bounds are clamped to $\ge 0$ to prevent negative predictions.

### 17.2 Projected Risk Categorization

Using the forecasted metrics, cells and sites are flagged with risk levels to help teams proactively manage capacity constraints:

* **Critical**: Projected physical resource block average load $\ge 90\%$.
* **High**: Projected average load $\ge 85\%$.
* **Medium**: Projected load $\ge 70\%$.
* **Low**: Projected load is below $70\%$.

---

## 18. Human-in-the-Loop and Safety

The platform is designed to assist engineering teams with operations support, emphasizing **Human-in-the-Loop** control to ensure network safety:

1. **Closed-Loop Isolation**: The platform does not directly apply modifications or execute scripts on production hardware.
2. **Explicit Simulated approvals**: Parameter simulations with low confidence scores (such as combined power/tilt changes or tilt changes exceeding $10^\circ$) trigger manual validation flags.
3. **Actionable Explanations**: Recommendations require formal verification by a human operator, serving as an operations safety gate before network changes are deployed.

---

## 19. Analytical Constraints

The system's operational scope is defined by several technical characteristics:
* **Batch Telemetry**: Analyzes batch historical aggregates rather than real-time data streaming.
* **Sousse Extraction Scope**: geographical visualization covers cells in the Sousse, Tunisia area.
* **Digital Twin Approximations**: Utilizes mathematical representations of RF behaviors and empirical 3GPP coefficients rather than running a full ray-tracing signal simulator.
* **Context Bounds**: AI and RAG diagnostics depend directly on the specific telemetry provided and the quality of the ingested training corpus.

---

## 20. Future Improvements

Future developments for the platform include:
* **Real-time Streaming**: Integrating Apache Kafka or Spark to stream live performance counters directly into the ingestion pipeline.
* **Multi-Carrier Optimization**: Expanding the Digital Twin to evaluate inter-frequency handovers and multi-carrier load balancing.
* **Autonomous closed-loop testing**: Integrating automated ticket resolution workflows to safely verify network updates during off-peak hours.
* **Advanced Propagations**: Standardizing 3D ray-tracing calculations using Digital Elevation Models (DEM) inside the coverage simulation.

---

## 21. Report-Ready Summary

### 21.1 Core Synthesis Table

| System Layer | Primary Technical Stack | Key Implementation Files | Key Mathematical/Logical Rules Implemented |
| :--- | :--- | :--- | :--- |
| **Data Ingestion** | Python 3.10, PyArrow, Pandas | [DataPipeline/normalize_4g_5g.py](DataPipeline/normalize_4g_5g.py) | - Percentage clamping to $[0, 100]$<br>- Critical KPI coverage tracking (`data_quality_score`) |
| **KPI Calculations** | Embedded DuckDB SQL Engine | [DataPipeline/build_kpi_aggregates.py](DataPipeline/build_kpi_aggregates.py) | - Composite Health Score ($40\%$ Congestion, $30\%$ Experience, $20\%$ Coverage, $10\%$ Efficiency)<br>- Dynamic 5G constraint adjusters |
| **Trend Forecasts**| Seasonal Baseline Algorithms | [DataPipeline/build_forecasts.py](DataPipeline/build_forecasts.py) | - Moving target: $70\%$ same-hour mean, $30\%$ latest observed value<br>- $95\%$ statistical confidence margins ($1.96\sigma$) |
| **Digital Twin** | Physical Cause-Effect Engine | [DigitalTwin/simulation.js](DigitalTwin/simulation.js) | - $\text{RSRP}_{\text{tilt}} = -1.5\text{ dBm}/^\circ$<br>- $3\text{ dBm}$ hardware restriction guidelines<br>- A3 handoff validation |
| **Interactive AI** | Flask Proxy, Ollama RAG store | [AnalysisAgent/agent.py](AnalysisAgent/agent.py) | - Semantic cosine retrieval using MiniLM embeddings<br>- Grounded context prompts featuring source citations |
| **Map Rendering** | Leaflet Geometry Rendering | [Frontend/src/pages/CellMap.js](Frontend/src/pages/CellMap.js) | - Wedge construction models ($120\text{m}$, $60^\circ$ azimuth vectors)<br>- Zooming maps to Sousse geographical centers |
