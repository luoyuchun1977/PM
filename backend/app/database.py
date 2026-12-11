import os
import sqlite3
import uuid
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DATABASE_PATH = BASE_DIR / "data" / "pm.db"
DATABASE_PATH = Path(os.getenv("PM_DATABASE_PATH", DEFAULT_DATABASE_PATH))


def get_connection() -> sqlite3.Connection:
    DATABASE_PATH.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def utc_now() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).isoformat()


def initialize_database() -> None:
    with get_connection() as connection:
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
        seed_demo_board(connection)


def seed_demo_board(connection: sqlite3.Connection) -> None:
    now = utc_now()
    user = connection.execute(
        "SELECT id FROM users WHERE username = 'user'"
    ).fetchone()
    if not user:
        user_id = str(uuid.uuid4())
        connection.execute(
            "INSERT INTO users (id, username, created_at, updated_at) VALUES (?, 'user', ?, ?)",
            (user_id, now, now),
        )
    else:
        user_id = user["id"]

    board = connection.execute(
        "SELECT id FROM boards WHERE user_id = ?", (user_id,)
    ).fetchone()
    if board:
        return

    board_id = str(uuid.uuid4())
    connection.execute(
        "INSERT INTO boards (id, user_id, title, created_at, updated_at) VALUES (?, ?, 'Kanban Studio', ?, ?)",
        (board_id, user_id, now, now),
    )

    columns = [
        ("col-backlog", "backlog", "Backlog", 0),
        ("col-discovery", "discovery", "Discovery", 1),
        ("col-progress", "progress", "In Progress", 2),
        ("col-review", "review", "Review", 3),
        ("col-done", "done", "Done", 4),
    ]
    for column_id, role, title, position in columns:
        connection.execute(
            "INSERT INTO columns (id, board_id, role, title, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (column_id, board_id, role, title, position, now, now),
        )

    cards = [
        ("card-1", "col-backlog", "Align roadmap themes", "Draft quarterly themes with impact statements and metrics."),
        ("card-2", "col-backlog", "Gather customer signals", "Review support tags, sales notes, and churn feedback."),
        ("card-3", "col-discovery", "Prototype analytics view", "Sketch initial dashboard layout and key drill-downs."),
        ("card-4", "col-progress", "Refine status language", "Standardize column labels and tone across the board."),
        ("card-5", "col-progress", "Design card layout", "Add hierarchy and spacing for scanning dense lists."),
        ("card-6", "col-review", "QA micro-interactions", "Verify hover, focus, and loading states."),
        ("card-7", "col-done", "Ship marketing page", "Final copy approved and asset pack delivered."),
        ("card-8", "col-done", "Close onboarding sprint", "Document release notes and share internally."),
    ]
    for card_id, column_id, title, details in cards:
        position = connection.execute(
            "SELECT COALESCE(MAX(position), -1) + 1 FROM cards WHERE column_id = ?",
            (column_id,),
        ).fetchone()[0]
        connection.execute(
            "INSERT INTO cards (id, board_id, column_id, title, details, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (card_id, board_id, column_id, title, details, position, now, now),
        )
