import csv
import io
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
from ..config import Config
from ..db import db_cursor

VALID_MEAL_SESSIONS = ("breakfast", "lunch", "snacks", "dinner")
REQUIRED_CSV_COLUMNS = {
    "record_date",
    "item_code",
    "meal_session",
    "prepared_qty",
    "sold_qty",
    "leftover_qty",
    "adjustment_qty",
}


def _parse_bool(value: Any, default: bool = False) -> bool:
    """Parse boolean strings from CSV or JSON payloads cleanly."""
    if value is None or value == "":
        return default
    if isinstance(value, bool):
        return value
    text = str(value).strip().lower()
    if text in ("true", "1", "yes", "y"):
        return True
    if text in ("false", "0", "no", "n"):
        return False
    raise ValueError(f"Invalid boolean value '{value}'")


def _parse_non_negative_int(value: Any, field_name: str, default: Optional[int] = None) -> int:
    """Parse an integer ensuring it is non-negative."""
    if (value is None or str(value).strip() == "") and default is not None:
        return default
    try:
        parsed = int(float(str(value).strip()))
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field_name} must be an integer, got '{value}'") from exc
    if parsed < 0:
        raise ValueError(f"{field_name} cannot be negative (got {parsed})")
    return parsed


def _parse_time_or_none(value: Any) -> Optional[str]:
    """Validate optional HH:MM or HH:MM:SS time strings."""
    if value is None or str(value).strip() == "":
        return None
    text = str(value).strip()
    for fmt in ("%H:%M:%S", "%H:%M"):
        try:
            dt = datetime.strptime(text, fmt)
            return dt.strftime("%H:%M:%S")
        except ValueError:
            continue
    raise ValueError(f"stock_out_time must be HH:MM or HH:MM:SS, got '{value}'")


def fetch_food_items_map() -> Dict[str, Dict[str, Any]]:
    """Fetch existing food_items keyed by uppercase item_code."""
    with db_cursor() as cursor:
        cursor.execute(
            """
            SELECT id, item_code, name, category, unit,
                   CAST(prep_cost_per_unit AS DOUBLE) AS prep_cost_per_unit,
                   CAST(selling_price_per_unit AS DOUBLE) AS selling_price_per_unit,
                   shelf_life_hours, is_perishable, is_active,
                   available_qty, reorder_threshold, image_url
            FROM food_items
            ORDER BY id
            """
        )
        rows = cursor.fetchall()
    return {row["item_code"].strip().upper(): row for row in rows}


def list_food_items() -> List[Dict[str, Any]]:
    """Return all food_items sorted by id."""
    return list(fetch_food_items_map().values())


def validate_and_normalize_sales_row(
    raw_row: Dict[str, Any],
    food_items_by_code: Dict[str, Dict[str, Any]],
    enforce_zero_variance: bool = False,
) -> Dict[str, Any]:
    """Validate a raw CSV/JSON sales row and compute reconciliation fields."""
    date_str = str(raw_row.get("record_date") or datetime.now().date().isoformat()).strip()
    try:
        parsed_date = datetime.strptime(date_str, "%Y-%m-%d").date()
    except ValueError as exc:
        raise ValueError(f"Invalid record_date '{date_str}' (expected YYYY-MM-DD)") from exc

    item_code = str(raw_row.get("item_code") or "").strip().upper()
    food_item = food_items_by_code.get(item_code)
    if not food_item and raw_row.get("food_item_id") is not None:
        fid = int(raw_row["food_item_id"])
        food_item = next((v for v in food_items_by_code.values() if int(v["id"]) == fid), None)
        if food_item:
            item_code = food_item["item_code"]
    if not food_item:
        raise ValueError(f"Unknown food item '{item_code or raw_row.get('food_item_id')}'")

    default_session_by_cat = {
        "Breakfast": "breakfast",
        "Lunch": "lunch",
        "Snacks": "snacks",
        "Beverages": "snacks",
    }
    raw_session = str(raw_row.get("meal_session") or "").strip().lower()
    meal_session = raw_session or default_session_by_cat.get(food_item["category"], "lunch")
    if meal_session not in VALID_MEAL_SESSIONS:
        raise ValueError(
            f"Invalid meal_session '{meal_session}' (allowed: {', '.join(VALID_MEAL_SESSIONS)})"
        )

    prepared_qty = _parse_non_negative_int(raw_row.get("prepared_qty"), "prepared_qty")
    if prepared_qty <= 0:
        raise ValueError("prepared_qty must be greater than 0")

    sold_qty = _parse_non_negative_int(raw_row.get("sold_qty"), "sold_qty")
    leftover_qty = _parse_non_negative_int(raw_row.get("leftover_qty"), "leftover_qty", default=0)
    adjustment_qty = _parse_non_negative_int(
        raw_row.get("adjustment_qty"), "adjustment_qty", default=0
    )

    adjustment_reason = str(raw_row.get("adjustment_reason") or "").strip() or None
    if adjustment_qty > 0 and not adjustment_reason:
        raise ValueError("adjustment_reason is required when adjustment_qty > 0")

    is_stock_out = _parse_bool(raw_row.get("is_stock_out"), default=False)
    stock_out_time = _parse_time_or_none(raw_row.get("stock_out_time"))
    if is_stock_out and leftover_qty > 0:
        raise ValueError("leftover_qty must be 0 when is_stock_out is true")

    is_synthetic = _parse_bool(raw_row.get("is_synthetic"), default=True)
    is_closure_day = _parse_bool(raw_row.get("is_closure_day"), default=False)
    closure_reason = str(raw_row.get("closure_reason") or "").strip() or None
    notes = str(raw_row.get("notes") or "").strip() or None

    variance = prepared_qty - (sold_qty + leftover_qty + adjustment_qty)
    if enforce_zero_variance and variance != 0:
        raise ValueError(
            f"Inventory reconciliation failed: prepared ({prepared_qty}) != "
            f"sold ({sold_qty}) + leftover ({leftover_qty}) + adjustment ({adjustment_qty})"
        )

    if variance != 0:
        reconciliation_status = "discrepancy"
    elif adjustment_qty > 0:
        reconciliation_status = "adjusted"
    else:
        reconciliation_status = "matched"

    day_of_week = parsed_date.weekday()  # 0=Monday .. 6=Sunday
    is_weekend = day_of_week >= 5

    return {
        "record_date": parsed_date.isoformat(),
        "food_item_id": food_item["id"],
        "item_code": item_code,
        "item_name": food_item["name"],
        "meal_session": meal_session,
        "prepared_qty": prepared_qty,
        "sold_qty": sold_qty,
        "leftover_qty": leftover_qty,
        "adjustment_qty": adjustment_qty,
        "adjustment_reason": adjustment_reason,
        "reconciliation_status": reconciliation_status,
        "reconciliation_variance": variance,
        "is_stock_out": is_stock_out,
        "stock_out_time": stock_out_time,
        "day_of_week": day_of_week,
        "is_weekend": is_weekend,
        "is_closure_day": is_closure_day,
        "closure_reason": closure_reason,
        "is_synthetic": is_synthetic,
        "notes": notes,
    }


def import_sales_csv_text(
    csv_text: str,
    source_name: str = "uploaded_csv",
    enforce_zero_variance: bool = True,
) -> Dict[str, Any]:
    """Safely validate and import daily sales CSV records, skipping duplicates."""
    reader = csv.DictReader(io.StringIO(csv_text.strip()))
    if not reader.fieldnames:
        raise ValueError("CSV file is empty or missing a header row.")

    normalized_headers = {h.strip() for h in reader.fieldnames if h}
    missing_cols = sorted(REQUIRED_CSV_COLUMNS - normalized_headers)
    if missing_cols:
        raise ValueError(f"CSV is missing required columns: {', '.join(missing_cols)}")

    food_items_by_code = fetch_food_items_map()
    if not food_items_by_code:
        raise RuntimeError("No food_items found in MySQL. Cannot map item_code values.")

    valid_rows: List[Dict[str, Any]] = []
    errors: List[Dict[str, Any]] = []
    seen_in_csv = set()
    csv_duplicates = 0

    for row_num, raw_row in enumerate(reader, start=2):
        cleaned = {k.strip(): v for k, v in raw_row.items() if k is not None}
        if not any(str(v or "").strip() for v in cleaned.values()):
            continue
        try:
            normalized = validate_and_normalize_sales_row(
                cleaned, food_items_by_code, enforce_zero_variance=enforce_zero_variance
            )
            key = (normalized["record_date"], normalized["food_item_id"], normalized["meal_session"])
            if key in seen_in_csv:
                csv_duplicates += 1
                continue
            seen_in_csv.add(key)
            valid_rows.append(normalized)
        except ValueError as exc:
            errors.append({"row": row_num, "error": str(exc)})

    if errors:
        return {
            "status": "validation_failed",
            "source": source_name,
            "total_rows": len(valid_rows) + len(errors) + csv_duplicates,
            "inserted_count": 0,
            "skipped_duplicates_count": csv_duplicates,
            "error_count": len(errors),
            "errors": errors[:25],
        }

    inserted_count = 0
    db_duplicates_count = 0

    with db_cursor(commit=True) as cursor:
        cursor.execute(
            "SELECT record_date, food_item_id, meal_session FROM daily_sales"
        )
        existing_keys = {
            (
                row["record_date"].isoformat()
                if hasattr(row["record_date"], "isoformat")
                else str(row["record_date"]),
                int(row["food_item_id"]),
                str(row["meal_session"]).lower(),
            )
            for row in cursor.fetchall()
        }

        insert_sql = """
            INSERT INTO daily_sales (
                record_date, food_item_id, meal_session,
                prepared_qty, sold_qty, leftover_qty,
                adjustment_qty, adjustment_reason, reconciliation_status,
                is_stock_out, stock_out_time, day_of_week,
                is_weekend, is_synthetic, notes
            ) VALUES (
                %s, %s, %s,
                %s, %s, %s,
                %s, %s, %s,
                %s, %s, %s,
                %s, %s, %s
            )
        """

        to_insert: List[Tuple[Any, ...]] = []
        for item in valid_rows:
            key = (item["record_date"], item["food_item_id"], item["meal_session"])
            if key in existing_keys:
                db_duplicates_count += 1
                continue
            existing_keys.add(key)
            to_insert.append(
                (
                    item["record_date"],
                    item["food_item_id"],
                    item["meal_session"],
                    item["prepared_qty"],
                    item["sold_qty"],
                    item["leftover_qty"],
                    item["adjustment_qty"],
                    item["adjustment_reason"],
                    item["reconciliation_status"],
                    item["is_stock_out"],
                    item["stock_out_time"],
                    item["day_of_week"],
                    item["is_weekend"],
                    item["is_synthetic"],
                    item["notes"],
                )
            )

        if to_insert:
            cursor.executemany(insert_sql, to_insert)
            inserted_count = len(to_insert)

    return {
        "status": "ok",
        "source": source_name,
        "total_rows": len(valid_rows) + csv_duplicates,
        "inserted_count": inserted_count,
        "skipped_duplicates_count": db_duplicates_count + csv_duplicates,
        "error_count": 0,
        "errors": [],
        "synthetic_notice": "Imported records are labeled is_synthetic=TRUE (synthetic example data).",
    }


def import_default_synthetic_csv() -> Dict[str, Any]:
    """Import the bundled 60-record synthetic dataset from data/synthetic_canteen_sales_60.csv."""
    csv_path = Config.DATA_DIR / "synthetic_canteen_sales_60.csv"
    if not csv_path.exists():
        raise FileNotFoundError(f"Synthetic CSV file not found at {csv_path}")
    csv_text = csv_path.read_text(encoding="utf-8")
    return import_sales_csv_text(
        csv_text,
        source_name="data/synthetic_canteen_sales_60.csv",
        enforce_zero_variance=True,
    )


def create_manual_sales_record(payload: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    """Insert a single manual daily sales record with reconciliation and optional stock sync."""
    food_items_by_code = fetch_food_items_map()
    if "is_synthetic" not in payload:
        payload["is_synthetic"] = False
    normalized = validate_and_normalize_sales_row(
        payload, food_items_by_code, enforce_zero_variance=False
    )
    food_item = food_items_by_code[normalized["item_code"]]
    deduct_stock = _parse_bool(payload.get("deduct_stock"), default=True)

    with db_cursor(commit=True) as cursor:
        cursor.execute(
            """
            SELECT id FROM daily_sales
            WHERE record_date = %s AND food_item_id = %s AND meal_session = %s
            """,
            (
                normalized["record_date"],
                normalized["food_item_id"],
                normalized["meal_session"],
            ),
        )
        if cursor.fetchone():
            return {
                "error": (
                    f"Duplicate record: {normalized['record_date']} / "
                    f"{normalized['item_code']} / {normalized['meal_session']} already exists."
                )
            }, 409

        cursor.execute(
            """
            INSERT INTO daily_sales (
                record_date, food_item_id, meal_session,
                prepared_qty, sold_qty, leftover_qty,
                adjustment_qty, adjustment_reason, reconciliation_status,
                is_stock_out, stock_out_time, day_of_week,
                is_weekend, is_closure_day, closure_reason, is_synthetic, notes
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                normalized["record_date"],
                normalized["food_item_id"],
                normalized["meal_session"],
                normalized["prepared_qty"],
                normalized["sold_qty"],
                normalized["leftover_qty"],
                normalized["adjustment_qty"],
                normalized["adjustment_reason"],
                normalized["reconciliation_status"],
                normalized["is_stock_out"],
                normalized["stock_out_time"],
                normalized["day_of_week"],
                normalized["is_weekend"],
                normalized["is_closure_day"],
                normalized["closure_reason"],
                normalized["is_synthetic"],
                normalized["notes"],
            ),
        )
        new_id = cursor.lastrowid

        if deduct_stock:
            cursor.execute(
                "UPDATE food_items SET available_qty = GREATEST(0, available_qty - %s) WHERE id = %s",
                (normalized["sold_qty"] + normalized["leftover_qty"], normalized["food_item_id"]),
            )

        if normalized["reconciliation_variance"] != 0:
            cursor.execute(
                """
                INSERT INTO stock_alerts (
                    alert_date, food_item_id, alert_type, severity,
                    message, recommended_action, is_resolved
                ) VALUES (%s, %s, 'reconciliation_mismatch', 'high', %s, %s, FALSE)
                """,
                (
                    normalized["record_date"],
                    normalized["food_item_id"],
                    (
                        f"Reconciliation mismatch for {normalized['item_name']} "
                        f"({normalized['meal_session']}): variance = {normalized['reconciliation_variance']} units."
                    ),
                    "Verify leftover count or document adjustment reason.",
                ),
            )

    normalized["id"] = new_id
    normalized["waste_qty"] = normalized["leftover_qty"]
    normalized["waste_cost"] = round(
        normalized["leftover_qty"] * float(food_item["prep_cost_per_unit"]), 2
    )
    normalized["sales_revenue"] = round(
        normalized["sold_qty"] * float(food_item["selling_price_per_unit"]), 2
    )
    return {"status": "created", "record": normalized}, 201


def reconcile_sales_record(
    sale_id: int,
    leftover_qty: Optional[int],
    adjustment_qty: Optional[int],
    adjustment_reason: Optional[str],
    notes: Optional[str] = None,
    is_closure_day: Optional[bool] = None,
    closure_reason: Optional[str] = None,
) -> Tuple[Dict[str, Any], int]:
    """Update leftover/adjustment/closure-day values and recompute reconciliation status."""
    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT * FROM daily_sales WHERE id = %s", (sale_id,))
        row = cursor.fetchone()
        if not row:
            return {"error": f"Sales record id={sale_id} not found."}, 404

        new_leftover = (
            _parse_non_negative_int(leftover_qty, "leftover_qty")
            if leftover_qty is not None
            else int(row["leftover_qty"])
        )
        new_adjustment = (
            _parse_non_negative_int(adjustment_qty, "adjustment_qty")
            if adjustment_qty is not None
            else int(row["adjustment_qty"])
        )
        new_reason = (
            str(adjustment_reason).strip()
            if adjustment_reason is not None
            else row["adjustment_reason"]
        )
        if new_adjustment > 0 and not new_reason:
            return {"error": "adjustment_reason is required when adjustment_qty > 0."}, 400
        if row["is_stock_out"] and new_leftover > 0:
            return {"error": "leftover_qty must be 0 when record is marked as stock-out."}, 400

        variance = int(row["prepared_qty"]) - (
            int(row["sold_qty"]) + new_leftover + new_adjustment
        )
        if variance != 0:
            new_status = "discrepancy"
        elif new_adjustment > 0:
            new_status = "adjusted"
        else:
            new_status = "matched"

        new_closure = (
            bool(is_closure_day) if is_closure_day is not None else bool(row.get("is_closure_day"))
        )
        new_closure_reason = (
            str(closure_reason).strip() or None
            if closure_reason is not None
            else row.get("closure_reason")
        )
        new_notes = notes.strip() if isinstance(notes, str) and notes.strip() else row["notes"]
        cursor.execute(
            """
            UPDATE daily_sales
            SET leftover_qty = %s,
                adjustment_qty = %s,
                adjustment_reason = %s,
                reconciliation_status = %s,
                is_closure_day = %s,
                closure_reason = %s,
                notes = %s
            WHERE id = %s
            """,
            (
                new_leftover,
                new_adjustment,
                new_reason,
                new_status,
                new_closure,
                new_closure_reason,
                new_notes,
                sale_id,
            ),
        )

    return {
        "status": "updated",
        "id": sale_id,
        "reconciliation_status": new_status,
        "reconciliation_variance": variance,
        "is_closure_day": new_closure,
    }, 200


def get_sales_and_reconciliation(
    record_date: Optional[str] = None,
    item_code: Optional[str] = None,
    meal_session: Optional[str] = None,
    reconciliation_status: Optional[str] = None,
    stock_out_only: bool = False,
) -> Dict[str, Any]:
    """Return filtered sales records joined with item/weather/event context and KPI summary."""
    where_clauses = ["1=1"]
    params: List[Any] = []

    if record_date:
        where_clauses.append("ds.record_date = %s")
        params.append(record_date)
    if item_code:
        where_clauses.append("fi.item_code = %s")
        params.append(item_code.strip().upper())
    if meal_session:
        where_clauses.append("ds.meal_session = %s")
        params.append(meal_session.strip().lower())
    if reconciliation_status:
        where_clauses.append("ds.reconciliation_status = %s")
        params.append(reconciliation_status.strip().lower())
    if stock_out_only:
        where_clauses.append("ds.is_stock_out = 1")

    where_sql = " AND ".join(where_clauses)

    query = f"""
        SELECT
            ds.id,
            CAST(ds.record_date AS CHAR) AS record_date,
            ds.food_item_id,
            fi.item_code,
            fi.name AS item_name,
            fi.category,
            fi.unit,
            CAST(fi.prep_cost_per_unit AS DOUBLE) AS prep_cost_per_unit,
            CAST(fi.selling_price_per_unit AS DOUBLE) AS selling_price_per_unit,
            ds.meal_session,
            ds.prepared_qty,
            ds.sold_qty,
            ds.leftover_qty,
            ds.adjustment_qty,
            ds.adjustment_reason,
            ds.reconciliation_status,
            ds.reconciliation_variance,
            ds.is_stock_out,
            CAST(ds.stock_out_time AS CHAR) AS stock_out_time,
            ds.day_of_week,
            ds.is_weekend,
            ds.is_closure_day,
            ds.closure_reason,
            ds.is_synthetic,
            ds.notes,
            wr.condition_label AS weather_condition,
            CAST(wr.temperature_c AS DOUBLE) AS temperature_c,
            CAST(wr.rainfall_mm AS DOUBLE) AS rainfall_mm,
            wr.weather_severity,
            ce.event_name,
            ce.event_type,
            CAST(ce.expected_attendance_delta_pct AS DOUBLE) AS expected_attendance_delta_pct,
            ce.impact_level AS event_impact_level
        FROM daily_sales ds
        JOIN food_items fi ON fi.id = ds.food_item_id
        LEFT JOIN weather_records wr ON wr.record_date = ds.record_date
        LEFT JOIN college_events ce ON ce.event_date = ds.record_date
        WHERE {where_sql}
        ORDER BY ds.record_date DESC, ds.meal_session ASC, fi.item_code ASC
    """

    with db_cursor() as cursor:
        cursor.execute(query, tuple(params))
        rows = cursor.fetchall()

    total_prepared = sum(int(r["prepared_qty"]) for r in rows)
    total_sold = sum(int(r["sold_qty"]) for r in rows)
    total_leftover = sum(int(r["leftover_qty"]) for r in rows)
    total_adjustments = sum(int(r["adjustment_qty"]) for r in rows)
    total_waste_cost = round(
        sum(int(r["leftover_qty"]) * float(r["prep_cost_per_unit"]) for r in rows), 2
    )
    total_revenue = round(
        sum(int(r["sold_qty"]) * float(r["selling_price_per_unit"]) for r in rows), 2
    )

    matched_count = sum(1 for r in rows if r["reconciliation_status"] == "matched")
    adjusted_count = sum(1 for r in rows if r["reconciliation_status"] == "adjusted")
    discrepancy_count = sum(1 for r in rows if r["reconciliation_status"] == "discrepancy")
    stock_out_count = sum(1 for r in rows if bool(r["is_stock_out"]))
    reconciled_count = matched_count + adjusted_count
    reconciliation_rate_pct = (
        round((reconciled_count / len(rows)) * 100.0, 1) if rows else 0.0
    )

    # Item breakdown and daily trend for Recharts visualization
    by_item: Dict[str, Dict[str, Any]] = {}
    by_date: Dict[str, Dict[str, Any]] = {}

    for r in rows:
        r["is_stock_out"] = bool(r["is_stock_out"])
        r["is_weekend"] = bool(r["is_weekend"])
        r["is_closure_day"] = bool(r.get("is_closure_day"))
        r["is_synthetic"] = bool(r["is_synthetic"])
        r["leftover_cost"] = round(int(r["leftover_qty"]) * float(r["prep_cost_per_unit"]), 2)
        r["revenue"] = round(int(r["sold_qty"]) * float(r["selling_price_per_unit"]), 2)

        code = r["item_code"]
        if code not in by_item:
            by_item[code] = {
                "item_code": code,
                "item_name": r["item_name"],
                "category": r["category"],
                "prepared_qty": 0,
                "sold_qty": 0,
                "leftover_qty": 0,
                "adjustment_qty": 0,
                "waste_cost": 0.0,
                "stock_out_days": 0,
            }
        by_item[code]["prepared_qty"] += int(r["prepared_qty"])
        by_item[code]["sold_qty"] += int(r["sold_qty"])
        by_item[code]["leftover_qty"] += int(r["leftover_qty"])
        by_item[code]["adjustment_qty"] += int(r["adjustment_qty"])
        by_item[code]["waste_cost"] = round(by_item[code]["waste_cost"] + r["leftover_cost"], 2)
        if r["is_stock_out"]:
            by_item[code]["stock_out_days"] += 1

        d = r["record_date"]
        if d not in by_date:
            by_date[d] = {
                "record_date": d,
                "weather_condition": r["weather_condition"] or "N/A",
                "event_name": r["event_name"] or "Regular",
                "prepared_qty": 0,
                "sold_qty": 0,
                "leftover_qty": 0,
                "adjustment_qty": 0,
                "waste_cost": 0.0,
                "revenue": 0.0,
                "stock_outs": 0,
            }
        by_date[d]["prepared_qty"] += int(r["prepared_qty"])
        by_date[d]["sold_qty"] += int(r["sold_qty"])
        by_date[d]["leftover_qty"] += int(r["leftover_qty"])
        by_date[d]["adjustment_qty"] += int(r["adjustment_qty"])
        by_date[d]["waste_cost"] = round(by_date[d]["waste_cost"] + r["leftover_cost"], 2)
        by_date[d]["revenue"] = round(by_date[d]["revenue"] + r["revenue"], 2)
        if r["is_stock_out"]:
            by_date[d]["stock_outs"] += 1

    return {
        "records": rows,
        "summary": {
            "total_records": len(rows),
            "matched_count": matched_count,
            "adjusted_count": adjusted_count,
            "discrepancy_count": discrepancy_count,
            "stock_out_count": stock_out_count,
            "reconciliation_rate_pct": reconciliation_rate_pct,
            "total_prepared": total_prepared,
            "total_sold": total_sold,
            "total_leftover": total_leftover,
            "total_adjustments": total_adjustments,
            "waste_pct": round((total_leftover / total_prepared) * 100.0, 2) if total_prepared else 0.0,
            "total_waste_cost": total_waste_cost,
            "total_revenue": total_revenue,
            "all_synthetic": all(r["is_synthetic"] for r in rows) if rows else True,
        },
        "item_breakdown": sorted(by_item.values(), key=lambda x: x["item_code"]),
        "daily_trend": sorted(by_date.values(), key=lambda x: x["record_date"]),
    }


def get_waste_hotspots() -> Dict[str, Any]:
    """Identify highest-waste food items, meal sessions, and days/dates with actionable insights."""
    sales_data = get_sales_and_reconciliation()
    records = sales_data["records"]
    if not records:
        return {
            "summary": sales_data["summary"],
            "item_hotspots": [],
            "session_hotspots": [],
            "day_hotspots": [],
            "insights": ["No sales records found yet. Record daily sales to analyze waste hotspots."],
        }

    food_map = fetch_food_items_map()
    by_item: Dict[str, Dict[str, Any]] = {}
    by_session: Dict[str, Dict[str, Any]] = {}
    by_day: Dict[str, Dict[str, Any]] = {}

    day_names = ("Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday")

    for r in records:
        code = r["item_code"]
        fi = food_map.get(code, {})
        prep = int(r["prepared_qty"])
        sold = int(r["sold_qty"])
        left = int(r["leftover_qty"])
        waste_cost = float(r["leftover_cost"])

        if code not in by_item:
            by_item[code] = {
                "item_code": code,
                "item_name": r["item_name"],
                "category": r["category"],
                "image_url": fi.get("image_url") or "",
                "prepared_qty": 0,
                "sold_qty": 0,
                "waste_qty": 0,
                "waste_cost": 0.0,
                "stock_out_count": 0,
            }
        by_item[code]["prepared_qty"] += prep
        by_item[code]["sold_qty"] += sold
        by_item[code]["waste_qty"] += left
        by_item[code]["waste_cost"] = round(by_item[code]["waste_cost"] + waste_cost, 2)
        if r["is_stock_out"]:
            by_item[code]["stock_out_count"] += 1

        sess = r["meal_session"]
        if sess not in by_session:
            by_session[sess] = {
                "meal_session": sess,
                "prepared_qty": 0,
                "sold_qty": 0,
                "waste_qty": 0,
                "waste_cost": 0.0,
                "record_count": 0,
            }
        by_session[sess]["prepared_qty"] += prep
        by_session[sess]["sold_qty"] += sold
        by_session[sess]["waste_qty"] += left
        by_session[sess]["waste_cost"] = round(by_session[sess]["waste_cost"] + waste_cost, 2)
        by_session[sess]["record_count"] += 1

        dkey = r["record_date"]
        dow_idx = int(r["day_of_week"])
        if dkey not in by_day:
            by_day[dkey] = {
                "record_date": dkey,
                "day_name": day_names[dow_idx] if 0 <= dow_idx < 7 else "Day",
                "weather_condition": r.get("weather_condition") or "N/A",
                "event_name": r.get("event_name") or "Regular Day",
                "prepared_qty": 0,
                "sold_qty": 0,
                "waste_qty": 0,
                "waste_cost": 0.0,
            }
        by_day[dkey]["prepared_qty"] += prep
        by_day[dkey]["sold_qty"] += sold
        by_day[dkey]["waste_qty"] += left
        by_day[dkey]["waste_cost"] = round(by_day[dkey]["waste_cost"] + waste_cost, 2)

    item_hotspots = []
    for v in by_item.values():
        v["waste_pct"] = round((v["waste_qty"] / v["prepared_qty"]) * 100.0, 2) if v["prepared_qty"] else 0.0
        item_hotspots.append(v)
    item_hotspots.sort(key=lambda x: (-x["waste_cost"], -x["waste_qty"]))

    session_hotspots = []
    for v in by_session.values():
        v["waste_pct"] = round((v["waste_qty"] / v["prepared_qty"]) * 100.0, 2) if v["prepared_qty"] else 0.0
        session_hotspots.append(v)
    session_hotspots.sort(key=lambda x: -x["waste_cost"])

    day_hotspots = []
    for v in by_day.values():
        v["waste_pct"] = round((v["waste_qty"] / v["prepared_qty"]) * 100.0, 2) if v["prepared_qty"] else 0.0
        day_hotspots.append(v)
    day_hotspots.sort(key=lambda x: -x["waste_cost"])

    insights: List[str] = []
    if item_hotspots:
        top = item_hotspots[0]
        insights.append(
            f"Highest cost hotspot: {top['item_name']} ({top['category']}) wasted {top['waste_qty']} units "
            f"({top['waste_pct']}% waste, ₹{top['waste_cost']:.2f})."
        )
    if session_hotspots:
        top_s = session_hotspots[0]
        insights.append(
            f"Highest waste meal session: {top_s['meal_session'].capitalize()} accounts for "
            f"₹{top_s['waste_cost']:.2f} ({top_s['waste_pct']}% leftover rate)."
        )
    if day_hotspots:
        top_d = day_hotspots[0]
        insights.append(
            f"Highest waste day: {top_d['record_date']} ({top_d['day_name']}, {top_d['weather_condition']}) "
            f"recorded {top_d['waste_qty']} leftover units ({top_d['waste_pct']}% waste)."
        )

    return {
        "summary": sales_data["summary"],
        "item_hotspots": item_hotspots,
        "session_hotspots": session_hotspots,
        "day_hotspots": day_hotspots,
        "insights": insights,
    }
