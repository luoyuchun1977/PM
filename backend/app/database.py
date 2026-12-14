import os
import sqlite3
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path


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


def initialize_database() -> None:
    with transaction() as connection:
        connection.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                username TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS boards (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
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
            """
        )
        seed_demo_board(connection, "user")


def seed_demo_board(connection: sqlite3.Connection, username: str) -> None:
    """Create the user and their demo board if missing. IDs are unique per board."""
    now = utc_now()
    user = connection.execute(
        "SELECT id FROM users WHERE username = ?", (username,)
    ).fetchone()
    if user:
        user_id = user["id"]
    else:
        user_id = str(uuid.uuid4())
        connection.execute(
            "INSERT INTO users (id, username, created_at, updated_at) VALUES (?, ?, ?, ?)",
            (user_id, username, now, now),
        )

    if connection.execute("SELECT 1 FROM boards WHERE user_id = ?", (user_id,)).fetchone():
        return

    board_id = str(uuid.uuid4())
    connection.execute(
        "INSERT INTO boards (id, user_id, title, created_at, updated_at) VALUES (?, ?, 'Kanban Studio', ?, ?)",
        (board_id, user_id, now, now),
    )

    column_ids = {}
    for position, (role, title) in enumerate(DEMO_COLUMNS):
        column_ids[role] = new_id("col")
        connection.execute(
            "INSERT INTO columns (id, board_id, role, title, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (column_ids[role], board_id, role, title, position, now, now),
        )

    positions = {role: 0 for role in column_ids}
    for role, title, details in DEMO_CARDS:
        connection.execute(
            "INSERT INTO cards (id, board_id, column_id, title, details, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (new_id("card"), board_id, column_ids[role], title, details, positions[role], now, now),
        )
        positions[role] += 1
