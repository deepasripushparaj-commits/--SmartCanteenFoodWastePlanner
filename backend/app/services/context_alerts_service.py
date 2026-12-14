from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple
from ..db import db_cursor
from .simulator_service import compute_expected_costs


def get_weather_and_event_analytics() -> Dict[str, Any]:
    """Return existing MySQL weather & college event records plus historical demand impact."""
    with db_cursor() as cursor:
        cursor.execute(
            """
            SELECT id, CAST(record_date AS CHAR) AS record_date,
                   condition_label,
                   CAST(temperature_c AS DOUBLE) AS temperature_c,
                   CAST(humidity_pct AS DOUBLE) AS humidity_pct,
                   CAST(rainfall_mm AS DOUBLE) AS rainfall_mm,
                   weather_severity, is_synthetic
            FROM weather_records
            ORDER BY record_date DESC
            """
        )
        weather_records = cursor.fetchall()

        cursor.execute(
            """
            SELECT id, CAST(event_date AS CHAR) AS event_date,
                   event_name, event_type,
                   CAST(expected_attendance_delta_pct AS DOUBLE) AS expected_attendance_delta_pct,
                   impact_level, COALESCE(is_cancelled, 0) AS is_cancelled,
                   notes, is_synthetic
            FROM college_events
            ORDER BY event_date DESC
            """
        )
        college_events = cursor.fetchall()
        for ev in college_events:
            ev["is_cancelled"] = bool(ev["is_cancelled"])

        cursor.execute(
            """
            SELECT
                COALESCE(wr.condition_label, 'Unknown') AS weather_condition,
                wr.weather_severity,
                COUNT(ds.id) AS record_count,
                ROUND(AVG(ds.sold_qty), 1) AS avg_sold_qty,
                SUM(ds.sold_qty) AS total_sold_qty,
                SUM(ds.leftover_qty) AS total_leftover_qty,
                SUM(CASE WHEN ds.is_stock_out = 1 THEN 1 ELSE 0 END) AS stock_out_count
            FROM daily_sales ds
            LEFT JOIN weather_records wr ON wr.record_date = ds.record_date
            GROUP BY wr.condition_label, wr.weather_severity
            ORDER BY avg_sold_qty DESC
            """
        )
        weather_impact = cursor.fetchall()

        cursor.execute(
            """
            SELECT
                COALESCE(ce.event_name, 'Regular / Cancelled') AS event_name,
                COALESCE(ce.event_type, 'Academic') AS event_type,
                COALESCE(ce.impact_level, 'none') AS impact_level,
                CAST(COALESCE(ce.expected_attendance_delta_pct, 0) AS DOUBLE) AS expected_attendance_delta_pct,
                COUNT(ds.id) AS record_count,
                ROUND(AVG(ds.sold_qty), 1) AS avg_sold_qty,
                SUM(ds.sold_qty) AS total_sold_qty,
                SUM(ds.leftover_qty) AS total_leftover_qty,
                SUM(CASE WHEN ds.is_stock_out = 1 THEN 1 ELSE 0 END) AS stock_out_count
            FROM daily_sales ds
            LEFT JOIN college_events ce
              ON ce.event_date = ds.record_date AND COALESCE(ce.is_cancelled, 0) = 0
            GROUP BY ce.event_name, ce.event_type, ce.impact_level, ce.expected_attendance_delta_pct
            ORDER BY expected_attendance_delta_pct ASC
            """
        )
        event_impact = cursor.fetchall()

        cursor.execute(
            """
            SELECT
                fi.category,
                COALESCE(wr.condition_label, 'Unknown') AS weather_condition,
                ROUND(AVG(ds.sold_qty), 1) AS avg_sold_qty
            FROM daily_sales ds
            JOIN food_items fi ON fi.id = ds.food_item_id
            LEFT JOIN weather_records wr ON wr.record_date = ds.record_date
            GROUP BY fi.category, wr.condition_label
            ORDER BY fi.category, wr.condition_label
            """
        )
        category_weather = cursor.fetchall()

    return {
        "weather_records": weather_records,
        "college_events": college_events,
        "weather_impact": weather_impact,
        "event_impact": event_impact,
        "category_weather_matrix": category_weather,
    }


def upsert_weather_record(payload: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    """Create or update a weather record for a given date."""
    date_str = str(payload.get("record_date") or "").strip()
    try:
        datetime.strptime(date_str, "%Y-%m-%d")
    except ValueError:
        return {"error": "Valid record_date (YYYY-MM-DD) is required."}, 400

    condition = str(payload.get("condition_label") or "").strip()
    if not condition:
        return {"error": "condition_label is required."}, 400
    severity = str(payload.get("weather_severity") or "normal").strip().lower()
    if severity not in ("normal", "moderate", "severe"):
        return {"error": "weather_severity must be normal, moderate, or severe."}, 400

    temp_c = float(payload["temperature_c"]) if payload.get("temperature_c") not in (None, "") else 28.0
    humidity = float(payload["humidity_pct"]) if payload.get("humidity_pct") not in (None, "") else 65.0
    rain = float(payload["rainfall_mm"]) if payload.get("rainfall_mm") not in (None, "") else 0.0

    with db_cursor(commit=True) as cursor:
        cursor.execute(
            """
            INSERT INTO weather_records (
                record_date, condition_label, temperature_c, humidity_pct,
                rainfall_mm, weather_severity, is_synthetic
            ) VALUES (%s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                condition_label = VALUES(condition_label),
                temperature_c = VALUES(temperature_c),
                humidity_pct = VALUES(humidity_pct),
                rainfall_mm = VALUES(rainfall_mm),
                weather_severity = VALUES(weather_severity)
            """,
            (date_str, condition, temp_c, humidity, rain, severity, bool(payload.get("is_synthetic", False))),
        )
    return {"status": "saved", "record_date": date_str, "condition_label": condition}, 201


def delete_weather_record(weather_id: int) -> Tuple[Dict[str, Any], int]:
    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id FROM weather_records WHERE id = %s", (weather_id,))
        if not cursor.fetchone():
            return {"error": f"Weather record id={weather_id} not found."}, 404
        cursor.execute("DELETE FROM weather_records WHERE id = %s", (weather_id,))
    return {"status": "deleted", "id": weather_id}, 200


def create_college_event(payload: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    """Add a college event (exam, workshop, fest, sports day, holiday)."""
    date_str = str(payload.get("event_date") or "").strip()
    try:
        datetime.strptime(date_str, "%Y-%m-%d")
    except ValueError:
        return {"error": "Valid event_date (YYYY-MM-DD) is required."}, 400

    name = str(payload.get("event_name") or "").strip()
    ev_type = str(payload.get("event_type") or "Academic").strip()
    impact = str(payload.get("impact_level") or "medium").strip().lower()
    if not name:
        return {"error": "event_name is required."}, 400
    if impact not in ("none", "low", "medium", "high"):
        return {"error": "impact_level must be none, low, medium, or high."}, 400

    delta = float(payload.get("expected_attendance_delta_pct", 0.0))
    notes = str(payload.get("notes") or "").strip() or None

    with db_cursor(commit=True) as cursor:
        cursor.execute(
            """
            INSERT INTO college_events (
                event_date, event_name, event_type,
                expected_attendance_delta_pct, impact_level, is_cancelled, notes, is_synthetic
            ) VALUES (%s, %s, %s, %s, %s, FALSE, %s, %s)
            """,
            (date_str, name, ev_type, delta, impact, notes, bool(payload.get("is_synthetic", False))),
        )
        new_id = cursor.lastrowid
    return {"status": "created", "id": new_id, "event_date": date_str, "event_name": name}, 201


def toggle_event_cancellation(event_id: int, is_cancelled: Optional[bool] = None) -> Tuple[Dict[str, Any], int]:
    """Cancel or restore a planned college event (supports PDF AT-02 verification)."""
    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id, event_name, is_cancelled FROM college_events WHERE id = %s", (event_id,))
        row = cursor.fetchone()
        if not row:
            return {"error": f"Event id={event_id} not found."}, 404
        next_state = (not bool(row["is_cancelled"])) if is_cancelled is None else bool(is_cancelled)
        cursor.execute("UPDATE college_events SET is_cancelled = %s WHERE id = %s", (next_state, event_id))
    return {"status": "updated", "id": event_id, "event_name": row["event_name"], "is_cancelled": next_state}, 200


def delete_college_event(event_id: int) -> Tuple[Dict[str, Any], int]:
    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id FROM college_events WHERE id = %s", (event_id,))
        if not cursor.fetchone():
            return {"error": f"Event id={event_id} not found."}, 404
        cursor.execute("DELETE FROM college_events WHERE id = %s", (event_id,))
    return {"status": "deleted", "id": event_id}, 200


def list_manager_decisions(decision_date: Optional[str] = None) -> List[Dict[str, Any]]:
    """List saved manager/staff preparation approvals and manual overrides."""
    where_sql = "WHERE md.decision_date = %s" if decision_date else ""
    params = (decision_date,) if decision_date else ()

    query = f"""
        SELECT
            md.id,
            CAST(md.decision_date AS CHAR) AS decision_date,
            md.food_item_id,
            fi.item_code,
            fi.name AS item_name,
            fi.category,
            fi.unit,
            md.prediction_id,
            md.manager_user_id,
            u.full_name AS decided_by_name,
            u.role AS decided_by_role,
            md.ai_recommended_qty,
            md.final_approved_qty,
            md.is_overridden,
            md.override_reason,
            md.selected_policy,
            CAST(md.simulated_waste_cost AS DOUBLE) AS simulated_waste_cost,
            CAST(md.simulated_lost_sales_cost AS DOUBLE) AS simulated_lost_sales_cost,
            CAST(md.updated_at AS CHAR) AS updated_at
        FROM manager_decisions md
        JOIN food_items fi ON fi.id = md.food_item_id
        LEFT JOIN users u ON u.id = md.manager_user_id
        {where_sql}
        ORDER BY md.decision_date DESC, fi.item_code ASC
    """
    with db_cursor() as cursor:
        cursor.execute(query, params)
        rows = cursor.fetchall()
    for r in rows:
        r["is_overridden"] = bool(r["is_overridden"])
    return rows


def save_manager_decision(payload: Dict[str, Any], user_id: Optional[int] = None) -> Tuple[Dict[str, Any], int]:
    """Save or update a manager/staff approval or manual override in manager_decisions."""
    decision_date = str(payload.get("decision_date") or "").strip()
    food_item_id = payload.get("food_item_id")
    final_approved_qty = payload.get("final_approved_qty")
    selected_policy = str(payload.get("selected_policy") or "balanced").strip().lower()
    override_reason = str(payload.get("override_reason") or "").strip() or None

    if not decision_date or food_item_id is None or final_approved_qty is None:
        return {"error": "decision_date, food_item_id, and final_approved_qty are required."}, 400
    if selected_policy not in ("conservative", "balanced", "aggressive", "custom"):
        return {"error": "selected_policy must be conservative, balanced, aggressive, or custom."}, 400

    final_qty = int(final_approved_qty)
    if final_qty < 0:
        return {"error": "final_approved_qty cannot be negative."}, 400

    prediction_id = payload.get("prediction_id")

    with db_cursor(commit=True) as cursor:
        cursor.execute(
            """
            SELECT id, item_code, name,
                   CAST(prep_cost_per_unit AS DOUBLE) AS prep_cost_per_unit,
                   CAST(selling_price_per_unit AS DOUBLE) AS selling_price_per_unit
            FROM food_items
            WHERE id = %s
            """,
            (int(food_item_id),),
        )
        item = cursor.fetchone()
        if not item:
            return {"error": f"food_item_id={food_item_id} not found."}, 404

        pred = None
        if prediction_id:
            cursor.execute("SELECT * FROM demand_predictions WHERE id = %s", (int(prediction_id),))
            pred = cursor.fetchone()
        if not pred:
            cursor.execute(
                """
                SELECT * FROM demand_predictions
                WHERE prediction_date = %s AND food_item_id = %s
                ORDER BY id DESC LIMIT 1
                """,
                (decision_date, int(food_item_id)),
            )
            pred = cursor.fetchone()

        ai_qty = (
            int(payload["ai_recommended_qty"])
            if payload.get("ai_recommended_qty") is not None
            else (int(pred["safe_prep_qty"]) if pred else final_qty)
        )
        is_overridden = final_qty != ai_qty
        if is_overridden and not override_reason:
            override_reason = "Manual manager/staff adjustment"

        mean_d = float(pred["predicted_demand_qty"]) if pred else float(ai_qty)
        std_d = float(pred["uncertainty_std"]) if pred else max(4.0, mean_d * 0.1)
        costs = compute_expected_costs(
            prep_qty=final_qty,
            mean_demand=mean_d,
            std_demand=std_d,
            prep_cost_per_unit=float(item["prep_cost_per_unit"]),
            selling_price_per_unit=float(item["selling_price_per_unit"]),
        )

        cursor.execute(
            """
            INSERT INTO manager_decisions (
                decision_date, food_item_id, prediction_id, manager_user_id,
                ai_recommended_qty, final_approved_qty, is_overridden,
                override_reason, selected_policy,
                simulated_waste_cost, simulated_lost_sales_cost
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            ON DUPLICATE KEY UPDATE
                prediction_id = VALUES(prediction_id),
                manager_user_id = VALUES(manager_user_id),
                ai_recommended_qty = VALUES(ai_recommended_qty),
                final_approved_qty = VALUES(final_approved_qty),
                is_overridden = VALUES(is_overridden),
                override_reason = VALUES(override_reason),
                selected_policy = VALUES(selected_policy),
                simulated_waste_cost = VALUES(simulated_waste_cost),
                simulated_lost_sales_cost = VALUES(simulated_lost_sales_cost)
            """,
            (
                decision_date,
                int(food_item_id),
                pred["id"] if pred else None,
                user_id,
                ai_qty,
                final_qty,
                is_overridden,
                override_reason,
                selected_policy,
                costs["expected_waste_cost"],
                costs["expected_lost_margin_cost"],
            ),
        )

    return {
        "status": "saved",
        "decision_date": decision_date,
        "food_item_id": int(food_item_id),
        "item_name": item["name"],
        "ai_recommended_qty": ai_qty,
        "final_approved_qty": final_qty,
        "is_overridden": is_overridden,
        "override_reason": override_reason,
        "selected_policy": selected_policy,
        "simulated_waste_cost": costs["expected_waste_cost"],
        "simulated_lost_sales_cost": costs["expected_lost_margin_cost"],
    }, 200


def list_stock_alerts(include_resolved: bool = True) -> List[Dict[str, Any]]:
    """Fetch stock alerts joined with food_items."""
    where_sql = "" if include_resolved else "WHERE sa.is_resolved = FALSE"
    query = f"""
        SELECT
            sa.id,
            CAST(sa.alert_date AS CHAR) AS alert_date,
            sa.food_item_id,
            fi.item_code,
            fi.name AS item_name,
            fi.category,
            fi.available_qty,
            fi.reorder_threshold,
            sa.alert_type,
            sa.severity,
            sa.message,
            sa.recommended_action,
            sa.is_resolved,
            u.full_name AS resolved_by_name,
            CAST(sa.resolved_at AS CHAR) AS resolved_at,
            CAST(sa.created_at AS CHAR) AS created_at
        FROM stock_alerts sa
        JOIN food_items fi ON fi.id = sa.food_item_id
        LEFT JOIN users u ON u.id = sa.resolved_by
        {where_sql}
        ORDER BY sa.is_resolved ASC, FIELD(sa.severity, 'critical', 'high', 'medium', 'low'), sa.alert_date DESC
    """
    with db_cursor() as cursor:
        cursor.execute(query)
        rows = cursor.fetchall()
    for r in rows:
        r["is_resolved"] = bool(r["is_resolved"])
    return rows


def generate_smart_stock_alerts() -> Dict[str, Any]:
    """Analyze stock levels, sales, reconciliation, predictions, weather & events to generate alerts."""
    candidate_alerts: List[Dict[str, Any]] = []
    today_str = datetime.now().date().isoformat()

    with db_cursor(commit=True) as cursor:
        # 0. Current food_items low-stock / out-of-stock threshold monitoring
        cursor.execute(
            """
            SELECT id, name, unit, available_qty, reorder_threshold
            FROM food_items
            WHERE is_active = TRUE AND available_qty <= reorder_threshold
            """
        )
        for r in cursor.fetchall():
            avail = int(r["available_qty"])
            thresh = int(r["reorder_threshold"])
            sev = "critical" if avail <= 0 else "high"
            msg = (
                f"{r['name']} is OUT OF STOCK (0 {r['unit']} available)."
                if avail <= 0
                else f"{r['name']} is running low: {avail} {r['unit']} remaining (threshold: {thresh})."
            )
            candidate_alerts.append(
                {
                    "alert_date": today_str,
                    "food_item_id": int(r["id"]),
                    "alert_type": "low_stock",
                    "severity": sev,
                    "message": msg,
                    "recommended_action": "Restock ingredients or prepare a replenishment batch immediately.",
                }
            )

        # 1. Reconciliation mismatches
        cursor.execute(
            """
            SELECT ds.record_date, ds.food_item_id, fi.name AS item_name,
                   ds.meal_session, ds.reconciliation_variance
            FROM daily_sales ds
            JOIN food_items fi ON fi.id = ds.food_item_id
            WHERE ds.reconciliation_variance <> 0
            """
        )
        for r in cursor.fetchall():
            candidate_alerts.append(
                {
                    "alert_date": str(r["record_date"]),
                    "food_item_id": int(r["food_item_id"]),
                    "alert_type": "reconciliation_mismatch",
                    "severity": "high",
                    "message": (
                        f"Reconciliation mismatch on {r['record_date']} for {r['item_name']} "
                        f"({r['meal_session']}): variance = {r['reconciliation_variance']} units."
                    ),
                    "recommended_action": "Audit leftover count or record documented adjustment.",
                }
            )

        # 2. Repeated stock-outs per item (2+ stock-outs)
        cursor.execute(
            """
            SELECT ds.food_item_id, fi.name AS item_name,
                   MAX(ds.record_date) AS latest_date,
                   COUNT(*) AS stock_out_count
            FROM daily_sales ds
            JOIN food_items fi ON fi.id = ds.food_item_id
            WHERE ds.is_stock_out = 1
            GROUP BY ds.food_item_id, fi.name
            HAVING COUNT(*) >= 2
            """
        )
        for r in cursor.fetchall():
            cnt = int(r["stock_out_count"])
            candidate_alerts.append(
                {
                    "alert_date": str(r["latest_date"]),
                    "food_item_id": int(r["food_item_id"]),
                    "alert_type": "stock_out_risk",
                    "severity": "critical" if cnt >= 3 else "high",
                    "message": (
                        f"{r['item_name']} experienced {cnt} stock-outs in recent records; "
                        f"raw sales undercount true demand."
                    ),
                    "recommended_action": "Use ML uncensored Safe Prep Quantity instead of raw moving average.",
                }
            )

        # 3. Overproduction risk
        cursor.execute(
            """
            SELECT ds.food_item_id, fi.name AS item_name,
                   MAX(ds.record_date) AS latest_date,
                   SUM(ds.prepared_qty) AS prep_sum,
                   SUM(ds.leftover_qty) AS left_sum
            FROM daily_sales ds
            JOIN food_items fi ON fi.id = ds.food_item_id
            GROUP BY ds.food_item_id, fi.name
            HAVING (SUM(ds.leftover_qty) / NULLIF(SUM(ds.prepared_qty), 0)) >= 0.14
            """
        )
        for r in cursor.fetchall():
            pct = round((float(r["left_sum"]) / float(r["prep_sum"])) * 100.0, 1)
            candidate_alerts.append(
                {
                    "alert_date": str(r["latest_date"]),
                    "food_item_id": int(r["food_item_id"]),
                    "alert_type": "overproduction_risk",
                    "severity": "medium",
                    "message": f"{r['item_name']} averaged {pct}% leftover rate ({int(r['left_sum'])} wasted units).",
                    "recommended_action": "Consider Conservative policy or check weather-sensitive demand dip.",
                }
            )

        # 4. Event surge & Weather surge
        cursor.execute(
            """
            SELECT dp.prediction_date, dp.food_item_id, fi.name AS item_name,
                   dp.safe_prep_qty, dp.baseline_predicted_qty,
                   ce.event_name, ce.expected_attendance_delta_pct,
                   wr.condition_label, wr.weather_severity
            FROM demand_predictions dp
            JOIN food_items fi ON fi.id = dp.food_item_id
            LEFT JOIN college_events ce ON ce.id = dp.college_event_id AND COALESCE(ce.is_cancelled, 0) = 0
            LEFT JOIN weather_records wr ON wr.id = dp.weather_record_id
            """
        )
        for r in cursor.fetchall():
            if r.get("expected_attendance_delta_pct") and float(r["expected_attendance_delta_pct"]) >= 25.0:
                candidate_alerts.append(
                    {
                        "alert_date": str(r["prediction_date"]),
                        "food_item_id": int(r["food_item_id"]),
                        "alert_type": "event_surge",
                        "severity": "high",
                        "message": (
                            f"{r['event_name']} (+{float(r['expected_attendance_delta_pct']):.0f}% attendance): "
                            f"increase {r['item_name']} prep to {r['safe_prep_qty']}."
                        ),
                        "recommended_action": "Approve Safe Prep Quantity before morning kitchen prep.",
                    }
                )
            elif r.get("weather_severity") in ("moderate", "severe"):
                candidate_alerts.append(
                    {
                        "alert_date": str(r["prediction_date"]),
                        "food_item_id": int(r["food_item_id"]),
                        "alert_type": "weather_surge",
                        "severity": "medium",
                        "message": (
                            f"{r['condition_label']} weather alert for {r['item_name']}: "
                            f"ML safe prep = {r['safe_prep_qty']} vs baseline {float(r['baseline_predicted_qty'] or 0):.0f}."
                        ),
                        "recommended_action": "Review weather-adjusted forecast before finalizing batch size.",
                    }
                )

        cursor.execute("SELECT alert_date, food_item_id, alert_type, message FROM stock_alerts")
        existing = {
            (str(r["alert_date"]), int(r["food_item_id"]), r["alert_type"], r["message"])
            for r in cursor.fetchall()
        }

        inserted = 0
        for a in candidate_alerts:
            key = (a["alert_date"], a["food_item_id"], a["alert_type"], a["message"])
            if key in existing:
                continue
            existing.add(key)
            cursor.execute(
                """
                INSERT INTO stock_alerts (
                    alert_date, food_item_id, alert_type, severity,
                    message, recommended_action, is_resolved
                ) VALUES (%s, %s, %s, %s, %s, %s, FALSE)
                """,
                (
                    a["alert_date"],
                    a["food_item_id"],
                    a["alert_type"],
                    a["severity"],
                    a["message"],
                    a["recommended_action"],
                ),
            )
            inserted += 1

    return {"status": "ok", "inserted_count": inserted, "alerts": list_stock_alerts(True)}


def resolve_stock_alert(
    alert_id: int, resolved: bool = True, user_id: Optional[int] = None
) -> Tuple[Dict[str, Any], int]:
    """Mark a stock alert resolved or reopened."""
    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id FROM stock_alerts WHERE id = %s", (alert_id,))
        if not cursor.fetchone():
            return {"error": f"Alert id={alert_id} not found."}, 404

        if resolved:
            cursor.execute(
                "UPDATE stock_alerts SET is_resolved = TRUE, resolved_by = %s, resolved_at = CURRENT_TIMESTAMP WHERE id = %s",
                (user_id, alert_id),
            )
        else:
            cursor.execute(
                "UPDATE stock_alerts SET is_resolved = FALSE, resolved_by = NULL, resolved_at = NULL WHERE id = %s",
                (alert_id,),
            )
    return {"status": "updated", "id": alert_id, "is_resolved": resolved}, 200
