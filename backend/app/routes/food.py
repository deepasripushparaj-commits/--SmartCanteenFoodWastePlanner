from flask import Blueprint, Response, jsonify, request, send_from_directory
from ..config import Config
from ..services.auth_service import auth_required
from ..services.food_service import (
    create_food_item,
    delete_food_item,
    get_food_item_image,
    list_food_items_filtered,
    save_uploaded_food_photo,
    update_food_item,
    update_food_stock,
)

food_bp = Blueprint("food", __name__, url_prefix="/api")


@food_bp.get("/food-items")
@auth_required
def get_food_items_endpoint():
    """Return food items with stock status and optional category/search filters."""
    try:
        items = list_food_items_filtered(
            category=request.args.get("category") or None,
            search=request.args.get("search") or None,
            active_only=(request.args.get("active_only", "").lower() == "true"),
        )
        return jsonify({"food_items": items, "count": len(items)}), 200
    except Exception as exc:
        return jsonify({"error": f"Failed to load food items: {type(exc).__name__}: {exc}"}), 500


@food_bp.post("/food-items")
@auth_required
def create_food_item_endpoint():
    """Add a new menu food item."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = create_food_item(payload)
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to create food item: {type(exc).__name__}: {exc}"}), 500


@food_bp.patch("/food-items/<int:item_id>")
@auth_required
def update_food_item_endpoint(item_id: int):
    """Edit food item details, pricing, stock, or image URL."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = update_food_item(item_id, payload)
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to update food item: {type(exc).__name__}: {exc}"}), 500


@food_bp.patch("/food-items/<int:item_id>/stock")
@auth_required
def update_food_stock_endpoint(item_id: int):
    """Update available quantity and reorder threshold."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = update_food_stock(item_id, payload)
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to update stock: {type(exc).__name__}: {exc}"}), 500


@food_bp.post("/food-items/<int:item_id>/photo")
@auth_required
def upload_food_photo_endpoint(item_id: int):
    """Upload a custom food photograph for an item."""
    try:
        file_obj = request.files.get("photo")
        res, code = save_uploaded_food_photo(item_id, file_obj)
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Photo upload failed: {type(exc).__name__}: {exc}"}), 500


@food_bp.delete("/food-items/<int:item_id>")
@auth_required
def delete_food_item_endpoint(item_id: int):
    """Delete an unnecessary food item."""
    try:
        res, code = delete_food_item(item_id)
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to delete food item: {type(exc).__name__}: {exc}"}), 500


@food_bp.get("/food-items/<int:item_id>/image")
def get_food_item_image_endpoint(item_id: int):
    """Serve stored food item photograph directly from MySQL."""
    try:
        result = get_food_item_image(item_id)
        if not result:
            return jsonify({"error": f"Photograph for food item id={item_id} not found."}), 404
        image_bytes, mime_type = result
        resp = Response(image_bytes, status=200, mimetype=mime_type)
        resp.headers["Cache-Control"] = "public, max-age=3600"
        return resp
    except Exception as exc:
        return jsonify({"error": f"Failed to load food image: {type(exc).__name__}"}), 500


@food_bp.get("/uploads/foods/<path:filename>")
def serve_food_upload(filename: str):
    """Serve uploaded custom food item photographs."""
    Config.UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    return send_from_directory(str(Config.UPLOADS_DIR), filename)
