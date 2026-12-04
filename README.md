# Digital License Royalty Auditor (LRAC)

An automated licensing compliance and royalty auditing platform that reconciles complex content licensing contracts against streaming play logs and payout records to detect underpayments, overpayments, territory breaches, and expired-window streams.

**Live Deployment:** [https://royalty-auditor.vercel.app](https://royalty-auditor.vercel.app)

---

## Tech Stack

- **Backend**: Python, FastAPI, SQLAlchemy, `pdfplumber`, `psycopg` (PostgreSQL) / SQLite fallback
- **Frontend**: React 19, Vite 8, Tailwind CSS v4, Chart.js (`react-chartjs-2`), Lucide Icons, `pdfjs-dist`, PapaParse, Axios
- **AI & Audit Engine**:
  - **8-Agent Audit Pipeline**: Automated ingestion, contract rule parsing, log aggregation, tiered royalty reconciliation, territory/expiry compliance validation, discrepancy classification (`OK`, `UNDERPAID`, `OVERPAID`), and **Good vs. Error** summary verification
  - **Natural Language Query (NLQ)**: Live PostgreSQL/SQLite query engine (`NLQService`) with optional Gemini REST synthesis (`gemini-3.5-flash-lite` default, configurable via `GEMINI_MODEL`) when `GEMINI_API_KEY` is configured
- **Deployment**: Vercel (`@vercel/static-build` for `frontend/dist` + `@vercel/python` serverless entrypoint at `api/index.py`)

---

## Repository Structure

```text
royalty-auditor/
├── api/
│   └── index.py                 # Vercel Python serverless entrypoint (FastAPI ASGI)
├── backend/
│   ├── app/
│   │   ├── main.py              # FastAPI app, middleware, router registration, /health & /test-db
│   │   ├── db.py                # PostgreSQL / SQLite connection & URL sanitization
│   │   ├── helpers.py           # Shared query helpers
│   │   ├── models/schema.py     # SQLAlchemy ORM models
│   │   ├── routes/              # API routers (contracts, logs, payments, audit, analytics, violations, pdf_contract, exports, admin, ai)
│   │   └── services/            # Business logic (audit_service, analytics_service, nlq_service, pdf_service, etc.)
│   ├── generate_data.py         # Synthetic dataset generator (contracts, logs, payments)
│   ├── reseed_db.py             # Database seeding & initial audit script
│   └── requirements.txt         # Local backend dependencies
├── frontend/
│   ├── src/
│   │   ├── App.jsx              # Sidebar shell & React Router routes
│   │   ├── api.js               # Axios client (/api in production & Vite proxy)
│   │   └── pages/               # Dashboard, Contracts, Logs, Payments, Audit Results, Violations, Agent Trace, AI Capabilities
│   ├── vite.config.js           # Vite + Tailwind v4 + /api -> localhost:8000 proxy
│   └── package.json
├── package.json                 # Root build script for Vercel static build
├── requirements.txt             # Root Python dependencies for Vercel serverless build
└── vercel.json                  # Vercel builds & /api routing configuration
```

---

## Quick Start (Local Development)

### 1. Backend Setup

```powershell
cd backend
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- Uses `backend/lrac.db` (SQLite) automatically if no Postgres environment variable is set.
- FastAPI interactive docs are available at `http://localhost:8000/docs`.

### 2. Optional: Generate & Seed Sample Data

```powershell
cd backend
python generate_data.py
python reseed_db.py
```

### 3. Frontend Setup

In a separate terminal:

```powershell
cd frontend
npm install
npm run dev
```

- Open the Vite dev URL shown in the terminal (by default [http://localhost:5173](http://localhost:5173)).
- Requests to `/api/*` are automatically proxied to `http://localhost:8000` via `frontend/vite.config.js`.

---

## Environment Variables

| Variable | Required | Description |
| :--- | :--- | :--- |
| `POSTGRES_URL` / `DATABASE_URL` / `POSTGRES_URL_NON_POOLING` | Production | PostgreSQL connection string (e.g., Neon). Falls back to SQLite locally (`backend/lrac.db`) or `/tmp/lrac.db` on Vercel if unset. |
| `GEMINI_API_KEY` (or `GOOGLE_API_KEY`) | Optional | Enables `gemini+sql` mode for natural-language synthesis over verified SQL query results. Without it, `/api/ai/nlq` runs in live `sql-engine` mode. |
| `GEMINI_MODEL` | Optional | Overrides the primary Gemini model (defaults to `gemini-3.5-flash-lite`, with automatic fallback). |
| `VITE_API_URL` | Optional | Custom frontend API base URL override. |

---

## Application Views & Key Features

| Route | View | Highlights |
| :--- | :--- | :--- |
| `/` | **Summary Dashboard** | Portfolio compliance KPIs, financial leakage breakdown, studio/content/region charts, and category filters. |
| `/contracts` | **Active Contracts** | Searchable contract table, CSV/PDF contract upload (`pdfjs-dist` + `pdfplumber`), inline edits, and soft deletion. |
| `/removed` | **Removal History** | View and restore soft-deleted contracts. |
| `/logs` | **Streaming Logs** | Playback telemetry viewer and CSV ingestion. |
| `/payments` | **Usage Payments** | Royalty payout ledger and CSV ingestion. |
| `/results` | **Audit Results** | Reconciled expected vs. paid amounts, discrepancy deltas, and status classification (`OK`, `UNDERPAID`, `OVERPAID`). |
| `/violations` | **Compliance Violations** | Filterable violation log and breakdown by rule breach (e.g., territory/expiry). |
| `/trace` | **AI Agent Trace** | Interactive 8-agent audit pipeline stepper with a **Good vs. Error Breakdown** separating clean contracts from contracts with discrepancies or violations. |
| `/extensions` | **AI Capabilities** | Live Natural Language Query (NLQ) chat backed by PostgreSQL + Gemini synthesis, inline evidence tables, and platform capability cards. |

---

## Core API Endpoints

> In local development, endpoints are served directly on `http://localhost:8000/...` (or via Vite proxy at `/api/...`). On Vercel, all API routes are mounted under `/api/...`.

- **Health & DB**: `GET /health`, `GET /test-db`
- **Contracts**: `GET /contracts`, `GET /contracts/removed`, `POST /contracts/upload`, `POST /contracts/upload-batch`, `PUT /contracts/{contract_id}`, `DELETE /contracts/{contract_id}`, `POST /contracts/{contract_id}/restore`
- **PDF Ingestion**: `POST /pdf/upload`
- **Logs & Payments**: `GET /logs`, `POST /logs/upload`, `GET /payments`, `POST /payments/upload`
- **Audit Execution**: `POST /audit/run`, `POST /audit/run-step`, `GET /audit/results`
- **Analytics & Violations**: `GET /analytics/summary`, `GET /violations`, `GET /violations/summary`
- **AI & NLQ**: `GET /ai/status`, `POST /ai/nlq`
- **Exports & Admin**: `GET /export/audit_results.csv`, `GET /export/violations.csv`, `GET /export/contracts_text.txt`, `GET /export/config.json`, `POST /admin/reset-dataset`

---

## Deploying to Vercel

`vercel.json` builds the Vite frontend into `frontend/dist` and deploys `api/index.py` as a Python serverless function:

1. Connect the repository in Vercel.
2. Add `POSTGRES_URL` (or `DATABASE_URL`) and optionally `GEMINI_API_KEY` in **Project Settings → Environment Variables**.
3. Push to `main` (or trigger a redeploy in Vercel) to apply updated builds and environment variables.
