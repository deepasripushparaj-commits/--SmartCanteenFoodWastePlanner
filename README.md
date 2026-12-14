# Smart Canteen Food Waste Planner

An internship MVP application for college canteen inventory reconciliation, ML-based demand forecasting with stock-out censoring, safe food preparation quantity recommendations, waste and lost-sales cost simulation, weather/event impact analysis, food waste hotspot analysis, smart stock alerts, and Manager/Staff access control.

> **Important Synthetic Data Notice:**
> Historical sales, weather, and college event baseline records (`60` synthetic records in `data/synthetic_canteen_sales_60.csv`) are explicitly labeled **synthetic example data** (`is_synthetic = TRUE`). They demonstrate the ML pipeline and decision analytics and do **not** represent real-world canteen forecasting accuracy.

---

## Tech Stack

- **Frontend:** React 18 + Vite + Tailwind CSS (warm orange, cream, and dark espresso theme) + Recharts
- **Backend:** Python Flask + Flask-CORS + PyMySQL + Werkzeug Security + ItsDangerous
- **Database:** MySQL 8.0+ (`smart_canteen_db`, MySQL only)
- **Machine Learning:** Pandas, NumPy, Scikit-learn, SciPy, Joblib (`ml_models/`)

---

## Implemented Modules (12-Item Sidebar)

1. **Dashboard:** Campus canteen hero banner (`"Smart Canteen – Good Food • Smart Planning • Zero Waste"`), Today's/Latest Sales, Predicted Food Demand, Total Food Waste, Stock Alerts, and live Recharts charts.
2. **Food Items:** Category-filtered food cards (`Breakfast`, `Lunch`, `Snacks`, `Beverages`) with individual photographs, pricing, available stock, stock status, Add/Edit/Photo Upload/Delete actions.
3. **Inventory & Stock:** Stock status tracking (`In Stock`, `Low Stock`, `Out of Stock`), reorder thresholds, shelf life, and quick stock updates.
4. **Sales & Reconciliation:** Simple manual **Daily Sales Entry Form** (Food Item, Prepared, Sold, Leftover — no daily CSV required), automatic waste & `prepared = sold + leftover + adjustment` reconciliation, closure-day flag (`NFR-03`), plus optional bulk CSV import.
5. **AI Demand Forecast:** Baseline vs. ML models (Ridge, Random Forest, Gradient Boosting) with Leave-One-Day-Out CV, stock-out censoring (`AT-01`), uncertainty intervals, shelf-life food-safety caps (`NFR-01`), and Manager/Staff overrides (`FR-05`).
6. **Weather & Events:** Weather & college event management, impact charts, and event cancellation toggle (`AT-02`).
7. **Smart Stock Alerts:** Low-stock, stock-out risk, overproduction risk, reconciliation mismatch, and weather/event surge alerts with resolution workflow.
8. **Food Waste Analyzer:** Item-level, session-level, and date-level food waste hotspot ranking and actionable insights.
9. **Cost Simulator:** Policy simulation (`Conservative`, `Balanced ML`, `Aggressive`, `Baseline`, `Custom`) with adjustable Shortage Penalty Multiplier (`AT-03`) and declared cost assumptions/time horizon (`NFR-02`).
10. **Reports:** Consolidated evidence report matching `Mini Project 1.pdf` (reconciliation, ML metrics, 3 error examples, cost assumptions, overrides, acceptance tests).
11. **User Management:** Main Manager creates, edits, deletes Canteen Staff accounts and issues one-time recovery codes (no public self-registration).
12. **Settings:** User profile, self password change, and live Flask/MySQL health status.

---

## Windows PowerShell Setup & Run Commands

### 1. Apply Schema & Migrations (MySQL 8.0+)
If setting up from scratch on a fresh MySQL instance:
```powershell
cd D:\Document\Cybernaut\SmartCanteenFoodWastePlanner
Get-Content database\schema.sql -Raw | & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p
Get-Content database\migrations\001_full_mvp_upgrade.sql -Raw | & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p
```
*(Or run `backend\.venv\Scripts\python.exe backend\app\migrate.py` inside `backend/` after configuring `backend\.env`.)*

### 2. Configure `.env` Files
```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```
Edit `backend\.env` with your MySQL credentials (`MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE=smart_canteen_db`, `SECRET_KEY`).

### 3. Run Python Flask Backend (Terminal 1)
```powershell
cd D:\Document\Cybernaut\SmartCanteenFoodWastePlanner\backend
.\.venv\Scripts\python.exe run.py
```
Backend runs on `http://127.0.0.1:5000`.

### 4. Run React + Vite Frontend (Terminal 2)
```powershell
cd D:\Document\Cybernaut\SmartCanteenFoodWastePlanner\frontend
npm run dev
```
Frontend runs on `http://localhost:5173`.

### 5. First-Time Login & Staff Setup
1. Open `http://localhost:5173` in your browser.
2. When no Manager exists yet, complete the **Initial Main Manager Setup** form using your email ID and chosen permanent password.
3. Once signed in, open **User Management** in the sidebar to create authorized **Canteen Staff** accounts (both roles have full access to operational modules; only Main Manager manages user accounts).
4. If the Main Manager forgets their password locally, run:
   ```powershell
   cd D:\Document\Cybernaut\SmartCanteenFoodWastePlanner\backend
   .\.venv\Scripts\python.exe reset_password.py <manager-email>
   ```
