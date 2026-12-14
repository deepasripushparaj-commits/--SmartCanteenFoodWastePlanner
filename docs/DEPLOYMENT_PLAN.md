# Deployment Preparation Plan (Presentation Deadline Ready)

Target: Live, reliable online deployment of Frontend, Flask Backend, and MySQL Database before Monday/Tuesday presentation.

## Recommended Fast-Track Cloud Stack (Free / Student-Friendly Tiers)

| Layer | Recommended Host | Why It Fits This Deadline |
|---|---|---|
| **MySQL Database** | **Aiven for MySQL** or **Railway MySQL** or **TiDB Cloud Serverless** | Managed MySQL 8.x compatible, public TLS endpoint, no local port-forwarding needed |
| **Python Flask Backend** | **Render** (Web Service) or **Railway** | Native Python + Gunicorn support, `render.yaml` ready, `/api/health` health check |
| **React + Vite Frontend** | **Vercel** or **Netlify** | Zero-config Vite static hosting, instant HTTPS, custom env vars (`VITE_API_BASE_URL`) |

## Step-by-Step Deployment Checklist

### 1. Provision Cloud MySQL Database
1. Create a free MySQL 8 service (e.g., Aiven or Railway).
2. Download the CA certificate if TLS is required (save path/contents for `MYSQL_SSL_CA` if using Aiven).
3. Run `database/schema.sql` against the cloud MySQL instance using MySQL Workbench or PowerShell:
   ```powershell
   Get-Content database\schema.sql -Raw | & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -h <CLOUD_HOST> -P <CLOUD_PORT> -u <CLOUD_USER> -p
   ```
4. Verify all 8 tables exist (`SHOW TABLES;`).

### 2. Deploy Flask Backend (Render)
1. Push repository to GitHub (confirm `.env` and `backend/.env` are NOT tracked).
2. Create a new Render Web Service pointing to `backend/` (or use `deployment/render.yaml`):
   - Build command: `pip install -r requirements.txt`
   - Start command: `gunicorn "app:create_app()" --bind 0.0.0.0:$PORT --workers 2`
   - Health check path: `/api/health`
3. Configure environment variables in Render Dashboard:
   - `FLASK_ENV=production`
   - `FLASK_DEBUG=0`
   - `SECRET_KEY=<random-64-char-string>`
   - `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE`
   - `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`
4. Open `https://<your-backend>.onrender.com/api/health` and verify `"status": "ok"` and `"database.status": "connected"`.

### 3. Deploy React Frontend (Vercel)
1. Import GitHub repository into Vercel and set **Root Directory** to `frontend`.
2. Build Command: `npm run build` | Output Directory: `dist`.
3. Add Environment Variable in Vercel:
   - `VITE_API_BASE_URL=https://<your-backend>.onrender.com`
4. Copy `deployment/vercel.json` to `frontend/vercel.json` when adding client-side routing.
5. Deploy and verify the live Frontend connects to `/api/health` without CORS errors.

### 4. Pre-Presentation Verification (Sunday Night)
- Confirm cloud MySQL holds the imported 60-record synthetic dataset (`is_synthetic = TRUE`).
- Confirm Render backend is awake 15 minutes before the presentation (free tiers sleep after inactivity).
- Keep a local Windows fallback ready (`run.py` + Vite dev server + local MySQL 8.0) in case campus Wi-Fi blocks outbound ports.
