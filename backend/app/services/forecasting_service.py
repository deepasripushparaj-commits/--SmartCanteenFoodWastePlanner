import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from scipy.stats import norm
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import LeaveOneGroupOut
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

from ..config import Config
from ..db import db_cursor
from .simulator_service import compute_expected_costs

SESSION_WINDOWS_MINUTES = {
    "breakfast": (7 * 60 + 30, 10 * 60 + 30),   # 07:30 - 10:30 (180m)
    "lunch": (12 * 60, 14 * 60 + 30),           # 12:00 - 14:30 (150m)
    "snacks": (15 * 60 + 30, 18 * 60),          # 15:30 - 18:00 (150m)
    "dinner": (19 * 60, 21 * 60 + 30),          # 19:00 - 21:30 (150m)
}

CATEGORICAL_FEATURES = [
    "item_code",
    "category",
    "meal_session",
    "weather_condition",
    "weather_severity",
    "event_impact_level",
]

NUMERIC_FEATURES = [
    "day_of_week",
    "is_weekend",
    "temperature_c",
    "humidity_pct",
    "rainfall_mm",
    "expected_attendance_delta_pct",
    "prep_cost_per_unit",
    "selling_price_per_unit",
]

MODEL_FILENAMES = {
    "ridge": "demand_ridge_pipeline.joblib",
    "random_forest": "demand_rf_pipeline.joblib",
    "gradient_boosting": "demand_gb_pipeline.joblib",
    "metadata": "model_metadata.joblib",
}


def _estimate_uncensored_demand(row: Dict[str, Any]) -> Tuple[float, bool]:
    """Adjust right-censored sold_qty when a stock-out occurred early."""
    sold_qty = float(row["sold_qty"])
    if not bool(row["is_stock_out"]):
        return sold_qty, False

    session = str(row["meal_session"]).lower()
    start_min, end_min = SESSION_WINDOWS_MINUTES.get(session, (12 * 60, 14 * 60 + 30))
    duration = max(60, end_min - start_min)

    stock_out_time = row.get("stock_out_time")
    remaining_ratio = 0.25
    if stock_out_time:
        parts = str(stock_out_time).split(":")
        if len(parts) >= 2:
            so_min = int(parts[0]) * 60 + int(parts[1])
            remaining_min = max(0, end_min - so_min)
            remaining_ratio = min(0.65, remaining_min / float(duration))

    # Bounded censorship uplift: reflects unmet demand after stock-out without blowing up
    event_delta = max(0.0, float(row.get("expected_attendance_delta_pct") or 0.0))
    uplift = 1.0 + 0.30 * remaining_ratio + min(0.10, event_delta / 500.0)
    return round(sold_qty * uplift, 2), True


def _load_training_dataframe() -> pd.DataFrame:
    """Fetch joined historical sales, item, weather, and event data from MySQL."""
    query = """
        SELECT
            ds.id,
            CAST(ds.record_date AS CHAR) AS record_date,
            ds.food_item_id,
            fi.item_code,
            fi.name AS item_name,
            fi.category,
            fi.unit,
            fi.shelf_life_hours,
            fi.is_perishable,
            fi.available_qty,
            fi.reorder_threshold,
            CAST(fi.prep_cost_per_unit AS DOUBLE) AS prep_cost_per_unit,
            CAST(fi.selling_price_per_unit AS DOUBLE) AS selling_price_per_unit,
            ds.meal_session,
            ds.prepared_qty,
            ds.sold_qty,
            ds.leftover_qty,
            ds.adjustment_qty,
            ds.is_stock_out,
            CAST(ds.stock_out_time AS CHAR) AS stock_out_time,
            ds.day_of_week,
            ds.is_weekend,
            ds.is_closure_day,
            ds.is_synthetic,
            COALESCE(wr.condition_label, 'Sunny') AS weather_condition,
            CAST(COALESCE(wr.temperature_c, 28.0) AS DOUBLE) AS temperature_c,
            CAST(COALESCE(wr.humidity_pct, 60.0) AS DOUBLE) AS humidity_pct,
            CAST(COALESCE(wr.rainfall_mm, 0.0) AS DOUBLE) AS rainfall_mm,
            COALESCE(wr.weather_severity, 'normal') AS weather_severity,
            COALESCE(CASE WHEN COALESCE(ce.is_cancelled, 0) = 0 THEN ce.event_name END, 'Regular College Day') AS event_name,
            CAST(COALESCE(CASE WHEN COALESCE(ce.is_cancelled, 0) = 0 THEN ce.expected_attendance_delta_pct END, 0.0) AS DOUBLE) AS expected_attendance_delta_pct,
            COALESCE(CASE WHEN COALESCE(ce.is_cancelled, 0) = 0 THEN ce.impact_level END, 'none') AS event_impact_level
        FROM daily_sales ds
        JOIN food_items fi ON fi.id = ds.food_item_id
        LEFT JOIN weather_records wr ON wr.record_date = ds.record_date
        LEFT JOIN college_events ce ON ce.event_date = ds.record_date AND COALESCE(ce.is_cancelled, 0) = 0
        WHERE COALESCE(ds.is_closure_day, 0) = 0
        ORDER BY ds.record_date ASC, ds.meal_session ASC, fi.item_code ASC
    """
    with db_cursor() as cursor:
        cursor.execute(query)
        rows = cursor.fetchall()

    if not rows:
        return pd.DataFrame()

    processed = []
    for row in rows:
        uncensored, adjusted = _estimate_uncensored_demand(row)
        row_copy = dict(row)
        row_copy["is_stock_out"] = bool(row["is_stock_out"])
        row_copy["is_weekend"] = int(bool(row["is_weekend"]))
        row_copy["uncensored_demand"] = uncensored
        row_copy["stock_out_adjusted"] = adjusted
        processed.append(row_copy)

    return pd.DataFrame(processed)


def _build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), CATEGORICAL_FEATURES),
            ("num", StandardScaler(), NUMERIC_FEATURES),
        ]
    )


def _compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> Dict[str, float]:
    mae = float(mean_absolute_error(y_true, y_pred))
    rmse = float(math.sqrt(mean_squared_error(y_true, y_pred)))
    r2 = float(r2_score(y_true, y_pred)) if len(y_true) > 1 else 0.0
    return {
        "mae": round(mae, 2),
        "rmse": round(rmse, 2),
        "r2": round(r2, 4),
    }


def train_demand_models() -> Dict[str, Any]:
    """Train baseline and Scikit-learn models on MySQL sales records and save with Joblib."""
    df = _load_training_dataframe()
    if df.empty or len(df) < 10:
        raise ValueError(
            "Need at least 10 daily_sales records in MySQL to train forecasting models. "
            "Import the 60-record synthetic dataset first."
        )

    Config.ML_MODELS_DIR.mkdir(parents=True, exist_ok=True)

    feature_cols = CATEGORICAL_FEATURES + NUMERIC_FEATURES
    X = df[feature_cols]
    y_uncensored = df["uncensored_demand"].to_numpy(dtype=float)
    y_raw_sold = df["sold_qty"].to_numpy(dtype=float)
    groups = df["record_date"].to_numpy()
    unique_dates = len(np.unique(groups))

    model_builders = {
        "ridge": lambda: Pipeline(
            [("prep", _build_preprocessor()), ("model", Ridge(alpha=1.5))]
        ),
        "random_forest": lambda: Pipeline(
            [
                ("prep", _build_preprocessor()),
                (
                    "model",
                    RandomForestRegressor(
                        n_estimators=120, max_depth=8, min_samples_leaf=2, random_state=42
                    ),
                ),
            ]
        ),
        "gradient_boosting": lambda: Pipeline(
            [
                ("prep", _build_preprocessor()),
                (
                    "model",
                    GradientBoostingRegressor(
                        n_estimators=100, max_depth=3, learning_rate=0.08, random_state=42
                    ),
                ),
            ]
        ),
    }

    oof_preds: Dict[str, np.ndarray] = {name: np.zeros(len(df)) for name in model_builders}
    oof_baseline = np.zeros(len(df))

    if unique_dates >= 2:
        logo = LeaveOneGroupOut()
        for train_idx, test_idx in logo.split(X, y_uncensored, groups):
            train_df = df.iloc[train_idx]
            test_df = df.iloc[test_idx]

            # Baseline: Item-Session historical average of raw sold_qty (ignores stock-out & context)
            item_session_means = (
                train_df.groupby(["item_code", "meal_session"])["sold_qty"].mean().to_dict()
            )
            global_mean = float(train_df["sold_qty"].mean())
            for pos, row_idx in enumerate(test_idx):
                row = test_df.iloc[pos]
                oof_baseline[row_idx] = item_session_means.get(
                    (row["item_code"], row["meal_session"]), global_mean
                )

            X_train, y_train = X.iloc[train_idx], y_uncensored[train_idx]
            X_test = X.iloc[test_idx]
            for name, builder in model_builders.items():
                pipe = builder()
                pipe.fit(X_train, y_train)
                oof_preds[name][test_idx] = np.maximum(0.0, pipe.predict(X_test))
    else:
        oof_baseline[:] = float(np.mean(y_raw_sold))
        for name, builder in model_builders.items():
            pipe = builder()
            pipe.fit(X, y_uncensored)
            oof_preds[name] = np.maximum(0.0, pipe.predict(X))

    # Compare all models on uncensored demand target
    comparison: List[Dict[str, Any]] = [
        {
            "model_key": "baseline_moving_avg",
            "model_label": "Baseline (Item-Session Moving Avg)",
            "handles_stock_out": False,
            "handles_context": False,
            **_compute_metrics(y_uncensored, oof_baseline),
        }
    ]

    labels = {
        "ridge": "Ridge Regression (ML)",
        "random_forest": "Random Forest Regressor (ML)",
        "gradient_boosting": "Gradient Boosting Regressor (ML)",
    }

    best_model_key = "ridge"
    best_mae = float("inf")
    fitted_pipelines: Dict[str, Pipeline] = {}

    for name, builder in model_builders.items():
        metrics = _compute_metrics(y_uncensored, oof_preds[name])
        comparison.append(
            {
                "model_key": name,
                "model_label": labels[name],
                "handles_stock_out": True,
                "handles_context": True,
                **metrics,
            }
        )
        if metrics["mae"] < best_mae:
            best_mae = metrics["mae"]
            best_model_key = name

        full_pipe = builder()
        full_pipe.fit(X, y_uncensored)
        fitted_pipelines[name] = full_pipe
        joblib.dump(full_pipe, Config.ML_MODELS_DIR / MODEL_FILENAMES[name])

    # Baseline lookup table on full data
    baseline_table = (
        df.groupby(["item_code", "meal_session"])["sold_qty"].mean().round(2).to_dict()
    )
    baseline_lookup = {f"{k[0]}|{k[1]}": float(v) for k, v in baseline_table.items()}

    # Item-session historical CV residual std for calibrated conditional uncertainty
    best_oof_abs_err = np.abs(y_uncensored - oof_preds[best_model_key])
    df_err = df[["item_code", "meal_session"]].copy()
    df_err["abs_err"] = best_oof_abs_err
    item_err_map = df_err.groupby(["item_code", "meal_session"])["abs_err"].mean().to_dict()
    std_lookup = {
        f"{k[0]}|{k[1]}": round(max(3.0, min(18.0, float(v) * 0.65)), 2)
        for k, v in item_err_map.items()
    }

    best_oof_rmse = next(
        m["rmse"] for m in comparison if m["model_key"] == best_model_key
    )
    stock_out_rows = int(df["is_stock_out"].sum())

    # Out-of-fold Actual vs Predicted points + top 3 error examples (PDF Section 12)
    actual_vs_predicted: List[Dict[str, Any]] = []
    best_oof_array = oof_preds[best_model_key]
    for i in range(len(df)):
        row = df.iloc[i]
        actual_u = round(float(row["uncensored_demand"]), 2)
        ml_p = round(float(best_oof_array[i]), 2)
        base_p = round(float(oof_baseline[i]), 2)
        err = round(abs(actual_u - ml_p), 2)
        actual_vs_predicted.append(
            {
                "record_date": str(row["record_date"]),
                "item_code": str(row["item_code"]),
                "item_name": str(row["item_name"]),
                "meal_session": str(row["meal_session"]),
                "actual_sold_qty": int(row["sold_qty"]),
                "uncensored_demand": actual_u,
                "is_stock_out": bool(row["is_stock_out"]),
                "baseline_pred": base_p,
                "ml_pred": ml_p,
                "abs_error": err,
                "weather_condition": str(row["weather_condition"]),
                "event_name": str(row["event_name"]),
            }
        )

    top_error_examples = sorted(
        actual_vs_predicted, key=lambda x: -x["abs_error"]
    )[:3]

    metadata = {
        "trained_at_utc": datetime.now(timezone.utc).isoformat(),
        "training_records": int(len(df)),
        "unique_dates": int(unique_dates),
        "stock_out_records_adjusted": stock_out_rows,
        "best_model_key": best_model_key,
        "best_model_label": labels[best_model_key],
        "cv_method": "Leave-One-Day-Out Cross-Validation" if unique_dates >= 2 else "In-Sample",
        "best_oof_rmse": best_oof_rmse,
        "model_comparison": comparison,
        "actual_vs_predicted": actual_vs_predicted,
        "top_error_examples": top_error_examples,
        "baseline_lookup": baseline_lookup,
        "std_lookup": std_lookup,
        "item_sessions": [
            {"item_code": k[0], "meal_session": k[1]}
            for k in sorted(df.groupby(["item_code", "meal_session"]).groups.keys())
        ],
        "synthetic_disclaimer": (
            "Models trained on synthetic example records only (closure days excluded). Metrics reflect synthetic pattern fit, "
            "not real-world accuracy."
        ),
    }
    joblib.dump(metadata, Config.ML_MODELS_DIR / MODEL_FILENAMES["metadata"])
    return metadata


def get_model_metadata() -> Optional[Dict[str, Any]]:
    """Load saved Joblib model metadata if available."""
    meta_path = Config.ML_MODELS_DIR / MODEL_FILENAMES["metadata"]
    if not meta_path.exists():
        return None
    return joblib.load(meta_path)


def _load_or_train_models() -> Tuple[Dict[str, Any], Dict[str, Pipeline]]:
    meta = get_model_metadata()
    if meta is None:
        meta = train_demand_models()

    pipelines: Dict[str, Pipeline] = {}
    for key in ("ridge", "random_forest", "gradient_boosting"):
        path = Config.ML_MODELS_DIR / MODEL_FILENAMES[key]
        if not path.exists():
            meta = train_demand_models()
            break
    for key in ("ridge", "random_forest", "gradient_boosting"):
        pipelines[key] = joblib.load(Config.ML_MODELS_DIR / MODEL_FILENAMES[key])
    return meta, pipelines


def _resolve_context_for_date(
    prediction_date: str, overrides: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    """Fetch weather & event context from MySQL for prediction_date, with optional what-if overrides."""
    overrides = overrides or {}
    with db_cursor() as cursor:
        cursor.execute(
            """
            SELECT id, condition_label,
                   CAST(temperature_c AS DOUBLE) AS temperature_c,
                   CAST(humidity_pct AS DOUBLE) AS humidity_pct,
                   CAST(rainfall_mm AS DOUBLE) AS rainfall_mm,
                   weather_severity
            FROM weather_records
            WHERE record_date = %s
            LIMIT 1
            """,
            (prediction_date,),
        )
        weather = cursor.fetchone()

        cursor.execute(
            """
            SELECT id, event_name, event_type,
                   CAST(expected_attendance_delta_pct AS DOUBLE) AS expected_attendance_delta_pct,
                   impact_level
            FROM college_events
            WHERE event_date = %s AND COALESCE(is_cancelled, 0) = 0
            ORDER BY expected_attendance_delta_pct DESC
            LIMIT 1
            """,
            (prediction_date,),
        )
        event = cursor.fetchone()

    parsed_date = datetime.strptime(prediction_date, "%Y-%m-%d").date()
    return {
        "prediction_date": prediction_date,
        "day_of_week": parsed_date.weekday(),
        "is_weekend": int(parsed_date.weekday() >= 5),
        "weather_record_id": weather["id"] if weather and not overrides.get("custom_scenario") else None,
        "weather_condition": str(
            overrides.get("weather_condition")
            or (weather["condition_label"] if weather else "Sunny")
        ),
        "temperature_c": float(
            overrides.get("temperature_c")
            if overrides.get("temperature_c") is not None
            else (weather["temperature_c"] if weather and weather["temperature_c"] is not None else 29.0)
        ),
        "humidity_pct": float(
            overrides.get("humidity_pct")
            if overrides.get("humidity_pct") is not None
            else (weather["humidity_pct"] if weather and weather["humidity_pct"] is not None else 60.0)
        ),
        "rainfall_mm": float(
            overrides.get("rainfall_mm")
            if overrides.get("rainfall_mm") is not None
            else (weather["rainfall_mm"] if weather and weather["rainfall_mm"] is not None else 0.0)
        ),
        "weather_severity": str(
            overrides.get("weather_severity")
            or (weather["weather_severity"] if weather else "normal")
        ),
        "college_event_id": event["id"] if event and not overrides.get("custom_scenario") else None,
        "event_name": str(
            overrides.get("event_name")
            or (event["event_name"] if event else "Regular College Day")
        ),
        "expected_attendance_delta_pct": float(
            overrides.get("expected_attendance_delta_pct")
            if overrides.get("expected_attendance_delta_pct") is not None
            else (event["expected_attendance_delta_pct"] if event else 0.0)
        ),
        "event_impact_level": str(
            overrides.get("event_impact_level")
            or (event["impact_level"] if event else "none")
        ),
    }


def _default_prediction_date() -> str:
    with db_cursor() as cursor:
        cursor.execute("SELECT MAX(record_date) AS max_date FROM daily_sales")
        row = cursor.fetchone()
    if row and row.get("max_date"):
        max_dt = row["max_date"]
        if hasattr(max_dt, "strftime"):
            return (max_dt + timedelta(days=1)).strftime("%Y-%m-%d")
        parsed = datetime.strptime(str(max_dt), "%Y-%m-%d").date()
        return (parsed + timedelta(days=1)).strftime("%Y-%m-%d")
    return "2026-11-06"


def generate_forecasts(
    prediction_date: Optional[str] = None,
    model_key: Optional[str] = None,
    service_level_pct: float = 90.0,
    save_to_db: bool = True,
    scenario_overrides: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Generate demand forecasts, uncertainty intervals, safe prep quantities, and cost estimates."""
    meta, pipelines = _load_or_train_models()
    chosen_date = prediction_date or _default_prediction_date()
    chosen_model = model_key if model_key in pipelines else meta["best_model_key"]
    sl_pct = min(99.0, max(50.0, float(service_level_pct)))
    z_service = float(norm.ppf(sl_pct / 100.0))

    context = _resolve_context_for_date(chosen_date, overrides=scenario_overrides)

    with db_cursor() as cursor:
        cursor.execute(
            """
            SELECT id, item_code, name, category, unit,
                   CAST(prep_cost_per_unit AS DOUBLE) AS prep_cost_per_unit,
                   CAST(selling_price_per_unit AS DOUBLE) AS selling_price_per_unit,
                   shelf_life_hours, is_perishable, available_qty, reorder_threshold
            FROM food_items
            WHERE is_active = TRUE
            ORDER BY id
            """
        )
        items_by_code = {r["item_code"]: r for r in cursor.fetchall()}

    trained_codes = {slot["item_code"] for slot in (meta.get("item_sessions") or [])}
    untrained_items = [
        {"item_code": code, "name": it["name"], "category": it["category"]}
        for code, it in items_by_code.items()
        if code not in trained_codes
    ]

    item_sessions = meta.get("item_sessions") or [
        {"item_code": code, "meal_session": "lunch"} for code in items_by_code
    ]

    rf_pipe = pipelines["random_forest"]
    rf_prep = rf_pipe.named_steps["prep"]
    rf_model = rf_pipe.named_steps["model"]
    active_pipe = pipelines[chosen_model]

    feature_rows = []
    meta_rows = []
    for slot in item_sessions:
        code = slot["item_code"]
        item = items_by_code.get(code)
        if not item:
            continue
        feature_rows.append(
            {
                "item_code": code,
                "category": item["category"],
                "meal_session": slot["meal_session"],
                "weather_condition": context["weather_condition"],
                "weather_severity": context["weather_severity"],
                "event_impact_level": context["event_impact_level"],
                "day_of_week": context["day_of_week"],
                "is_weekend": context["is_weekend"],
                "temperature_c": context["temperature_c"],
                "humidity_pct": context["humidity_pct"],
                "rainfall_mm": context["rainfall_mm"],
                "expected_attendance_delta_pct": context["expected_attendance_delta_pct"],
                "prep_cost_per_unit": float(item["prep_cost_per_unit"]),
                "selling_price_per_unit": float(item["selling_price_per_unit"]),
            }
        )
        meta_rows.append((item, slot["meal_session"]))

    X_pred = pd.DataFrame(feature_rows)
    ml_preds = np.maximum(0.0, active_pipe.predict(X_pred))
    X_rf_transformed = rf_prep.transform(X_pred)
    tree_preds_matrix = np.array([est.predict(X_rf_transformed) for est in rf_model.estimators_])

    predictions: List[Dict[str, Any]] = []
    for idx, (item, meal_session) in enumerate(meta_rows):
        code = item["item_code"]
        lookup_key = f"{code}|{meal_session}"
        baseline_qty = float(meta["baseline_lookup"].get(lookup_key, ml_preds[idx]))
        predicted_qty = round(float(ml_preds[idx]), 2)

        rf_tree_std = float(np.std(tree_preds_matrix[:, idx]))
        cond_err = float(meta.get("std_lookup", {}).get(lookup_key, 8.0))
        uncertainty_std = round(
            max(
                3.0,
                min(
                    predicted_qty * 0.14,
                    0.35 * rf_tree_std + 0.65 * cond_err,
                ),
            ),
            2,
        )

        conf_lower = round(max(0.0, predicted_qty - 1.645 * uncertainty_std), 2)
        conf_upper = round(predicted_qty + 1.645 * uncertainty_std, 2)
        raw_buffer = z_service * uncertainty_std

        # NFR-01: Food-safety & shelf-life guardrails for perishable items
        shelf_life = int(item.get("shelf_life_hours") or 6)
        is_perishable = bool(item.get("is_perishable", True))
        avail_qty = int(item.get("available_qty") or 0)
        if is_perishable and shelf_life <= 4:
            capped_buffer = min(raw_buffer, predicted_qty * 0.25)
            cap_applied = capped_buffer < raw_buffer
            safety_note = f"Perishable ({shelf_life}h shelf life): batch prep advised, buffer capped at +25%"
        elif is_perishable and shelf_life <= 8:
            capped_buffer = min(raw_buffer, predicted_qty * 0.35)
            cap_applied = capped_buffer < raw_buffer
            safety_note = f"Perishable ({shelf_life}h shelf life): buffer capped at +35%"
        else:
            capped_buffer = raw_buffer
            cap_applied = False
            safety_note = f"Extended shelf life ({shelf_life}h): full safety buffer allowed"

        safe_prep_qty = int(math.ceil(max(0.0, predicted_qty + capped_buffer)))
        net_to_prepare_qty = max(0, safe_prep_qty - avail_qty)

        prep_cost = float(item["prep_cost_per_unit"])
        sell_price = float(item["selling_price_per_unit"])
        margin = max(0.01, sell_price - prep_cost)
        newsvendor_ratio = round((margin / (margin + prep_cost)) * 100.0, 1)

        cost_info = compute_expected_costs(
            prep_qty=safe_prep_qty,
            mean_demand=predicted_qty,
            std_demand=uncertainty_std,
            prep_cost_per_unit=prep_cost,
            selling_price_per_unit=sell_price,
        )

        predictions.append(
            {
                "prediction_date": chosen_date,
                "food_item_id": item["id"],
                "item_code": code,
                "item_name": item["name"],
                "category": item["category"],
                "unit": item["unit"],
                "meal_session": meal_session,
                "model_name": chosen_model,
                "model_version": "v1-synthetic",
                "baseline_predicted_qty": round(baseline_qty, 2),
                "predicted_demand_qty": predicted_qty,
                "uncertainty_std": uncertainty_std,
                "confidence_lower_qty": conf_lower,
                "confidence_upper_qty": conf_upper,
                "safe_prep_qty": safe_prep_qty,
                "available_qty": avail_qty,
                "net_to_prepare_qty": net_to_prepare_qty,
                "shelf_life_hours": shelf_life,
                "is_perishable": is_perishable,
                "shelf_life_cap_applied": cap_applied,
                "food_safety_note": safety_note,
                "service_level_pct": sl_pct,
                "newsvendor_optimal_sl_pct": newsvendor_ratio,
                "prep_cost_per_unit": prep_cost,
                "selling_price_per_unit": sell_price,
                "estimated_waste_cost": cost_info["expected_waste_cost"],
                "estimated_lost_sales_cost": cost_info["expected_lost_margin_cost"],
                "expected_net_profit": cost_info["expected_net_profit"],
                "weather_record_id": context["weather_record_id"],
                "college_event_id": context["college_event_id"],
            }
        )

    if save_to_db and predictions:
        with db_cursor(commit=True) as cursor:
            for p in predictions:
                cursor.execute(
                    """
                    SELECT id FROM demand_predictions
                    WHERE prediction_date = %s AND food_item_id = %s AND meal_session = %s
                    LIMIT 1
                    """,
                    (p["prediction_date"], p["food_item_id"], p["meal_session"]),
                )
                existing = cursor.fetchone()
                if existing:
                    cursor.execute(
                        """
                        UPDATE demand_predictions
                        SET model_name = %s,
                            model_version = %s,
                            baseline_predicted_qty = %s,
                            predicted_demand_qty = %s,
                            uncertainty_std = %s,
                            confidence_lower_qty = %s,
                            confidence_upper_qty = %s,
                            safe_prep_qty = %s,
                            service_level_pct = %s,
                            estimated_waste_cost = %s,
                            estimated_lost_sales_cost = %s,
                            weather_record_id = %s,
                            college_event_id = %s,
                            is_synthetic_based = TRUE
                        WHERE id = %s
                        """,
                        (
                            p["model_name"],
                            p["model_version"],
                            p["baseline_predicted_qty"],
                            p["predicted_demand_qty"],
                            p["uncertainty_std"],
                            p["confidence_lower_qty"],
                            p["confidence_upper_qty"],
                            p["safe_prep_qty"],
                            p["service_level_pct"],
                            p["estimated_waste_cost"],
                            p["estimated_lost_sales_cost"],
                            p["weather_record_id"],
                            p["college_event_id"],
                            existing["id"],
                        ),
                    )
                    p["id"] = existing["id"]
                else:
                    cursor.execute(
                        """
                        INSERT INTO demand_predictions (
                            prediction_date, food_item_id, meal_session, model_name, model_version,
                            baseline_predicted_qty, predicted_demand_qty, uncertainty_std,
                            confidence_lower_qty, confidence_upper_qty, safe_prep_qty,
                            service_level_pct, estimated_waste_cost, estimated_lost_sales_cost,
                            weather_record_id, college_event_id, is_synthetic_based
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, TRUE)
                        """,
                        (
                            p["prediction_date"],
                            p["food_item_id"],
                            p["meal_session"],
                            p["model_name"],
                            p["model_version"],
                            p["baseline_predicted_qty"],
                            p["predicted_demand_qty"],
                            p["uncertainty_std"],
                            p["confidence_lower_qty"],
                            p["confidence_upper_qty"],
                            p["safe_prep_qty"],
                            p["service_level_pct"],
                            p["estimated_waste_cost"],
                            p["estimated_lost_sales_cost"],
                            p["weather_record_id"],
                            p["college_event_id"],
                        ),
                    )
                    p["id"] = cursor.lastrowid

    return {
        "prediction_date": chosen_date,
        "model_used": chosen_model,
        "service_level_pct": sl_pct,
        "context": context,
        "metadata": meta,
        "predictions": predictions,
        "untrained_items": untrained_items,
    }


def list_saved_predictions(prediction_date: Optional[str] = None) -> List[Dict[str, Any]]:
    """Fetch stored demand_predictions joined with food_items."""
    where_sql = "WHERE dp.prediction_date = %s" if prediction_date else ""
    params = (prediction_date,) if prediction_date else ()

    query = f"""
        SELECT
            dp.id,
            CAST(dp.prediction_date AS CHAR) AS prediction_date,
            dp.food_item_id,
            fi.item_code,
            fi.name AS item_name,
            fi.category,
            fi.unit,
            fi.shelf_life_hours,
            fi.is_perishable,
            fi.available_qty,
            fi.reorder_threshold,
            CAST(fi.prep_cost_per_unit AS DOUBLE) AS prep_cost_per_unit,
            CAST(fi.selling_price_per_unit AS DOUBLE) AS selling_price_per_unit,
            dp.meal_session,
            dp.model_name,
            dp.model_version,
            CAST(dp.baseline_predicted_qty AS DOUBLE) AS baseline_predicted_qty,
            CAST(dp.predicted_demand_qty AS DOUBLE) AS predicted_demand_qty,
            CAST(dp.uncertainty_std AS DOUBLE) AS uncertainty_std,
            CAST(dp.confidence_lower_qty AS DOUBLE) AS confidence_lower_qty,
            CAST(dp.confidence_upper_qty AS DOUBLE) AS confidence_upper_qty,
            dp.safe_prep_qty,
            CAST(dp.service_level_pct AS DOUBLE) AS service_level_pct,
            CAST(dp.estimated_waste_cost AS DOUBLE) AS estimated_waste_cost,
            CAST(dp.estimated_lost_sales_cost AS DOUBLE) AS estimated_lost_sales_cost,
            dp.is_synthetic_based
        FROM demand_predictions dp
        JOIN food_items fi ON fi.id = dp.food_item_id
        {where_sql}
        ORDER BY dp.prediction_date DESC, dp.meal_session ASC, fi.item_code ASC
    """
    with db_cursor() as cursor:
        cursor.execute(query, params)
        return cursor.fetchall()
