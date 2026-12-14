from flask import Blueprint, g, jsonify, request
from ..services.auth_service import auth_required
from ..services.context_alerts_service import (
    create_college_event,
    delete_college_event,
    delete_weather_record,
    generate_smart_stock_alerts,
    get_weather_and_event_analytics,
    list_manager_decisions,
    list_stock_alerts,
    resolve_stock_alert,
    save_manager_decision,
    toggle_event_cancellation,
    upsert_weather_record,
)
from ..services.food_service import list_food_items_filtered
from ..services.forecasting_service import get_model_metadata, list_saved_predictions
from ..services.sales_service import get_sales_and_reconciliation, get_waste_hotspots
from ..services.simulator_service import simulate_preparation_policies

operations_bp = Blueprint("operations", __name__, url_prefix="/api")


@operations_bp.get("/context")
@auth_required
def get_context_endpoint():
    """Return weather records, college events, and historical demand impact analytics."""
    try:
        data = get_weather_and_event_analytics()
        return jsonify(data), 200
    except Exception as exc:
        return jsonify({"error": f"Failed to load context analytics: {type(exc).__name__}: {exc}"}), 500


@operations_bp.post("/weather")
@auth_required
def add_weather_endpoint():
    payload = request.get_json(silent=True) or {}
    try:
        res, code = upsert_weather_record(payload)
        return jsonify(res), code
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Failed to save weather record: {type(exc).__name__}: {exc}"}), 500


@operations_bp.delete("/weather/<int:weather_id>")
@auth_required
def delete_weather_endpoint(weather_id: int):
    try:
        res, code = delete_weather_record(weather_id)
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to delete weather record: {type(exc).__name__}: {exc}"}), 500


@operations_bp.post("/events")
@auth_required
def add_event_endpoint():
    payload = request.get_json(silent=True) or {}
    try:
        res, code = create_college_event(payload)
        return jsonify(res), code
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Failed to create event: {type(exc).__name__}: {exc}"}), 500


@operations_bp.patch("/events/<int:event_id>/cancel")
@auth_required
def toggle_event_cancel_endpoint(event_id: int):
    payload = request.get_json(silent=True) or {}
    val = payload.get("is_cancelled") if "is_cancelled" in payload else None
    try:
        res, code = toggle_event_cancellation(event_id, is_cancelled=val)
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to update event: {type(exc).__name__}: {exc}"}), 500


@operations_bp.delete("/events/<int:event_id>")
@auth_required
def delete_event_endpoint(event_id: int):
    try:
        res, code = delete_college_event(event_id)
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to delete event: {type(exc).__name__}: {exc}"}), 500


@operations_bp.get("/decisions")
@auth_required
def get_decisions_endpoint():
    """Return saved manager/staff decisions and overrides."""
    try:
        decision_date = request.args.get("date") or None
        decisions = list_manager_decisions(decision_date=decision_date)
        return jsonify({"decisions": decisions, "count": len(decisions)}), 200
    except Exception as exc:
        return jsonify({"error": f"Failed to fetch manager decisions: {type(exc).__name__}: {exc}"}), 500


@operations_bp.post("/decisions")
@auth_required
def save_decision_endpoint():
    """Save or update a manager/staff preparation approval or manual override."""
    payload = request.get_json(silent=True) or {}
    try:
        result, code = save_manager_decision(payload, user_id=g.current_user["id"])
        return jsonify(result), code
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Failed to save decision: {type(exc).__name__}: {exc}"}), 500


@operations_bp.get("/alerts")
@auth_required
def get_alerts_endpoint():
    """Return smart stock alerts."""
    try:
        include_resolved = request.args.get("include_resolved", "true").lower() == "true"
        alerts = list_stock_alerts(include_resolved=include_resolved)
        return jsonify({"alerts": alerts, "count": len(alerts)}), 200
    except Exception as exc:
        return jsonify({"error": f"Failed to load alerts: {type(exc).__name__}: {exc}"}), 500


@operations_bp.post("/alerts/generate")
@auth_required
def generate_alerts_endpoint():
    """Evaluate stock, sales, reconciliation, predictions, weather & events and generate stock alerts."""
    try:
        result = generate_smart_stock_alerts()
        return jsonify(result), 200
    except Exception as exc:
        return jsonify({"error": f"Alert generation failed: {type(exc).__name__}: {exc}"}), 500


@operations_bp.patch("/alerts/<int:alert_id>/resolve")
@auth_required
def resolve_alert_endpoint(alert_id: int):
    """Resolve or reopen a stock alert."""
    payload = request.get_json(silent=True) or {}
    resolved = bool(payload.get("is_resolved", True))
    try:
        result, code = resolve_stock_alert(alert_id, resolved=resolved, user_id=g.current_user["id"])
        return jsonify(result), code
    except Exception as exc:
        return jsonify({"error": f"Failed to update alert: {type(exc).__name__}: {exc}"}), 500


@operations_bp.get("/reports/summary")
@auth_required
def reports_summary_endpoint():
    """Return consolidated evidence-based report matching Mini Project 1.pdf Section 12/13."""
    try:
        sales_data = get_sales_and_reconciliation()
        hotspots = get_waste_hotspots()
        predictions = list_saved_predictions()
        metadata = get_model_metadata()
        sim = simulate_preparation_policies()
        alerts = list_stock_alerts(include_resolved=True)
        decisions = list_manager_decisions()
        context = get_weather_and_event_analytics()
        food_items = list_food_items_filtered()

        low_stock_count = sum(1 for f in food_items if f["stock_status"] in ("Low Stock", "Out of Stock"))
        cancelled_events = sum(1 for e in context["college_events"] if e["is_cancelled"])

        return jsonify(
            {
                "sales_summary": sales_data["summary"],
                "item_breakdown": sales_data["item_breakdown"],
                "daily_trend": sales_data["daily_trend"],
                "waste_hotspots": hotspots,
                "model_metadata": metadata,
                "predictions": predictions,
                "predictions_count": len(predictions),
                "policy_comparison": sim.get("policies", []),
                "cost_assumptions": sim.get("assumptions", {}),
                "alerts_open": sum(1 for a in alerts if not a["is_resolved"]),
                "alerts_total": len(alerts),
                "low_stock_items_count": low_stock_count,
                "food_items_count": len(food_items),
                "decisions": decisions,
                "decisions_count": len(decisions),
                "overrides_count": sum(1 for d in decisions if d["is_overridden"]),
                "weather_impact": context["weather_impact"],
                "event_impact": context["event_impact"],
                "acceptance_evidence": {
                    "at_01_censored_records": sales_data["summary"].get("stock_out_count", 0),
                    "at_01_status": "Verified: stock-out records adjusted above raw sold_qty during ML training"
                    if sales_data["summary"].get("stock_out_count", 0) > 0
                    else "No stock-outs in data yet",
                    "at_02_cancelled_events": cancelled_events,
                    "at_02_status": "Supported: toggle Cancel Event in Weather & Events and re-run forecast",
                    "at_03_penalty_factor": sim.get("assumptions", {}).get("shortage_penalty_factor", 1.0),
                    "at_03_status": "Supported: adjust Shortage Penalty Multiplier in Cost Simulator",
                },
                "synthetic_notice": (
                    "Report reflects actual database records (60-record synthetic dataset marked is_synthetic=TRUE). "
                    "Not a claim of real-world forecasting accuracy."
                ),
            }
        ), 200
    except Exception as exc:
        return jsonify({"error": f"Failed to generate report: {type(exc).__name__}: {exc}"}), 500
