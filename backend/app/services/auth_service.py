import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone
from functools import wraps
from typing import Any, Dict, List, Optional, Tuple

import pymysql
from flask import g, jsonify, request
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from werkzeug.security import check_password_hash, generate_password_hash

from ..config import Config
from ..db import db_cursor

TOKEN_SALT = "smart-canteen-auth-token"
TOKEN_MAX_AGE_SECONDS = 86400  # 24 hours
VALID_ROLES = ("manager", "staff")
EMAIL_REGEX = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _get_serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(Config.SECRET_KEY, salt=TOKEN_SALT)


def _hash_reset_code(code: str) -> str:
    return hashlib.sha256(code.strip().encode("utf-8")).hexdigest()


def create_access_token(user: Dict[str, Any]) -> str:
    """Issue a signed auth token containing user id, email, and role."""
    payload = {
        "uid": int(user["id"]),
        "email": str(user["email"]).lower(),
        "role": str(user["role"]).lower(),
    }
    return _get_serializer().dumps(payload)


def verify_access_token(token: str) -> Optional[Dict[str, Any]]:
    """Verify signed token and load active user from MySQL."""
    if not token:
        return None
    try:
        data = _get_serializer().loads(token, max_age=TOKEN_MAX_AGE_SECONDS)
    except (BadSignature, SignatureExpired):
        return None

    uid = data.get("uid")
    if not uid:
        return None

    with db_cursor() as cursor:
        cursor.execute(
            """
            SELECT id, full_name, email, role, is_active
            FROM users
            WHERE id = %s
            LIMIT 1
            """,
            (int(uid),),
        )
        user = cursor.fetchone()

    if not user or not bool(user["is_active"]):
        return None
    return {
        "id": int(user["id"]),
        "full_name": user["full_name"],
        "email": user["email"],
        "role": user["role"],
        "is_active": bool(user["is_active"]),
    }


def auth_required(fn):
    """Protect API endpoints; requires valid Bearer token in Authorization header."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth_header = request.headers.get("Authorization", "").strip()
        if not auth_header.startswith("Bearer "):
            return jsonify({"error": "Authentication required. Please log in."}), 401
        token = auth_header[7:].strip()
        user = verify_access_token(token)
        if not user:
            return jsonify({"error": "Invalid or expired session token. Please log in again."}), 401
        g.current_user = user
        return fn(*args, **kwargs)

    return wrapper


def manager_required(fn):
    """Restrict administrative endpoints to Main Manager role only."""
    @wraps(fn)
    @auth_required
    def wrapper(*args, **kwargs):
        if g.current_user.get("role") != "manager":
            return jsonify({"error": "Forbidden: Main Manager privileges required."}), 403
        return fn(*args, **kwargs)

    return wrapper


def get_bootstrap_status() -> Dict[str, Any]:
    """Check whether initial Main Manager setup is needed (0 managers in users table)."""
    with db_cursor() as cursor:
        cursor.execute("SELECT COUNT(*) AS cnt FROM users WHERE role = 'manager'")
        row = cursor.fetchone() or {}
        manager_count = int(row.get("cnt") or 0)
    return {
        "needs_setup": manager_count == 0,
        "manager_count": manager_count,
    }


def bootstrap_initial_manager(full_name: str, email: str, password: str) -> Tuple[Dict[str, Any], int]:
    """Create the initial Main Manager account ONLY when zero managers exist (no public signup)."""
    name = (full_name or "").strip()
    clean_email = (email or "").strip().lower()
    if not name or not clean_email or "@" not in clean_email:
        return {"error": "Valid full_name and email address are required."}, 400
    if not password or len(password) < 6:
        return {"error": "Password must be at least 6 characters long."}, 400

    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT COUNT(*) AS cnt FROM users WHERE role = 'manager'")
        if int((cursor.fetchone() or {}).get("cnt") or 0) > 0:
            return {
                "error": "Main Manager account already exists. Please use Sign Up to create a standard user account."
            }, 403

        cursor.execute("SELECT id FROM users WHERE email = %s", (clean_email,))
        if cursor.fetchone():
            return {"error": "An account with this email already exists."}, 409

        pw_hash = generate_password_hash(password)
        cursor.execute(
            """
            INSERT INTO users (full_name, email, password_hash, role, is_active)
            VALUES (%s, %s, %s, 'manager', TRUE)
            """,
            (name, clean_email, pw_hash),
        )
        new_id = cursor.lastrowid

    user = {
        "id": new_id,
        "full_name": name,
        "email": clean_email,
        "role": "manager",
        "is_active": True,
    }
    token = create_access_token(user)
    return {"status": "created", "token": token, "user": user}, 201


def register_public_user(
    full_name: str,
    email: str,
    password: str,
    confirm_password: str,
) -> Tuple[Dict[str, Any], int]:
    """Register a new public user account with standard operational access only."""
    name = (full_name or "").strip()
    clean_email = (email or "").strip().lower()
    pw = password if isinstance(password, str) else ""
    confirm_pw = confirm_password if isinstance(confirm_password, str) else ""

    if len(name) < 2 or len(name) > 100:
        return {"error": "Full name must be between 2 and 100 characters."}, 400
    if not clean_email or len(clean_email) > 150 or not EMAIL_REGEX.match(clean_email):
        return {"error": "Please enter a valid email ID."}, 400
    if len(pw) < 6 or len(pw) > 128:
        return {"error": "Password must be between 6 and 128 characters."}, 400
    if pw != confirm_pw:
        return {"error": "Password and Confirm Password do not match."}, 400

    pw_hash = generate_password_hash(pw)
    try:
        with db_cursor(commit=True) as cursor:
            cursor.execute("SELECT id FROM users WHERE email = %s LIMIT 1", (clean_email,))
            if cursor.fetchone():
                return {"error": f"An account with email '{clean_email}' is already registered."}, 409

            cursor.execute(
                """
                INSERT INTO users (full_name, email, password_hash, role, is_active)
                VALUES (%s, %s, %s, 'staff', TRUE)
                """,
                (name, clean_email, pw_hash),
            )
            new_id = cursor.lastrowid
    except pymysql.err.IntegrityError:
        return {"error": f"An account with email '{clean_email}' is already registered."}, 409

    user = {
        "id": int(new_id),
        "full_name": name,
        "email": clean_email,
        "role": "staff",
        "is_active": True,
    }
    return {
        "status": "created",
        "message": "Account created successfully! Please sign in with your email ID and password.",
        "user": user,
    }, 201


def login_user(email: str, password: str) -> Tuple[Dict[str, Any], int]:
    """Authenticate Main Manager or Canteen Staff using email and password."""
    clean_email = (email or "").strip().lower()
    if not clean_email or not password:
        return {"error": "Email and password are required."}, 400

    with db_cursor() as cursor:
        cursor.execute(
            """
            SELECT id, full_name, email, password_hash, role, is_active
            FROM users
            WHERE email = %s
            LIMIT 1
            """,
            (clean_email,),
        )
        row = cursor.fetchone()

    if not row or not check_password_hash(row["password_hash"], password):
        return {"error": "Invalid email or password."}, 401
    if not bool(row["is_active"]):
        return {"error": "This account has been deactivated by the Main Manager."}, 403

    user = {
        "id": int(row["id"]),
        "full_name": row["full_name"],
        "email": row["email"],
        "role": row["role"],
        "is_active": bool(row["is_active"]),
    }
    token = create_access_token(user)
    return {"status": "ok", "token": token, "user": user}, 200


def change_own_password(
    user_id: int, current_password: str, new_password: str
) -> Tuple[Dict[str, Any], int]:
    """Allow an authenticated user (Manager or Staff) to change their own password."""
    if not current_password or not new_password or len(new_password) < 6:
        return {"error": "Current password and a new password (min 6 chars) are required."}, 400

    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id, password_hash FROM users WHERE id = %s", (user_id,))
        row = cursor.fetchone()
        if not row or not check_password_hash(row["password_hash"], current_password):
            return {"error": "Current password is incorrect."}, 400

        cursor.execute(
            "UPDATE users SET password_hash = %s WHERE id = %s",
            (generate_password_hash(new_password), user_id),
        )
    return {"status": "ok", "message": "Password updated successfully."}, 200


def request_password_reset(email: str) -> Tuple[Dict[str, Any], int]:
    """Record a pending password reset request for the user (approved by Main Manager)."""
    clean_email = (email or "").strip().lower()
    if not clean_email or "@" not in clean_email:
        return {"error": "Enter a valid registered email address."}, 400

    with db_cursor(commit=True) as cursor:
        cursor.execute(
            "SELECT id, role, is_active FROM users WHERE email = %s LIMIT 1",
            (clean_email,),
        )
        user = cursor.fetchone()
        if user and bool(user["is_active"]):
            # Mark prior pending tokens expired before logging a new request
            cursor.execute(
                "UPDATE password_reset_tokens SET status = 'expired' WHERE user_id = %s AND status = 'pending'",
                (user["id"],),
            )
            placeholder = _hash_reset_code(secrets.token_urlsafe(16))
            expires = datetime.now(timezone.utc) + timedelta(minutes=30)
            cursor.execute(
                """
                INSERT INTO password_reset_tokens (user_id, token_hash, status, expires_at)
                VALUES (%s, %s, 'pending', %s)
                """,
                (user["id"], placeholder, expires.strftime("%Y-%m-%d %H:%M:%S")),
            )

    return {
        "status": "ok",
        "message": (
            "If this email is registered and active, a reset request has been logged. "
            "Contact the Main Manager to receive your one-time recovery code (or reset via CLI for Manager recovery)."
        ),
    }, 200


def issue_staff_reset_code(target_user_id: int) -> Tuple[Dict[str, Any], int]:
    """Main Manager issues a one-time 30-minute recovery code for a staff account."""
    with db_cursor(commit=True) as cursor:
        cursor.execute(
            "SELECT id, full_name, email, role FROM users WHERE id = %s LIMIT 1",
            (target_user_id,),
        )
        user = cursor.fetchone()
        if not user:
            return {"error": "User not found."}, 404

        cursor.execute(
            "UPDATE password_reset_tokens SET status = 'expired' WHERE user_id = %s AND status = 'pending'",
            (target_user_id,),
        )
        raw_code = secrets.token_hex(4).upper()
        expires = datetime.now(timezone.utc) + timedelta(minutes=30)
        cursor.execute(
            """
            INSERT INTO password_reset_tokens (user_id, token_hash, status, expires_at)
            VALUES (%s, %s, 'pending', %s)
            """,
            (
                target_user_id,
                _hash_reset_code(raw_code),
                expires.strftime("%Y-%m-%d %H:%M:%S"),
            ),
        )
    return {
        "status": "issued",
        "email": user["email"],
        "reset_code": raw_code,
        "expires_in_minutes": 30,
    }, 200


def complete_password_reset(email: str, reset_code: str, new_password: str) -> Tuple[Dict[str, Any], int]:
    """Verify one-time reset code and set a new password."""
    clean_email = (email or "").strip().lower()
    if not clean_email or not reset_code or not new_password or len(new_password) < 6:
        return {"error": "Email, valid reset code, and new password (min 6 chars) are required."}, 400

    code_hash = _hash_reset_code(reset_code.strip().upper())
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")

    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id, is_active FROM users WHERE email = %s LIMIT 1", (clean_email,))
        user = cursor.fetchone()
        if not user or not bool(user["is_active"]):
            return {"error": "Invalid email or recovery code."}, 400

        cursor.execute(
            """
            SELECT id FROM password_reset_tokens
            WHERE user_id = %s AND token_hash = %s AND status = 'pending' AND expires_at >= %s
            ORDER BY id DESC LIMIT 1
            """,
            (user["id"], code_hash, now_str),
        )
        token_row = cursor.fetchone()
        if not token_row:
            return {"error": "Invalid or expired recovery code."}, 400

        cursor.execute(
            "UPDATE users SET password_hash = %s WHERE id = %s",
            (generate_password_hash(new_password), user["id"]),
        )
        cursor.execute(
            "UPDATE password_reset_tokens SET status = 'used', used_at = %s WHERE id = %s",
            (now_str, token_row["id"]),
        )

    return {"status": "ok", "message": "Password reset successfully. You may now log in."}, 200


def list_all_users() -> List[Dict[str, Any]]:
    """List users (never exposing password hashes) plus pending reset flag."""
    with db_cursor() as cursor:
        cursor.execute(
            """
            SELECT u.id, u.full_name, u.email, u.role, u.is_active,
                   CAST(u.created_at AS CHAR) AS created_at,
                   EXISTS(
                     SELECT 1 FROM password_reset_tokens prt
                     WHERE prt.user_id = u.id AND prt.status = 'pending'
                   ) AS has_pending_reset
            FROM users u
            ORDER BY FIELD(u.role, 'manager', 'staff'), u.id ASC
            """
        )
        rows = cursor.fetchall()
    for r in rows:
        r["is_active"] = bool(r["is_active"])
        r["has_pending_reset"] = bool(r["has_pending_reset"])
    return rows


def create_staff_user(full_name: str, email: str, password: str, role: str = "staff") -> Tuple[Dict[str, Any], int]:
    """Main Manager creates an authorized Canteen Staff account."""
    name = (full_name or "").strip()
    clean_email = (email or "").strip().lower()
    clean_role = (role or "staff").strip().lower()
    if clean_role == "manager":
        return {"error": "Creating another Main Manager account is not allowed. Only Canteen Staff accounts can be created."}, 403
    if clean_role != "staff":
        return {"error": "Role must be 'staff' (Canteen Staff)."}, 400
    if not name or not clean_email or "@" not in clean_email:
        return {"error": "Valid full_name and email ID are required."}, 400
    if not password or len(password) < 6:
        return {"error": "Initial password must be at least 6 characters."}, 400

    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id FROM users WHERE email = %s", (clean_email,))
        if cursor.fetchone():
            return {"error": f"User with email '{clean_email}' already exists."}, 409

        cursor.execute(
            """
            INSERT INTO users (full_name, email, password_hash, role, is_active)
            VALUES (%s, %s, %s, %s, TRUE)
            """,
            (name, clean_email, generate_password_hash(password), "staff"),
        )
        new_id = cursor.lastrowid

    return {
        "status": "created",
        "user": {
            "id": new_id,
            "full_name": name,
            "email": clean_email,
            "role": "staff",
            "is_active": True,
        },
    }, 201


def update_user_account(
    target_user_id: int,
    acting_user_id: int,
    payload: Dict[str, Any],
) -> Tuple[Dict[str, Any], int]:
    """Edit staff/user details, active status, or password (Main Manager only)."""
    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id, full_name, email, role, is_active FROM users WHERE id = %s", (target_user_id,))
        existing = cursor.fetchone()
        if not existing:
            return {"error": "User not found."}, 404

        new_name = str(payload.get("full_name") if payload.get("full_name") is not None else existing["full_name"]).strip()
        new_email = str(payload.get("email") if payload.get("email") is not None else existing["email"]).strip().lower()
        new_role = str(payload.get("role") if payload.get("role") is not None else existing["role"]).strip().lower()
        new_active = bool(payload["is_active"]) if "is_active" in payload else bool(existing["is_active"])

        if new_role not in VALID_ROLES:
            return {"error": "Role must be 'manager' or 'staff'."}, 400
        if not new_name or not new_email or "@" not in new_email:
            return {"error": "Valid full_name and email are required."}, 400

        if target_user_id == acting_user_id and not new_active:
            return {"error": "You cannot deactivate your own Main Manager account."}, 400
        if existing["role"] == "manager" and (new_role != "manager" or not new_active):
            cursor.execute("SELECT COUNT(*) AS cnt FROM users WHERE role = 'manager' AND is_active = TRUE")
            if int((cursor.fetchone() or {}).get("cnt") or 0) <= 1:
                return {"error": "Cannot deactivate or demote the only active Main Manager."}, 400

        cursor.execute("SELECT id FROM users WHERE email = %s AND id <> %s", (new_email, target_user_id))
        if cursor.fetchone():
            return {"error": f"Email '{new_email}' is already used by another user."}, 409

        cursor.execute(
            "UPDATE users SET full_name = %s, email = %s, role = %s, is_active = %s WHERE id = %s",
            (new_name, new_email, new_role, new_active, target_user_id),
        )

        new_pw = payload.get("password")
        if new_pw:
            if len(str(new_pw)) < 6:
                return {"error": "Password must be at least 6 characters."}, 400
            cursor.execute(
                "UPDATE users SET password_hash = %s WHERE id = %s",
                (generate_password_hash(str(new_pw)), target_user_id),
            )

    return {
        "status": "updated",
        "user": {
            "id": target_user_id,
            "full_name": new_name,
            "email": new_email,
            "role": new_role,
            "is_active": new_active,
        },
    }, 200


def delete_user_account(target_user_id: int, acting_user_id: int) -> Tuple[Dict[str, Any], int]:
    """Delete a Canteen Staff account (prevents deleting self or sole Main Manager)."""
    if target_user_id == acting_user_id:
        return {"error": "You cannot delete your own account while logged in."}, 400

    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id, role FROM users WHERE id = %s", (target_user_id,))
        existing = cursor.fetchone()
        if not existing:
            return {"error": "User not found."}, 404

        if existing["role"] == "manager":
            cursor.execute("SELECT COUNT(*) AS cnt FROM users WHERE role = 'manager'")
            if int((cursor.fetchone() or {}).get("cnt") or 0) <= 1:
                return {"error": "Cannot delete the only Main Manager account."}, 400

        cursor.execute("DELETE FROM users WHERE id = %s", (target_user_id,))
    return {"status": "deleted", "id": target_user_id}, 200
