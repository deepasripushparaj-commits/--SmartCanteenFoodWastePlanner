"""Emergency CLI script to reset a Main Manager or Staff password locally."""
import getpass
import sys
from werkzeug.security import generate_password_hash
from app.db import db_cursor


def main():
    if len(sys.argv) < 2:
        print("Usage: .\\.venv\\Scripts\\python.exe reset_password.py <user-email>")
        sys.exit(1)

    email = sys.argv[1].strip().lower()
    new_pw = getpass.getpass(f"Enter new password for {email} (min 6 chars): ")
    if len(new_pw) < 6:
        print("Error: Password must be at least 6 characters.")
        sys.exit(1)

    with db_cursor(commit=True) as cursor:
        cursor.execute("SELECT id FROM users WHERE email = %s", (email,))
        row = cursor.fetchone()
        if not row:
            print(f"No user found with email '{email}'.")
            sys.exit(1)
        cursor.execute(
            "UPDATE users SET password_hash = %s WHERE id = %s",
            (generate_password_hash(new_pw), row["id"]),
        )
    print(f"Password successfully updated for {email}.")


if __name__ == "__main__":
    main()
