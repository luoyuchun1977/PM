from fastapi.testclient import TestClient
import pytest

import app.database as database
from app.main import app


def test_health() -> None:
    with TestClient(app) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_root_serves_static_html() -> None:
    with TestClient(app) as client:
        response = client.get("/")

    assert response.status_code == 200
    assert "Hello world" in response.text


@pytest.fixture
def client(tmp_path, monkeypatch):
    database_path = tmp_path / "test.db"
    monkeypatch.setattr(database, "DATABASE_PATH", database_path)
    with TestClient(app) as test_client:
        yield test_client


def test_database_initializes_and_seeds_board(client) -> None:
    response = client.get("/api/users/user/board")

    assert response.status_code == 200
    board = response.json()
    assert len(board["columns"]) == 5
    assert len(board["cards"]) == 8
    assert board["columns"][0]["cardIds"] == ["card-1", "card-2"]


def test_rename_column(client) -> None:
    response = client.patch(
        "/api/users/user/columns/col-backlog",
        json={"title": "Ideas"},
    )

    assert response.status_code == 200
    assert response.json()["columns"][0]["title"] == "Ideas"


def test_create_edit_delete_card(client) -> None:
    created = client.post(
        "/api/users/user/columns/col-review/cards",
        json={"title": "New task", "details": "Testing"},
    )
    assert created.status_code == 200
    card_id = created.json()["columns"][3]["cardIds"][-1]

    edited = client.patch(
        f"/api/users/user/cards/{card_id}",
        json={"title": "Updated task", "details": "Updated"},
    )
    assert edited.status_code == 200
    assert edited.json()["cards"][card_id]["title"] == "Updated task"

    deleted = client.delete(f"/api/users/user/cards/{card_id}")
    assert deleted.status_code == 200
    assert card_id not in deleted.json()["cards"]


def test_move_card_between_columns(client) -> None:
    response = client.post(
        "/api/users/user/cards/card-1/move",
        json={"column_id": "col-review", "position": 1},
    )

    assert response.status_code == 200
    board = response.json()
    assert "card-1" not in board["columns"][0]["cardIds"]
    assert board["columns"][3]["cardIds"] == ["card-6", "card-1"]


def test_reorder_card_in_same_column(client) -> None:
    response = client.post(
        "/api/users/user/cards/card-2/move",
        json={"column_id": "col-backlog", "position": 0},
    )

    assert response.status_code == 200
    assert response.json()["columns"][0]["cardIds"] == ["card-2", "card-1"]
