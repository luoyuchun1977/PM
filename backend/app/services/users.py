"""Accounts and sessions."""

import sqlite3
import uuid
from datetime import datetime, timedelta, timezone

from fastapi import HTTPException

from app.database import create_board, utc_now
from app.security import hash_password, hash_token, new_token, verify_password

SESSION_DAYS = 30
INVALID_LOGIN = "Invalid username or password."


def public_user(row: sqlite3.Row) -> dict:
    return {"id": row["id"], "username": row["username"]}


def find_user(connection: sqlite3.Connection, username: str) -> sqlite3.Row | None:
    return connection.execute(
        "SELECT id, username, password_hash FROM users WHERE username = ? COLLATE NOCASE",
        (username,),
    ).fetchone()


def create_user(connection: sqlite3.Connection, username: str, password: str) -> sqlite3.Row:
    """Create an account with a starter board of demo cards."""
    if find_user(connection, username):
        raise HTTPException(status_code=409, detail="That username is taken.")
    now = utc_now()
    user_id = str(uuid.uuid4())
    connection.execute(
        "INSERT INTO users (id, username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        (user_id, username, hash_password(password), now, now),
    )
    create_board(connection, user_id, "My first board", demo_cards=True)
    return find_user(connection, username)


def authenticate(connection: sqlite3.Connection, username: str, password: str) -> sqlite3.Row:
    user = find_user(connection, username)
    if not user or not verify_password(password, user["password_hash"]):
        raise HTTPException(status_code=401, detail=INVALID_LOGIN)
    return user


def create_session(connection: sqlite3.Connection, user_id: str) -> str:
    token = new_token()
    now = datetime.now(timezone.utc)
    connection.execute(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        (hash_token(token), user_id, now.isoformat(), (now + timedelta(days=SESSION_DAYS)).isoformat()),
    )
    return token


def user_for_token(connection: sqlite3.Connection, token: str) -> sqlite3.Row | None:
    return connection.execute(
        """SELECT users.id, users.username, users.password_hash FROM sessions
           JOIN users ON users.id = sessions.user_id
           WHERE sessions.token_hash = ? AND sessions.expires_at > ?""",
        (hash_token(token), utc_now()),
    ).fetchone()


def delete_session(connection: sqlite3.Connection, token: str) -> None:
    connection.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(token),))


def change_password(
    connection: sqlite3.Connection, user: sqlite3.Row, token: str, current: str, new: str
) -> None:
    """Change the password and sign out every other session."""
    if not verify_password(current, user["password_hash"]):
        raise HTTPException(status_code=403, detail="Current password is incorrect.")
    connection.execute(
        "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
        (hash_password(new), utc_now(), user["id"]),
    )
    connection.execute(
        "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", (user["id"], hash_token(token))
    )


def delete_user(connection: sqlite3.Connection, user: sqlite3.Row, password: str) -> None:
    """Delete the account; boards, cards and sessions cascade."""
    if not verify_password(password, user["password_hash"]):
        raise HTTPException(status_code=403, detail="Password is incorrect.")
    connection.execute("DELETE FROM users WHERE id = ?", (user["id"],))
