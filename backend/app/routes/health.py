from datetime import datetime, timezone
from flask import Blueprint, jsonify
from ..config import Config
from ..db import check_db_health

health_bp = Blueprint("health", __name__, url_prefix="/api")


@health_bp.get("/health")
def health_check():
    """Health-check endpoint reporting Flask service and MySQL connectivity."""
    db_status = check_db_health()
    overall_ok = (
        db_status.get("status") == "connected"
        and db_status.get("tables_ready", False)
    )

    payload = {
        "service": Config.APP_NAME,
        "version": Config.APP_VERSION,
        "environment": Config.FLASK_ENV,
        "status": "ok" if overall_ok else "degraded",
        "backend": "running",
        "timestamp_utc": datetime.now(timezone.utc).isoformat(),
        "database": db_status,
        "dataset_notice": (
            "MVP configured for 60-record synthetic example dataset (not real-world accuracy claims)."
        ),
    }
    return jsonify(payload), 200
