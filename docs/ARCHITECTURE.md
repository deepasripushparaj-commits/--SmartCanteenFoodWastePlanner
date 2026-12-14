# System Architecture Overview

## Stack
- **Frontend**: React 18 + Vite + Tailwind CSS + Recharts
- **Backend**: Python Flask (`app` factory) + Flask-CORS + PyMySQL
- **Database**: MySQL 8.0+ (8 core tables in `database/schema.sql`)
- **ML Pipeline (Stage 3)**: Pandas, NumPy, Scikit-learn, Joblib (`ml_models/`)

## Core MVP Modules (Planned Sequence)
1. **Stage 1 (Completed in Foundation)**: Project skeleton, MySQL schema, Flask `/api/health`, React-to-Flask connectivity, deployment plan.
2. **Stage 2**: CSV ingestion for the 60-record synthetic dataset + **Inventory Reconciliation** (`prepared = sold + leftover + adjustment`) + Food items / Weather / Events APIs.
3. **Stage 3**: **AI Demand Forecasting** (baseline vs ML with stock-out censorship handling) + **Prediction Uncertainty** + **Safe Preparation Quantity**.
4. **Stage 4**: **Waste & Lost-Sales Cost Simulator**, **Manager Override**, **Weather & Event Impact Analyzer**, **Smart Stock Alerts**, and interactive Recharts dashboards.
5. **Stage 5**: End-to-end testing, cloud MySQL + Render + Vercel deployment, and presentation rehearsal.
