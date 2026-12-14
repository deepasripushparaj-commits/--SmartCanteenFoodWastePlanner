from flask import Blueprint, jsonify, request
from ..services.auth_service import auth_required
from ..services.sales_service import (
    create_manual_sales_record,
    get_sales_and_reconciliation,
    get_waste_hotspots,
    import_default_synthetic_csv,
    import_sales_csv_text,
    reconcile_sales_record,
)

sales_bp = Blueprint("sales", __name__, url_prefix="/api")


@sales_bp.get("/sales")
@auth_required
def get_sales():
    """Return daily sales records with inventory reconciliation metrics."""
    try:
        data = get_sales_and_reconciliation(
            record_date=request.args.get("date") or None,
            item_code=request.args.get("item_code") or None,
            meal_session=request.args.get("meal_session") or None,
            reconciliation_status=request.args.get("reconciliation_status") or None,
            stock_out_only=(request.args.get("stock_out_only", "").lower() == "true"),
        )
        return jsonify(data), 200
    except Exception as exc:
        return jsonify({"error": f"Failed to fetch sales data: {type(exc).__name__}: {exc}"}), 500


@sales_bp.post("/sales/import-default")
@auth_required
def import_default_sales():
    """Optional: import the bundled 60-record synthetic CSV safely with duplicate prevention."""
    try:
        result = import_default_synthetic_csv()
        status_code = 200 if result.get("status") == "ok" else 400
        return jsonify(result), status_code
    except FileNotFoundError as exc:
        return jsonify({"error": str(exc)}), 404
    except Exception as exc:
        return jsonify({"error": f"Import failed: {type(exc).__name__}: {exc}"}), 500


@sales_bp.post("/sales/import")
@auth_required
def import_uploaded_sales():
    """Optional: import an uploaded CSV file or raw CSV text safely."""
    try:
        enforce_zero = True
        if "file" in request.files:
            uploaded = request.files["file"]
            if not uploaded or not uploaded.filename:
                return jsonify({"error": "No CSV file selected."}), 400
            csv_text = uploaded.read().decode("utf-8-sig")
            source_name = uploaded.filename
            enforce_zero = (request.form.get("enforce_zero_variance", "true").lower() == "true")
        else:
            body = request.get_json(silent=True) or {}
            csv_text = body.get("csv_content", "")
            source_name = body.get("source_name", "pasted_csv")
            enforce_zero = bool(body.get("enforce_zero_variance", True))
            if not csv_text.strip():
                return jsonify({"error": "Provide a CSV file or csv_content."}), 400

        result = import_sales_csv_text(
            csv_text, source_name=source_name, enforce_zero_variance=enforce_zero
        )
        status_code = 200 if result.get("status") == "ok" else 400
        return jsonify(result), status_code
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"CSV import failed: {type(exc).__name__}: {exc}"}), 500


@sales_bp.post("/sales")
@auth_required
def create_sales():
    """Manual daily sales entry with automatic waste & inventory reconciliation."""
    payload = request.get_json(silent=True) or {}
    if not payload:
        return jsonify({"error": "Request JSON body is required."}), 400
    try:
        result, code = create_manual_sales_record(payload)
        return jsonify(result), code
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Failed to create sales record: {type(exc).__name__}: {exc}"}), 500


@sales_bp.patch("/sales/<int:sale_id>/reconcile")
@auth_required
def patch_reconcile_sale(sale_id: int):
    """Update leftover/adjustment/closure-day fields and recompute reconciliation status."""
    payload = request.get_json(silent=True) or {}
    try:
        result, code = reconcile_sales_record(
            sale_id=sale_id,
            leftover_qty=payload.get("leftover_qty"),
            adjustment_qty=payload.get("adjustment_qty"),
            adjustment_reason=payload.get("adjustment_reason"),
            notes=payload.get("notes"),
            is_closure_day=payload.get("is_closure_day"),
            closure_reason=payload.get("closure_reason"),
        )
        return jsonify(result), code
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400
    except Exception as exc:
        return jsonify({"error": f"Reconciliation failed: {type(exc).__name__}: {exc}"}), 500


@sales_bp.get("/waste/hotspots")
@auth_required
def get_waste_hotspots_endpoint():
    """Return Food Waste Hotspot Analyzer metrics across items, sessions, and days."""
    try:
        return jsonify(get_waste_hotspots()), 200
    except Exception as exc:
        return jsonify({"error": f"Failed to analyze waste hotspots: {type(exc).__name__}: {exc}"}), 500
