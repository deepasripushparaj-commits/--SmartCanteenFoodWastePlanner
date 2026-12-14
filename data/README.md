# Synthetic Dataset Directory

Place your **60-record synthetic example CSV** file inside this folder (for example: `data/synthetic_canteen_data.csv`).

## Important Data Labeling Policy
- All records in this directory are **synthetic example data** created for academic/internship MVP demonstration.
- Do **not** claim real-world canteen accuracy from models trained on synthetic data.
- Do **not** insert fabricated "real-world" records.

## Expected Core Fields for Upcoming Ingestion Stage
- `record_date` (YYYY-MM-DD)
- `item_code` / `item_name` / `category`
- `meal_session` (`breakfast`, `lunch`, `snacks`, `dinner`)
- `prepared_qty`, `sold_qty`, `leftover_qty`, `adjustment_qty`, `adjustment_reason`
- `is_stock_out` (`true`/`false`)
- `weather_condition`, `temperature_c`, `rainfall_mm`
- `college_event_name`, `college_event_type`, `expected_attendance_delta_pct`
