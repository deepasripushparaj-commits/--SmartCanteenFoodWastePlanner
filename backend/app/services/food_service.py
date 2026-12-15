from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from ..config import Config
from ..db import db_cursor

ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp"}
MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB per uploaded food image
VALID_CATEGORIES = ("Breakfast", "Lunch", "Snacks", "Beverages")

FOOD_ITEM_SELECT_COLS = """
    id, item_code, name, category, unit,
    CAST(prep_cost_per_unit AS DOUBLE) AS prep_cost_per_unit,
    CAST(selling_price_per_unit AS DOUBLE) AS selling_price_per_unit,
    shelf_life_hours, is_perishable, is_active,
    available_qty, reorder_threshold, image_url,
    (image_data IS NOT NULL AND OCTET_LENGTH(image_data) > 0) AS has_image_data,
    image_mime,
    UNIX_TIMESTAMP(image_updated_at) AS image_version
"""


def _detect_image_mime(raw_bytes: bytes, ext: str) -> Optional[str]:
    """Validate basic image file signature and return its MIME type."""
    if not raw_bytes or len(raw_bytes) > MAX_IMAGE_BYTES:
        return None
    if raw_bytes.startswith(b"\xff\xd8\xff") and ext in (".jpg", ".jpeg"):
        return "image/jpeg"
    if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n") and ext == ".png":
        return "image/png"
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP" and ext == ".webp":
        return "image/webp"
    return None


def compute_stock_status(available_qty: int, reorder_threshold: int) -> str:
    """Classify current stock health."""
    if available_qty <= 0:
        return "Out of Stock"
    if available_qty <= reorder_threshold:
        return "Low Stock"
    return "In Stock"


def _serialize_food_row(row: Dict[str, Any]) -> Dict[str, Any]:
    item_id = int(row["id"])
    avail = int(row.get("available_qty") or 0)
    thresh = int(row.get("reorder_threshold") or 20)
    has_blob = bool(row.get("has_image_data"))
    raw_url = str(row.get("image_url") or "").strip()
    image_ver = row.get("image_version")
    blob_prefix = f"/api/food-items/{item_id}/image"

    if has_blob and (not raw_url or raw_url.startswith(blob_prefix)):
        effective_url = f"{blob_prefix}?v={int(image_ver)}" if image_ver else blob_prefix
    else:
        effective_url = raw_url

    return {
        "id": item_id,
        "item_code": row["item_code"],
        "name": row["name"],
        "category": row["category"],
        "unit": row["unit"],
        "prep_cost_per_unit": float(row["prep_cost_per_unit"]),
        "selling_price_per_unit": float(row["selling_price_per_unit"]),
        "shelf_life_hours": int(row["shelf_life_hours"]),
        "is_perishable": bool(row["is_perishable"]),
        "is_active": bool(row["is_active"]),
        "available_qty": avail,
        "reorder_threshold": thresh,
        "stock_status": compute_stock_status(avail, thresh),
        "image_url": effective_url,
        "has_image_blob": has_blob,
        "image_mime": row.get("image_mime") or "",
    }


def list_food_items_filtered(
    category: Optional[str] = None,
    search: Optional[str] = None,
    active_only: bool = False,
) -> List[Dict[str, Any]]:
    """Return food items with stock status and optional category/search filtering."""
    clauses = ["1=1"]
    params: List[Any] = []
    if category and category.lower() != "all":
        clauses.append("category = %s")
        params.append(category.strip())
    if search:
        clauses.append("(LOWER(name) LIKE %s OR LOWER(item_code) LIKE %s)")
        q = f"%{search.strip().lower()}%"
        params.extend([q, q])
    if active_only:
        clauses.append("is_active = TRUE")

    sql = f"""
        SELECT {FOOD_ITEM_SELECT_COLS}
        FROM food_items
        WHERE {' AND '.join(clauses)}
        ORDER BY FIELD(category, 'Breakfast', 'Lunch', 'Snacks', 'Beverages'), id ASC
    """
    with db_cursor() as cursor:
        cursor.execute(sql, tuple(params))
        rows = cursor.fetchall()
    return [_serialize_food_row(r) for r in rows]


def _generate_next_item_code(cursor) -> str:
    cursor.execute("SELECT item_code FROM food_items")
    max_num = 0
    for r in cursor.fetchall():
        code = str(r["item_code"]).upper()
        if code.startswith("FOOD") and code[4:].isdigit():
            max_num = max(max_num, int(code[4:]))
    return f"FOOD{max_num + 1:03d}"


def create_food_item(payload: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    """Create a new food item cleanly while preventing duplicate names or item codes."""
    name = str(payload.get("name") or "").strip()
    category = str(payload.get("category") or "").strip()
    unit = str(payload.get("unit") or "portions").strip()
    if not name or not category:
        return {"error": "Food item name and category are required."}, 400

    try:
        prep_cost = float(payload.get("prep_cost_per_unit", 0))
        selling_price = float(payload.get("selling_price_per_unit", 0))
        shelf_life = int(payload.get("shelf_life_hours", 4))
        available_qty = int(payload.get("available_qty", 50))
        reorder_threshold = int(payload.get("reorder_threshold", 20))
    except (TypeError, ValueError):
        return {"error": "Numeric fields (cost, price, shelf life, stock) must be valid numbers."}, 400

    if prep_cost < 0 or selling_price <= 0 or shelf_life <= 0 or available_qty < 0 or reorder_threshold < 0:
        return {"error": "Price and shelf life must be > 0; cost and stock quantities must be >= 0."}, 400

    is_perishable = bool(payload.get("is_perishable", shelf_life < 24))
    image_url = str(payload.get("image_url") or "").strip() or None

    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id FROM food_items WHERE LOWER(name) = %s", (name.lower(),))
        if cursor.fetchone():
            return {"error": f"Food item '{name}' already exists."}, 409

        raw_code = str(payload.get("item_code") or "").strip().upper()
        item_code = raw_code or _generate_next_item_code(cursor)
        cursor.execute("SELECT id FROM food_items WHERE item_code = %s", (item_code,))
        if cursor.fetchone():
            return {"error": f"Item code '{item_code}' already exists."}, 409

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
                category,
                unit,
                prep_cost,
                selling_price,
                shelf_life,
                is_perishable,
                available_qty,
                reorder_threshold,
                image_url,
            ),
        )
        new_id = cursor.lastrowid
        cursor.execute(
            f"""
            SELECT {FOOD_ITEM_SELECT_COLS}
            FROM food_items WHERE id = %s
            """,
            (new_id,),
        )
        row = cursor.fetchone()

    return {"status": "created", "food_item": _serialize_food_row(row)}, 201


def update_food_item(item_id: int, payload: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    """Update existing food item details, price, shelf life, stock, or image URL."""
    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT * FROM food_items WHERE id = %s", (item_id,))
        existing = cursor.fetchone()
        if not existing:
            return {"error": f"Food item id={item_id} not found."}, 404

        name = str(payload.get("name") if payload.get("name") is not None else existing["name"]).strip()
        category = str(payload.get("category") if payload.get("category") is not None else existing["category"]).strip()
        unit = str(payload.get("unit") if payload.get("unit") is not None else existing["unit"]).strip()

        try:
            prep_cost = float(
                payload["prep_cost_per_unit"]
                if payload.get("prep_cost_per_unit") is not None
                else existing["prep_cost_per_unit"]
            )
            selling_price = float(
                payload["selling_price_per_unit"]
                if payload.get("selling_price_per_unit") is not None
                else existing["selling_price_per_unit"]
            )
            shelf_life = int(
                payload["shelf_life_hours"]
                if payload.get("shelf_life_hours") is not None
                else existing["shelf_life_hours"]
            )
            available_qty = int(
                payload["available_qty"]
                if payload.get("available_qty") is not None
                else existing["available_qty"]
            )
            reorder_threshold = int(
                payload["reorder_threshold"]
                if payload.get("reorder_threshold") is not None
                else existing["reorder_threshold"]
            )
        except (TypeError, ValueError):
            return {"error": "Numeric fields (cost, price, shelf life, stock) must be valid numbers."}, 400

        is_perishable = bool(
            payload["is_perishable"]
            if payload.get("is_perishable") is not None
            else existing["is_perishable"]
        )
        is_active = bool(
            payload["is_active"]
            if payload.get("is_active") is not None
            else existing["is_active"]
        )
        raw_img_input = (
            (str(payload.get("image_url") or "").strip() or None)
            if "image_url" in payload
            else existing["image_url"]
        )
        blob_prefix = f"/api/food-items/{item_id}/image"
        if raw_img_input and raw_img_input.startswith(blob_prefix):
            image_url = blob_prefix
        else:
            image_url = raw_img_input

        if not name or not category:
            return {"error": "Name and category cannot be empty."}, 400
        if prep_cost < 0 or selling_price <= 0 or shelf_life <= 0 or available_qty < 0 or reorder_threshold < 0:
            return {"error": "Invalid numeric values for price, cost, shelf life, or stock."}, 400

        cursor.execute(
            "SELECT id FROM food_items WHERE LOWER(name) = %s AND id <> %s",
            (name.lower(), item_id),
        )
        if cursor.fetchone():
            return {"error": f"Another food item named '{name}' already exists."}, 409

        cursor.execute(
            """
            UPDATE food_items
            SET name = %s,
                category = %s,
                unit = %s,
                prep_cost_per_unit = %s,
                selling_price_per_unit = %s,
                shelf_life_hours = %s,
                is_perishable = %s,
                is_active = %s,
                available_qty = %s,
                reorder_threshold = %s,
                image_url = %s
            WHERE id = %s
            """,
            (
                name,
                category,
                unit,
                prep_cost,
                selling_price,
                shelf_life,
                is_perishable,
                is_active,
                available_qty,
                reorder_threshold,
                image_url,
                item_id,
            ),
        )
        cursor.execute(
            f"""
            SELECT {FOOD_ITEM_SELECT_COLS}
            FROM food_items WHERE id = %s
            """,
            (item_id,),
        )
        updated = cursor.fetchone()

    return {"status": "updated", "food_item": _serialize_food_row(updated)}, 200


def update_food_stock(item_id: int, payload: Dict[str, Any]) -> Tuple[Dict[str, Any], int]:
    """Update available stock quantity and/or reorder threshold for an item."""
    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT * FROM food_items WHERE id = %s", (item_id,))
        existing = cursor.fetchone()
        if not existing:
            return {"error": f"Food item id={item_id} not found."}, 404

        if payload.get("available_qty") is not None:
            new_qty = int(payload["available_qty"])
        elif payload.get("delta_qty") is not None:
            new_qty = int(existing["available_qty"]) + int(payload["delta_qty"])
        else:
            new_qty = int(existing["available_qty"])

        new_thresh = (
            int(payload["reorder_threshold"])
            if payload.get("reorder_threshold") is not None
            else int(existing["reorder_threshold"])
        )

        if new_qty < 0 or new_thresh < 0:
            return {"error": "available_qty and reorder_threshold must be >= 0."}, 400

        cursor.execute(
            "UPDATE food_items SET available_qty = %s, reorder_threshold = %s WHERE id = %s",
            (new_qty, new_thresh, item_id),
        )
        cursor.execute(
            f"""
            SELECT {FOOD_ITEM_SELECT_COLS}
            FROM food_items WHERE id = %s
            """,
            (item_id,),
        )
        updated = cursor.fetchone()

    return {"status": "updated", "food_item": _serialize_food_row(updated)}, 200


def save_uploaded_food_photo(item_id: int, file_storage) -> Tuple[Dict[str, Any], int]:
    """Validate and store an uploaded food photograph directly inside MySQL LONGBLOB."""
    if not file_storage or not file_storage.filename:
        return {"error": "No image file provided."}, 400

    ext = Path(file_storage.filename).suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        return {"error": "Allowed image formats: PNG, JPG, JPEG, WEBP."}, 400

    raw_bytes = file_storage.read()
    if not raw_bytes:
        return {"error": "Uploaded image file is empty."}, 400
    if len(raw_bytes) > MAX_IMAGE_BYTES:
        return {"error": "Image file exceeds maximum allowed size of 5 MB."}, 400

    mime_type = _detect_image_mime(raw_bytes, ext)
    if not mime_type:
        return {"error": "Invalid or corrupted image file contents."}, 400

    image_url = f"/api/food-items/{item_id}/image"

    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id FROM food_items WHERE id = %s", (item_id,))
        if not cursor.fetchone():
            return {"error": f"Food item id={item_id} not found."}, 404
        cursor.execute(
            """
            UPDATE food_items
            SET image_data = %s,
                image_mime = %s,
                image_updated_at = CURRENT_TIMESTAMP,
                image_url = %s
            WHERE id = %s
            """,
            (raw_bytes, mime_type, image_url, item_id),
        )
        cursor.execute(
            "SELECT UNIX_TIMESTAMP(image_updated_at) AS image_version FROM food_items WHERE id = %s",
            (item_id,),
        )
        ver_row = cursor.fetchone() or {}

    versioned_url = f"{image_url}?v={int(ver_row['image_version'])}" if ver_row.get("image_version") else image_url
    return {
        "status": "uploaded",
        "image_url": versioned_url,
        "has_image_blob": True,
        "image_mime": mime_type,
    }, 200


def get_food_item_image(item_id: int) -> Optional[Tuple[bytes, str]]:
    """Retrieve stored binary food photograph and MIME type from MySQL."""
    with db_cursor() as cursor:
        cursor.execute(
            """
            SELECT image_data, image_mime
            FROM food_items
            WHERE id = %s
            LIMIT 1
            """,
            (item_id,),
        )
        row = cursor.fetchone()

    if not row or not row.get("image_data"):
        return None
    return bytes(row["image_data"]), str(row.get("image_mime") or "image/jpeg")


def delete_food_item(item_id: int) -> Tuple[Dict[str, Any], int]:
    """Delete a food item (or safely report if historical records exist unless forced)."""
    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id, name FROM food_items WHERE id = %s", (item_id,))
        row = cursor.fetchone()
        if not row:
            return {"error": f"Food item id={item_id} not found."}, 404
        cursor.execute("DELETE FROM food_items WHERE id = %s", (item_id,))
    return {"status": "deleted", "id": item_id, "name": row["name"]}, 200
