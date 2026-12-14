from flask import Blueprint, jsonify, request
from ..services.auth_service import auth_required
from ..services.forecasting_service import (
    generate_forecasts,
    get_model_metadata,
    list_saved_predictions,
    train_demand_models,
)
from ..services.simulator_service import simulate_preparation_policies

forecast_bp = Blueprint("forecast", __name__, url_prefix="/api")


@forecast_bp.post("/forecast/train")
@auth_required
def train_models_endpoint():
    """Train Baseline vs Scikit-learn demand models and persist Joblib artifacts."""
    try:
        metadata = train_demand_models()
        return jsonify({"status": "trained", "metadata": metadata}), 200
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Model training failed: {type(exc).__name__}: {exc}"}), 500


@forecast_bp.post("/forecast/run")
@auth_required
def run_forecast_endpoint():
    """Generate demand predictions, uncertainty intervals, and safe prep quantities."""
    payload = request.get_json(silent=True) or {}
    try:
        result = generate_forecasts(
            prediction_date=payload.get("prediction_date") or None,
            model_key=payload.get("model_key") or None,
            service_level_pct=float(payload.get("service_level_pct", 85.0)),
            save_to_db=bool(payload.get("save_to_db", True)),
            scenario_overrides=payload.get("scenario_overrides") or None,
        )
        return jsonify(result), 200
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Forecast generation failed: {type(exc).__name__}: {exc}"}), 500


@forecast_bp.get("/forecast")
@auth_required
def get_forecasts_endpoint():
    """Return saved demand_predictions and latest trained model metadata."""
    try:
        prediction_date = request.args.get("date") or None
        predictions = list_saved_predictions(prediction_date=prediction_date)
        metadata = get_model_metadata()
        return jsonify(
            {
                "predictions": predictions,
                "count": len(predictions),
                "metadata": metadata,
            }
        ), 200
    except Exception as exc:
        return jsonify({"error": f"Failed to load forecasts: {type(exc).__name__}: {exc}"}), 500


@forecast_bp.post("/simulator/policies")
@auth_required
def simulate_policies_endpoint():
    """Simulate waste cost and lost-sales cost across policies and shortage penalties."""
    payload = request.get_json(silent=True) or {}
    try:
        result = simulate_preparation_policies(
            prediction_date=payload.get("prediction_date") or None,
            custom_multiplier_pct=float(payload.get("custom_multiplier_pct", 100.0)),
            shortage_penalty_factor=float(payload.get("shortage_penalty_factor", 1.0)),
            custom_item_qty_overrides=payload.get("custom_item_qty_overrides") or None,
        )
        return jsonify(result), 200
    except Exception as exc:
        return jsonify({"error": f"Policy simulation failed: {type(exc).__name__}: {exc}"}), 500
