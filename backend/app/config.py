import os
from pathlib import Path
from dotenv import load_dotenv

# Load backend/.env if present (never commit .env to version control)
BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Config:
    """Application configuration sourced strictly from environment variables."""

    APP_NAME = "Smart Canteen Food Waste Planner API"
    APP_VERSION = "0.1.0-foundation"

    FLASK_ENV = os.getenv("FLASK_ENV", "development")
    DEBUG = os.getenv("FLASK_DEBUG", "0") == "1"
    SECRET_KEY = os.getenv("SECRET_KEY", "dev-only-change-before-production")

    # CORS settings
    CORS_ORIGINS = [
        origin.strip()
        for origin in os.getenv(
            "CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if origin.strip()
    ]

    # MySQL settings (MySQL ONLY - no SQLite fallback)
    MYSQL_HOST = os.getenv("MYSQL_HOST", "127.0.0.1")
    MYSQL_PORT = int(os.getenv("MYSQL_PORT", "3306"))
    MYSQL_USER = os.getenv("MYSQL_USER", "")
    MYSQL_PASSWORD = os.getenv("MYSQL_PASSWORD", "")
    MYSQL_DATABASE = os.getenv("MYSQL_DATABASE", "smart_canteen_db")
    MYSQL_SSL_CA = os.getenv("MYSQL_SSL_CA", "")

    # Project paths for data, uploads, and ML artifacts
    PROJECT_ROOT = BASE_DIR.parent
    DATA_DIR = PROJECT_ROOT / "data"
    ML_MODELS_DIR = PROJECT_ROOT / "ml_models"
    UPLOADS_DIR = BASE_DIR / "uploads" / "foods"
