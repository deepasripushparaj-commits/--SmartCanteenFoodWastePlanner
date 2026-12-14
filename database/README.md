# MySQL Database Setup

This project uses **MySQL 8.0+ only** (SQLite is intentionally not used).

## Schema Tables (`database/schema.sql`)
1. `users` - Canteen managers, staff, and admin accounts
2. `food_items` - Menu items, preparation cost, selling price, shelf life
3. `weather_records` - Daily weather conditions, temperature, rainfall, severity
4. `college_events` - Campus events (exams, fests, holidays, seminars) and attendance delta
5. `daily_sales` - Prepared, sold, leftover, and adjustment quantities with generated `reconciliation_variance` and `is_stock_out` flag
6. `demand_predictions` - Baseline vs ML predictions, uncertainty bounds, safe prep quantity, and cost estimates
7. `stock_alerts` - Smart alerts for stock-out risk, overproduction, reconciliation mismatch, weather/event surges
8. `manager_decisions` - Approved quantities, manual manager overrides, and selected preparation policy

## Apply Schema on Windows PowerShell
```powershell
Get-Content database\schema.sql -Raw | & "C:\Program Files\MySQL\MySQL Server 8.0\bin\mysql.exe" -u root -p
```
