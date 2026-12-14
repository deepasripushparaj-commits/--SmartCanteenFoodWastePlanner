from contextlib import contextmanager
from typing import Any, Dict, Iterator, List, Optional
import pymysql
from pymysql.cursors import DictCursor
from .config import Config

EXPECTED_TABLES = (
    "users",
    "password_reset_tokens",
    "food_items",
    "weather_records",
    "college_events",
    "daily_sales",
    "demand_predictions",
    "stock_alerts",
    "manager_decisions",
)


def get_mysql_connection(database: Optional[str] = None) -> pymysql.connections.Connection:
    """Create a MySQL connection using environment configuration."""
    if not Config.MYSQL_USER:
        raise ValueError("MYSQL_USER environment variable is not configured.")

    connect_kwargs: Dict[str, Any] = {
        "host": Config.MYSQL_HOST,
        "port": Config.MYSQL_PORT,
        "user": Config.MYSQL_USER,
        "password": Config.MYSQL_PASSWORD,
        "database": database if database is not None else Config.MYSQL_DATABASE,
        "charset": "utf8mb4",
        "cursorclass": DictCursor,
        "connect_timeout": 5,
    }

    if Config.MYSQL_SSL_CA:
        connect_kwargs["ssl"] = {"ca": Config.MYSQL_SSL_CA}

    return pymysql.connect(**connect_kwargs)


@contextmanager
def db_cursor(commit: bool = False) -> Iterator[DictCursor]:
    """Context manager yielding a PyMySQL DictCursor with automatic cleanup."""
    conn = get_mysql_connection()
    try:
        with conn.cursor() as cursor:
            yield cursor
        if commit:
            conn.commit()
    except Exception:
        if commit:
            conn.rollback()
        raise
    finally:
        conn.close()


def check_db_health() -> Dict[str, Any]:
    """Verify MySQL connectivity and check whether core schema tables exist."""
    if not Config.MYSQL_USER or not Config.MYSQL_DATABASE:
        return {
            "status": "unconfigured",
            "database": Config.MYSQL_DATABASE or None,
            "host": Config.MYSQL_HOST,
            "port": Config.MYSQL_PORT,
            "tables_ready": False,
            "missing_tables": list(EXPECTED_TABLES),
            "message": "Set MYSQL_USER, MYSQL_PASSWORD, and MYSQL_DATABASE in backend/.env.",
        }

    conn = None
    try:
        conn = get_mysql_connection()
        with conn.cursor() as cursor:
            cursor.execute("SELECT VERSION() AS mysql_version")
            version_row = cursor.fetchone() or {}

            cursor.execute(
                """
                SELECT table_name AS table_name
                FROM information_schema.tables
                WHERE table_schema = %s
                """,
                (Config.MYSQL_DATABASE,),
            )
            existing_tables: List[str] = [
                row.get("table_name") or row.get("TABLE_NAME")
                for row in cursor.fetchall()
            ]

        missing_tables = [t for t in EXPECTED_TABLES if t not in existing_tables]
        return {
            "status": "connected",
            "engine": "MySQL",
            "mysql_version": version_row.get("mysql_version"),
            "database": Config.MYSQL_DATABASE,
            "host": Config.MYSQL_HOST,
            "port": Config.MYSQL_PORT,
            "tables_ready": len(missing_tables) == 0,
            "expected_tables_count": len(EXPECTED_TABLES),
            "existing_tables_count": len(existing_tables),
            "missing_tables": missing_tables,
        }
    except Exception as exc:
        # Never expose passwords or sensitive connection strings in API responses
        return {
            "status": "disconnected",
            "engine": "MySQL",
            "database": Config.MYSQL_DATABASE,
            "host": Config.MYSQL_HOST,
            "port": Config.MYSQL_PORT,
            "tables_ready": False,
            "missing_tables": list(EXPECTED_TABLES),
            "message": f"MySQL connection failed: {type(exc).__name__}",
        }
    finally:
        if conn is not None:
            conn.close()
