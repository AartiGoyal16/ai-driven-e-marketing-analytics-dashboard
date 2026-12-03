# AI-Driven Marketing Analytics & Predictive ROI Platform

A distributed, production-grade marketing analytics and predictive ROI forecasting platform built on a decoupled microservices architecture. Designed for enterprise marketing teams and data-driven advertisers, the platform isolates high-throughput client requests from heavy machine learning computations, providing on-demand campaign ROI forecasting, dynamic performance analytics, prescriptive AI budget recommendations, what-if elasticity simulation, prediction history vs. actual ROI tracking, role-based access control, and high-speed Redis caching.

---

## 🏗️ Architecture & System Design

```text
                               ┌────────────────────────────────┐
                               │        Next.js Frontend        │
                               │           (Port 3000)          │
                               │  Interactive Charts, What-If,  │
                               │  Recommendation, Admin Panel   │
                               └───────────────┬────────────────┘
                                               │
                                               │ GraphQL / Cookie Auth
                                               v
                               ┌────────────────────────────────┐
                               │       Node.js API Gateway      │
                               │           (Port 4000)          │
                               │  Apollo Server, RBAC, Validate │
                               └───────┬────────────────┬───────┘
                                       │                │
                     Redis Cache (TTL) │                │ REST API
                                       v                v
                            ┌─────────────┐    ┌──────────────────────────────┐
                            │ Redis Cache │    │      Python AI/ML Engine     │
                            │ (Port 6379) │    │          (Port 8000)         │
                            │ Cache & TTL │    │ Multi-Model Auto-Selection,  │
                            └─────────────┘    │   Confidence Intervals, CI   │
                                       │       └──────────────────────────────┘
                                       │ SQL Persistence
                                       v
                            ┌─────────────────────┐
                            │    PostgreSQL DB    │
                            │     (Port 5432)     │
                            │ campaigns, metrics, │
                            │ users, pred_history │
                            └─────────────────────┘
```

---

## 🚀 Repository Architecture & Microservices Breakdown

| Service | Tech Stack | Port | Primary Responsibilities |
| :--- | :--- | :--- | :--- |
| **`frontend/`** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS, Apollo Client, Vitest | **`3000`** | Responsive glassmorphic dashboard featuring campaign CRUD, dynamic SVG analytics charts, What-If elasticity simulator, Prescriptive AI recommendations, Prediction history with actual ROI tracking, drill-down analytics, report exporter (CSV/JSON/PDF), and Admin console. |
| **`api-gateway/`** | Node.js, Express, Apollo Server, GraphQL, JWT, Redis Client, `pg`, Jest | **`4000`** | Central GraphQL gateway enforcing Role-Based Access Control (Admin vs User), strict input validation, resilient fallback heuristics when ML or Redis is offline, Redis cache invalidation on mutations, pagination, and database persistence. |
| **`ml-engine/`** | Python 3, FastAPI, Scikit-Learn, Pandas, NumPy, Uvicorn, Pytest | **`8000`** | Machine learning microservice trained on a multi-feature marketing dataset (2,500+ records) with an 80/20 train/test split. Automatically benchmarks Random Forest, Ridge Regression, and Gradient Boosting based on out-of-sample RMSE/R², outputting 95% confidence intervals, what-if elasticity curves, and prescriptive recommendations. |
| **Redis** | Redis 7 Alpine (Dockerized) | **`6379`** | In-memory key store (`prediction:{platform}:{budget}:{status}...`) with 3,600s TTL, automatic pattern invalidation on campaign changes, and live hit-rate telemetry monitoring. |
| **PostgreSQL** | PostgreSQL 15 Alpine (Dockerized) | **`5432`** | Primary relational database storing `campaigns`, `daily_metrics`, `users`, and `prediction_history` with indexed queries and relational constraints. |

---

## ✨ Core Features & Implementations

### 1. Machine Learning Engine (Priority 1)
- **Multi-Feature Marketing Dataset**: 2,500+ observations capturing campaign duration, impressions, clicks, spend, conversions, CTR, CPC, target audience segments, campaign objectives, geography, and seasonality quarters.
- **Train/Test Split**: 80% train, 20% test split ensuring valid out-of-sample generalization.
- **Evaluation Metrics**: Comprehensive calculation of **MAE**, **MSE**, **RMSE**, and **$R^2$ Score** across ROI, clicks, and conversion regressions.
- **Multi-Model Comparison**: Evaluates Random Forest, Ridge Regression, and Gradient Boosting side-by-side, automatically deploying the top-performing model.
- **Statistical Confidence Intervals**: Tree ensemble variance estimating standard error and 95% Confidence Intervals (`[lower_bound, upper_bound]`).
- **What-If Elasticity Simulator**: Multi-tier budget scenario simulation ($500 to $50,000) identifying optimal investment points before diminishing returns set in.
- **Prescriptive Recommendation Engine**: Recommends optimal budget windows and identifies platforms with competitive advantages (e.g., "Google Ads projected to outperform YouTube by +13.0% ROI").

### 2. Analytics & Dynamic Dashboard (Priority 2 & 7)
- **Dynamic Average Predicted ROI**: Dynamically calculated from database forecasts and active campaigns rather than static placeholders.
- **Interactive SVG Charts**: Responsive dark-mode charts for Spend Over Time, Clicks & Conversions, CTR % & CPC $ efficiency curves, and Platform Breakdown.
- **Campaign Drill-Down**: In-depth inspection modal revealing individual campaign telemetry, lifetime totals, and daily historical logs.
- **Date Filtering**: Real-time filtering across Today, Last 7 Days, Last 30 Days, or Custom Date Ranges.
- **Head-to-Head Platform Comparison**: Comparative matrix tracking Spend, Impressions, Clicks, CTR, CPC, Conversions, and Realized ROI across Google, Meta, LinkedIn, TikTok, and YouTube.
- **Prediction History & Actual ROI Tracker**: Log historical predictions and record post-campaign **Actual Realized ROI** with automatic variance calculation (+0.12x delta).
- **Report Exporters**: 1-click downloads for CSV, structured JSON, and print-ready high-resolution PDF reports.
- **Admin Management Console**: Dedicated dashboard tab for managing user accounts, toggling roles (Admin vs User), and monitoring Redis cache hit rates.

### 3. Backend & Security Architecture (Priority 3 & 4)
- **Role-Based Access Control (RBAC)**: Strict separation between `admin` (campaign deletion, user management, system telemetry) and `user` privileges.
- **Input Validation**: Rejection of negative/excessive budgets, non-whitelisted ad platforms, or empty campaign names.
- **Resilient Fallback Heuristics**: Automatic graceful degradation to baseline platform heuristics if the Python ML microservice or Redis goes offline.
- **Cache Invalidation**: Automatic deletion of invalidated cache patterns whenever campaigns are created, updated, or removed.
- **Database Schema**: Modernized `daily_metrics` table with composite indexes on `campaign_id` and `date`, plus dedicated `prediction_history` table.

### 4. Automated Testing & Production Readiness (Priority 5 & 6)
- **Automated Test Suites**:
  - Python / Pytest: `ml-engine/test_ml_engine.py` (10 passing tests)
  - Node / Jest: `api-gateway/tests/api.test.js` (9 passing tests)
  - Next.js / Vitest: `frontend/src/__tests__/components.test.tsx` (6 passing tests)
- **Dockerization**: Independent production Dockerfiles for `ml-engine`, `api-gateway`, and `frontend`, plus a consolidated 5-service `docker-compose.yml`.
- **CI/CD Pipeline**: GitHub Actions workflow (`.github/workflows/ci.yml`) automatically executing all 3 test suites, building the Next.js production bundle, and validating Docker configurations on every push or pull request.

---

## 🛠️ Quick Start & Local Development

### Option A: Complete Docker Compose (Recommended)

To run all 5 services with one command:
```bash
# 1. Copy environment template
cp .env.example .env

# 2. Build and start all services
docker compose up --build -d

# 3. View running containers
docker compose ps
```

Visit the dashboard at **`http://localhost:3000`**

---

### Option B: Local Microservices Development

#### 1. Start Infrastructure (PostgreSQL & Redis)
```bash
docker compose up postgres redis -d
```

#### 2. Start Python ML Engine
```bash
cd ml-engine
venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```

#### 3. Start Node.js API Gateway
```bash
cd api-gateway
npm install
node config/setupDB.js    # Run database migration and seed data
npm run dev
```

#### 4. Start Next.js Frontend
```bash
cd frontend
npm install
npm run dev
```

Visit the frontend dashboard at **`http://localhost:3000`**

---

## 🧪 Running Automated Tests

```bash
# 1. ML Engine (Pytest)
cd ml-engine
pytest test_ml_engine.py -v

# 2. API Gateway (Jest)
cd api-gateway
npm test

# 3. Frontend (Vitest)
cd frontend
npm test
```

---

## 📦 Kaggle Dataset Integration (Placeholder & Workflow)

The platform is pre-configured to ingest an external marketing campaign dataset from Kaggle once selected, without deleting or overwriting existing `historical_demo` or `preview_tracking` records.

### 1. Reserved Placeholders & Directory

- **Expected CSV Directory**: [`data/external/kaggle/`](data/external/kaggle/README.md)
- **Column Mapping Template**: [`data/external/kaggle/mapping.example.json`](data/external/kaggle/mapping.example.json)
- **Reserved Environment Variables** (see `.env.example`, `api-gateway/.env.example`, `ml-engine/.env.example`):
  - `KAGGLE_DATASET_URL`: Placeholder for the selected Kaggle dataset URL.
  - `KAGGLE_DATASET_FILE`: Filename of the downloaded CSV inside `data/external/kaggle/`.
  - `DATA_SOURCE`: Source identifier (`historical_demo`, `kaggle_import`, or `preview_tracking`).
  - `DATASET_VERSION`: Version or import tag (e.g. `v1-kaggle-2026-12`).
  - `MODEL_VERSION`: Model identifier used to version Redis prediction cache keys.

### 2. How to Integrate a Kaggle Dataset Later

1. Download your chosen Kaggle CSV into `data/external/kaggle/<your-file>.csv`.
2. Copy `data/external/kaggle/mapping.example.json` to `data/external/kaggle/mapping.json` and map the CSV column headers to internal fields (`null` for absent columns).
3. Run the **ML Schema Suitability Report** (read-only; does not alter or retrain the active model):
   ```bash
   cd ml-engine
   venv\Scripts\python.exe dataset_validator.py --file ../data/external/kaggle/<your-file>.csv --mapping ../data/external/kaggle/mapping.json
   ```
4. Dry-run and then import validated records into PostgreSQL via the ingestion pipeline:
   ```bash
   cd api-gateway
   node scripts/ingestKaggleCsv.js --file <your-file>.csv --mapping ../data/external/kaggle/mapping.json --source kaggle_import --version v1-kaggle --dry-run
   node scripts/ingestKaggleCsv.js --file <your-file>.csv --mapping ../data/external/kaggle/mapping.json --source kaggle_import --version v1-kaggle
   ```

Every imported campaign, daily metric, and audit entry retains `data_source`, `dataset_version`, and `imported_at` provenance and is labeled distinctly on the dashboard.
