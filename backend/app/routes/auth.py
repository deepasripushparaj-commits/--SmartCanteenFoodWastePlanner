from flask import Blueprint, g, jsonify, request
from ..services.auth_service import (
    auth_required,
    bootstrap_initial_manager,
    change_own_password,
    complete_password_reset,
    create_staff_user,
    delete_user_account,
    get_bootstrap_status,
    issue_staff_reset_code,
    list_all_users,
    login_user,
    manager_required,
    register_public_user,
    request_password_reset,
    update_user_account,
)

auth_bp = Blueprint("auth", __name__, url_prefix="/api")


@auth_bp.get("/auth/bootstrap-status")
def bootstrap_status_endpoint():
    """Return whether initial Main Manager setup is needed."""
    try:
        return jsonify(get_bootstrap_status()), 200
    except Exception as exc:
        return jsonify({"error": f"Bootstrap check failed: {type(exc).__name__}"}), 500


@auth_bp.post("/auth/bootstrap-manager")
def bootstrap_manager_endpoint():
    """One-time initial Main Manager account creation (disabled once any manager exists)."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = bootstrap_initial_manager(
            full_name=payload.get("full_name", ""),
            email=payload.get("email", ""),
            password=payload.get("password", ""),
        )
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Setup failed: {type(exc).__name__}"}), 500


@auth_bp.post("/auth/register")
def register_endpoint():
    """Public user registration: create a standard account (never Manager)."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = register_public_user(
            full_name=payload.get("full_name", ""),
            email=payload.get("email", ""),
            password=payload.get("password", ""),
            confirm_password=payload.get("confirm_password", ""),
        )
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Registration failed: {type(exc).__name__}"}), 500


@auth_bp.post("/auth/login")
def login_endpoint():
    """Authenticate Manager or Canteen Staff with email and password."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = login_user(
            email=payload.get("email", ""),
            password=payload.get("password", ""),
        )
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Login failed: {type(exc).__name__}"}), 500


@auth_bp.get("/auth/me")
@auth_required
def me_endpoint():
    """Return the currently authenticated user profile."""
    return jsonify({"user": g.current_user}), 200


@auth_bp.post("/auth/change-password")
@auth_required
def change_password_endpoint():
    """Allow logged-in Manager or Staff to change their own password."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = change_own_password(
            user_id=g.current_user["id"],
            current_password=payload.get("current_password", ""),
            new_password=payload.get("new_password", ""),
        )
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Password update failed: {type(exc).__name__}"}), 500


@auth_bp.post("/auth/forgot-password")
def forgot_password_endpoint():
    """Log a password reset request for Main Manager approval."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = request_password_reset(payload.get("email", ""))
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Reset request failed: {type(exc).__name__}"}), 500


@auth_bp.post("/auth/reset-password")
def reset_password_endpoint():
    """Verify recovery code and set a new password."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = complete_password_reset(
            email=payload.get("email", ""),
            reset_code=payload.get("reset_code", ""),
            new_password=payload.get("new_password", ""),
        )
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Password reset failed: {type(exc).__name__}"}), 500


@auth_bp.get("/users")
@manager_required
def list_users_endpoint():
    """Main Manager only: list all Manager and Staff accounts."""
    try:
        users = list_all_users()
        return jsonify({"users": users, "count": len(users)}), 200
    except Exception as exc:
        return jsonify({"error": f"Failed to load users: {type(exc).__name__}"}), 500


@auth_bp.post("/users")
@manager_required
def create_user_endpoint():
    """Main Manager only: create and authorize a new Canteen Staff account."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = create_staff_user(
            full_name=payload.get("full_name", ""),
            email=payload.get("email", ""),
            password=payload.get("password", ""),
            role=payload.get("role", "staff"),
        )
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to create user: {type(exc).__name__}"}), 500


@auth_bp.patch("/users/<int:user_id>")
@manager_required
def update_user_endpoint(user_id: int):
    """Main Manager only: edit staff account details, status, or password."""
    payload = request.get_json(silent=True) or {}
    try:
        res, code = update_user_account(
            target_user_id=user_id,
            acting_user_id=g.current_user["id"],
            payload=payload,
        )
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to update user: {type(exc).__name__}"}), 500


@auth_bp.delete("/users/<int:user_id>")
@manager_required
def delete_user_endpoint(user_id: int):
    """Main Manager only: delete a Canteen Staff account."""
    try:
        res, code = delete_user_account(
            target_user_id=user_id,
            acting_user_id=g.current_user["id"],
        )
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to delete user: {type(exc).__name__}"}), 500


@auth_bp.post("/users/<int:user_id>/issue-reset-code")
@manager_required
def issue_reset_code_endpoint(user_id: int):
    """Main Manager issues a 30-minute one-time password recovery code for a staff member."""
    try:
        res, code = issue_staff_reset_code(user_id)
        return jsonify(res), code
    except Exception as exc:
        return jsonify({"error": f"Failed to issue recovery code: {type(exc).__name__}"}), 500
