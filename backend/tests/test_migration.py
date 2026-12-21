"""An MVP (schema v1) database must upgrade in place without losing data."""

import sqlite3

from fastapi.testclient import TestClient

import app.database as database
from app.main import app

V1_SCHEMA = """
CREATE TABLE users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE boards (id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE columns (id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    role TEXT NOT NULL, title TEXT NOT NULL, position INTEGER NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    UNIQUE(board_id, role), UNIQUE(board_id, position));
CREATE TABLE cards (id TEXT PRIMARY KEY,
    board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
    column_id TEXT NOT NULL REFERENCES columns(id) ON DELETE CASCADE,
    title TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', position INTEGER NOT NULL,
    created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(column_id, position));
INSERT INTO users VALUES ('u1', 'user', 't', 't');
INSERT INTO boards VALUES ('b1', 'u1', 'Old board', 't', 't');
INSERT INTO columns VALUES ('c1', 'b1', 'backlog', 'My ideas', 0, 't', 't');
INSERT INTO cards VALUES ('k1', 'b1', 'c1', 'Kept card', 'Still here', 0, 't', 't');
"""


def test_v1_database_is_migrated_and_keeps_data(tmp_path, monkeypatch) -> None:
    path = tmp_path / "v1.db"
    connection = sqlite3.connect(path)
    connection.executescript(V1_SCHEMA)
    connection.close()
    monkeypatch.setattr(database, "DATABASE_PATH", path)

    with TestClient(app) as client:
        token = client.post("/api/auth/login", json={"username": "user", "password": "password"}).json()["token"]
        headers = {"Authorization": f"Bearer {token}"}
        boards = client.get("/api/boards", headers=headers).json()
        old = client.get("/api/boards/b1", headers=headers).json()
        created = client.post("/api/boards", json={"title": "Now allowed"}, headers=headers)

    assert [board["title"] for board in boards] == ["Old board"]
    assert old["columns"] == [{"id": "c1", "title": "My ideas", "cardIds": ["k1"]}]
    assert old["cards"]["k1"]["details"] == "Still here"
    # The one-board-per-user constraint is gone.
    assert created.status_code == 201

    connection = sqlite3.connect(path)
    assert connection.execute("PRAGMA user_version").fetchone()[0] == database.SCHEMA_VERSION
    assert connection.execute("PRAGMA foreign_key_check").fetchall() == []
    connection.close()


def test_initialize_is_idempotent(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path / "fresh.db")
    database.initialize_database()
    database.initialize_database()

    with database.transaction() as connection:
        assert connection.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 1
        assert connection.execute("SELECT COUNT(*) FROM boards").fetchone()[0] == 1
        assert connection.execute("SELECT COUNT(*) FROM cards").fetchone()[0] == 8
