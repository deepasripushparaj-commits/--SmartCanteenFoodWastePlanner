"""Safe, idempotent MySQL 8.0 schema migration and non-duplicating catalog enrichment."""

from typing import Dict, List, Tuple
from .config import Config
from .db import db_cursor

# Initial catalog items from project specification (preserved alongside existing FOOD001..FOOD010)
# Format: (item_code, name, category, unit, prep_cost, selling_price, shelf_life_hours, avail_qty, threshold, image_url)
CATALOG_ITEMS: List[Tuple[str, str, str, str, float, float, int, int, int, str]] = [
    ("FOOD001", "Idli", "Breakfast", "portions", 8.00, 15.00, 6, 85, 25, "/images/foods/idli.jpg"),
    ("FOOD002", "Dosa", "Breakfast", "portions", 12.00, 25.00, 4, 70, 20, "/images/foods/dosa.jpg"),
    ("FOOD003", "Pongal", "Breakfast", "portions", 15.00, 30.00, 4, 55, 18, "/images/foods/pongal.jpg"),
    ("FOOD004", "Veg Meals", "Lunch", "portions", 35.00, 60.00, 4, 95, 25, "/images/foods/veg-meals.jpg"),
    ("FOOD005", "Curd Rice", "Lunch", "portions", 20.00, 35.00, 4, 65, 20, "/images/foods/curd-rice.jpg"),
    ("FOOD006", "Lemon Rice", "Lunch", "portions", 18.00, 30.00, 4, 60, 20, "/images/foods/lemon-rice.jpg"),
    ("FOOD007", "Samosa", "Snacks", "pieces", 8.00, 15.00, 8, 90, 30, "/images/foods/samosa.jpg"),
    ("FOOD008", "Veg Sandwich", "Snacks", "pieces", 20.00, 35.00, 4, 48, 18, "/images/foods/sandwich.jpg"),
    ("FOOD009", "Tea", "Beverages", "cups", 5.00, 10.00, 2, 120, 35, "/images/foods/tea.jpg"),
    ("FOOD010", "Coffee", "Beverages", "cups", 7.00, 12.00, 2, 95, 30, "/images/foods/coffee.jpg"),
    # Additional category examples specified in requirements (inserted only if missing)
    ("FOOD011", "Poori", "Breakfast", "portions", 14.00, 28.00, 4, 60, 20, "/images/foods/poori.jpg"),
    ("FOOD012", "Upma", "Breakfast", "portions", 10.00, 20.00, 4, 50, 15, "/images/foods/upma.jpg"),
    ("FOOD013", "Vada", "Breakfast", "pieces", 7.00, 15.00, 5, 75, 25, "/images/foods/vada.jpg"),
    ("FOOD014", "Sambar Rice", "Lunch", "portions", 22.00, 40.00, 4, 65, 20, "/images/foods/sambar-rice.jpg"),
    ("FOOD015", "Variety Rice", "Lunch", "portions", 20.00, 38.00, 4, 55, 18, "/images/foods/variety-rice.jpg"),
    ("FOOD016", "Chicken Rice", "Lunch", "portions", 45.00, 80.00, 3, 45, 15, "/images/foods/chicken-rice.jpg"),
    ("FOOD017", "Bajji", "Snacks", "pieces", 7.00, 15.00, 4, 80, 25, "/images/foods/bajji.jpg"),
    ("FOOD018", "Puffs", "Snacks", "pieces", 12.00, 22.00, 6, 40, 15, "/images/foods/puffs.jpg"),
    ("FOOD019", "Biscuits", "Snacks", "packets", 6.00, 12.00, 72, 110, 25, "/images/foods/biscuits.jpg"),
    ("FOOD020", "Milk", "Beverages", "cups", 8.00, 15.00, 3, 55, 20, "/images/foods/milk.jpg"),
    ("FOOD021", "Fresh Juice", "Beverages", "glasses", 18.00, 35.00, 3, 42, 15, "/images/foods/fresh-juice.jpg"),
    ("FOOD022", "Badam Milk", "Beverages", "cups", 15.00, 30.00, 3, 35, 15, "/images/foods/badam-milk.jpg"),
]


def _column_exists(cursor, table: str, column: str) -> bool:
    cursor.execute(
        """
        SELECT COUNT(*) AS cnt
        FROM information_schema.columns
        WHERE table_schema = %s AND table_name = %s AND column_name = %s
        """,
        (Config.MYSQL_DATABASE, table, column),
    )
    row = cursor.fetchone() or {}
    return int(row.get("cnt") or row.get("CNT") or 0) > 0


def run_safe_migrations() -> Dict[str, object]:
    """Apply schema upgrades idempotently without deleting or resetting existing data."""
    applied: List[str] = []

    with db_cursor(commit=True) as cursor:
        # 1. Users role normalization
        cursor.execute("UPDATE users SET role = 'manager' WHERE role = 'admin'")
        cursor.execute(
            """
            SELECT COLUMN_TYPE AS col_type
            FROM information_schema.columns
            WHERE table_schema = %s AND table_name = 'users' AND column_name = 'role'
            """,
            (Config.MYSQL_DATABASE,),
        )
        role_col = cursor.fetchone() or {}
        col_type = str(role_col.get("col_type") or role_col.get("COL_TYPE") or "")
        if "'admin'" in col_type:
            cursor.execute(
                "ALTER TABLE users MODIFY COLUMN role ENUM('manager', 'staff') NOT NULL DEFAULT 'staff'"
            )
            applied.append("users.role_enum_normalized")

        # 2. Password reset tokens table
        cursor.execute(
            """
            CREATE TABLE IF NOT EXISTS password_reset_tokens (
              id INT AUTO_INCREMENT PRIMARY KEY,
              user_id INT NOT NULL,
              token_hash VARCHAR(64) NOT NULL,
              status ENUM('pending', 'used', 'expired') NOT NULL DEFAULT 'pending',
              requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
              expires_at TIMESTAMP NOT NULL,
              used_at TIMESTAMP NULL,
              CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
              INDEX idx_reset_user_status (user_id, status)
            ) ENGINE=InnoDB
            """
        )

        # 3. Food items columns
        if not _column_exists(cursor, "food_items", "available_qty"):
            cursor.execute(
                "ALTER TABLE food_items ADD COLUMN available_qty INT NOT NULL DEFAULT 60 AFTER is_active"
            )
            applied.append("food_items.available_qty")
        if not _column_exists(cursor, "food_items", "reorder_threshold"):
            cursor.execute(
                "ALTER TABLE food_items ADD COLUMN reorder_threshold INT NOT NULL DEFAULT 20 AFTER available_qty"
            )
            applied.append("food_items.reorder_threshold")
        if not _column_exists(cursor, "food_items", "image_url"):
            cursor.execute(
                "ALTER TABLE food_items ADD COLUMN image_url VARCHAR(500) NULL AFTER reorder_threshold"
            )
            applied.append("food_items.image_url")

        # 4. College events cancellation flag
        if not _column_exists(cursor, "college_events", "is_cancelled"):
            cursor.execute(
                "ALTER TABLE college_events ADD COLUMN is_cancelled BOOLEAN NOT NULL DEFAULT FALSE AFTER impact_level"
            )
            applied.append("college_events.is_cancelled")

        # 5. Daily sales closure day flags
        if not _column_exists(cursor, "daily_sales", "is_closure_day"):
            cursor.execute(
                "ALTER TABLE daily_sales ADD COLUMN is_closure_day BOOLEAN NOT NULL DEFAULT FALSE AFTER is_weekend"
            )
            applied.append("daily_sales.is_closure_day")
        if not _column_exists(cursor, "daily_sales", "closure_reason"):
            cursor.execute(
                "ALTER TABLE daily_sales ADD COLUMN closure_reason VARCHAR(255) NULL AFTER is_closure_day"
            )
            applied.append("daily_sales.closure_reason")

        # 6. Stock alerts enum expansion for 'low_stock'
        cursor.execute(
            """
            SELECT COLUMN_TYPE AS col_type
            FROM information_schema.columns
            WHERE table_schema = %s AND table_name = 'stock_alerts' AND column_name = 'alert_type'
            """,
            (Config.MYSQL_DATABASE,),
        )
        alert_col = cursor.fetchone() or {}
        alert_type_def = str(alert_col.get("col_type") or alert_col.get("COL_TYPE") or "")
        if "'low_stock'" not in alert_type_def:
            cursor.execute(
                """
                ALTER TABLE stock_alerts
                MODIFY COLUMN alert_type ENUM(
                  'low_stock',
                  'stock_out_risk',
                  'overproduction_risk',
                  'reconciliation_mismatch',
                  'weather_surge',
                  'event_surge'
                ) NOT NULL
                """
            )
            applied.append("stock_alerts.low_stock_enum")

        # 7. Populate image_url on existing items (only if null/empty) and insert missing catalog examples
        cursor.execute("SELECT id, item_code, LOWER(name) AS lname, image_url FROM food_items")
        existing_rows = cursor.fetchall()
        existing_by_code = {r["item_code"].upper(): r for r in existing_rows}
        existing_by_name = {r["lname"]: r for r in existing_rows}

        inserted_items = 0
        updated_photos = 0
        for item_code, name, cat, unit, prep, sell, shelf, avail, thresh, img in CATALOG_ITEMS:
            match = existing_by_code.get(item_code) or existing_by_name.get(name.lower())
            if match:
                cur_img = str(match.get("image_url") or "")
                if not cur_img or cur_img.endswith(".png") and cur_img.startswith("/images/foods/"):
                    cursor.execute(
                        "UPDATE food_items SET image_url = %s WHERE id = %s",
                        (img, match["id"]),
                    )
                    updated_photos += 1
            else:
                cursor.execute(
                    """
                    INSERT INTO food_items (
                        item_code, name, category, unit,
                        prep_cost_per_unit, selling_price_per_unit,
                        shelf_life_hours, is_perishable, is_active,
                        available_qty, reorder_threshold, image_url
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, TRUE, %s, %s, %s)
                    """,
                    (
                        item_code,
                        name,
                        cat,
                        unit,
                        prep,
                        sell,
                        shelf,
                        shelf < 24,
                        avail,
                        thresh,
                        img,
                    ),
                )
                inserted_items += 1

    return {
        "status": "ok",
        "applied_migrations": applied,
        "updated_existing_photos": updated_photos,
        "inserted_catalog_items": inserted_items,
    }


if __name__ == "__main__":
    print(run_safe_migrations())
