import os
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path

from app.security import hash_password


BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATABASE_PATH = BASE_DIR / "data" / "pm.db"
DATABASE_PATH = Path(os.getenv("PM_DATABASE_PATH", DEFAULT_DATABASE_PATH))

DEMO_COLUMNS = [
    ("backlog", "Backlog"),
    ("discovery", "Discovery"),
    ("progress", "In Progress"),
    ("review", "Review"),
    ("done", "Done"),
]

DEMO_CARDS = [
    ("backlog", "Align roadmap themes", "Draft quarterly themes with impact statements and metrics."),
    ("backlog", "Gather customer signals", "Review support tags, sales notes, and churn feedback."),
    ("discovery", "Prototype analytics view", "Sketch initial dashboard layout and key drill-downs."),
    ("progress", "Refine status language", "Standardize column labels and tone across the board."),
    ("progress", "Design card layout", "Add hierarchy and spacing for scanning dense lists."),
    ("review", "QA micro-interactions", "Verify hover, focus, and loading states."),
    ("done", "Ship marketing page", "Final copy approved and asset pack delivered."),
    ("done", "Close onboarding sprint", "Document release notes and share internally."),
]


@contextmanager
def transaction() -> Iterator[sqlite3.Connection]:
    """Open a connection, commit on success, roll back on error, always close."""
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex}"


SCHEMA_VERSION = 2

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS boards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS columns (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    role TEXT NOT NULL,
    title TEXT NOT NULL,
    position INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(board_id, role),
    UNIQUE(board_id, position)
);

CREATE TABLE IF NOT EXISTS cards (
    id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    column_id TEXT NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    position INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(column_id, position)
);

CREATE INDEX IF NOT EXISTS boards_user_id ON boards(user_id);
CREATE INDEX IF NOT EXISTS sessions_user_id ON sessions(user_id);
"""

# Version 1 (the single-board MVP) had no password_hash or sessions and allowed
# one board per user (boards.user_id UNIQUE).
MIGRATE_V1_TO_V2 = """
ALTER TABLE users ADD COLUMN password_hash TEXT NOT NULL DEFAULT '';
CREATE TABLE boards_v2 (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
INSERT INTO boards_v2 SELECT id, user_id, title, created_at, updated_at FROM boards;
DROP TABLE boards;
ALTER TABLE boards_v2 RENAME TO boards;
"""

DEMO_USERNAME = "user"
DEMO_PASSWORD = "password"


def migrate() -> None:
    """Bring an existing database up to SCHEMA_VERSION.

    Runs on its own connection with foreign keys off (the sqlite default), so
    rebuilding a table does not cascade-delete the rows that reference it."""
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH)
    try:
        version = connection.execute("PRAGMA user_version").fetchone()[0]
        has_users = connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'users'"
        ).fetchone()
        if has_users and version < 2:
            connection.executescript(f"BEGIN; {MIGRATE_V1_TO_V2} COMMIT;")
        connection.executescript(f"BEGIN; {SCHEMA} PRAGMA user_version = {SCHEMA_VERSION}; COMMIT;")
    finally:
        connection.close()


def initialize_database() -> None:
    migrate()
    with transaction() as connection:
        seed_demo_user(connection)


def seed_demo_user(connection: sqlite3.Connection) -> None:
    """Make sure the demo account exists and has a password."""
    now = utc_now()
    user = connection.execute(
        "SELECT id, password_hash FROM users WHERE username = ?", (DEMO_USERNAME,)
    ).fetchone()
    if not user:
        user_id = str(uuid.uuid4())
        connection.execute(
            "INSERT INTO users (id, username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (user_id, DEMO_USERNAME, hash_password(DEMO_PASSWORD), now, now),
        )
        create_board(connection, user_id, "Kanban Studio", demo_cards=True)
    elif not user["password_hash"]:
        # Migrated from the MVP, where the password lived in the frontend.
        connection.execute(
            "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
            (hash_password(DEMO_PASSWORD), now, user["id"]),
        )


def create_board(
    connection: sqlite3.Connection, user_id: str, title: str, demo_cards: bool = False
) -> str:
    """Create a board with the standard columns (and optionally the demo cards)."""
    now = utc_now()
    board_id = str(uuid.uuid4())
    connection.execute(
        "INSERT INTO boards (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
        (board_id, user_id, title, now, now),
    )

    column_ids = {}
    for position, (role, column_title) in enumerate(DEMO_COLUMNS):
        column_ids[role] = new_id("col")
        connection.execute(
            "INSERT INTO columns (id, board_id, role, title, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (column_ids[role], board_id, role, column_title, position, now, now),
        )

    if demo_cards:
        positions = {role: 0 for role in column_ids}
        for role, card_title, details in DEMO_CARDS:
            connection.execute(
                "INSERT INTO cards (id, board_id, column_id, title, details, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                (new_id("card"), board_id, column_ids[role], card_title, details, positions[role], now, now),
            )
            positions[role] += 1
    return board_id
