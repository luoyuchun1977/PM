from fastapi.testclient import TestClient
import pytest

import app.database as database
import app.main as main_module
import app.openrouter as openrouter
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


def test_ai_test_requires_api_key(client, monkeypatch) -> None:
    monkeypatch.delenv("OPENROUTER_API_KEY", raising=False)
    monkeypatch.setenv("OPENROUTER_MODEL", "test/model")

    response = client.post("/api/ai/test")

    assert response.status_code == 503
    assert "OPENROUTER_API_KEY" in response.json()["detail"]


def test_ai_test_mocked_success(client, monkeypatch) -> None:
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-key")
    monkeypatch.setenv("OPENROUTER_MODEL", "test/model")

    class MockResponse:
        status_code = 200

        def json(self):
            return {
                "choices": [
                    {"message": {"content": "4"}}
                ]
            }

    class MockAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, traceback):
            return False

        async def post(self, *args, **kwargs):
            return MockResponse()

    monkeypatch.setattr(openrouter.httpx, "AsyncClient", MockAsyncClient)

    response = client.post("/api/ai/test")

    assert response.status_code == 200
    assert response.json() == {"model": "test/model", "answer": "4"}


def test_ai_chat_message_only(client, monkeypatch) -> None:
    async def mocked_chat(question, history, board):
        assert len(board["columns"]) == 5
        assert history == [{"role": "user", "content": "Hello"}]
        return {"reply": "I can help.", "actions": []}

    monkeypatch.setattr(main_module, "chat_completion", mocked_chat)

    response = client.post(
        "/api/ai/chat",
        json={
            "question": "What is on the board?",
            "history": [{"role": "user", "content": "Hello"}],
        },
    )

    assert response.status_code == 200
    assert response.json()["reply"] == "I can help."
    assert response.json()["actions"] == []


def test_ai_chat_creates_and_moves_cards(client, monkeypatch) -> None:
    async def mocked_chat(question, history, board):
        return {
            "reply": "I added and moved the card.",
            "actions": [
                {
                    "type": "create_card",
                    "card_id": None,
                    "column_id": "col-discovery",
                    "title": "AI task",
                    "details": "Created by AI",
                    "position": None,
                },
                {
                    "type": "move_card",
                    "card_id": "card-1",
                    "column_id": "col-discovery",
                    "title": None,
                    "details": None,
                    "position": 0,
                },
            ],
        }

    monkeypatch.setattr(main_module, "chat_completion", mocked_chat)

    response = client.post(
        "/api/ai/chat",
        json={"question": "Add AI task and move card 1"},
    )

    assert response.status_code == 200
    board = response.json()["board"]
    assert "AI task" in [card["title"] for card in board["cards"].values()]
    discovery = next(column for column in board["columns"] if column["id"] == "col-discovery")
    assert "card-1" in discovery["cardIds"]


def test_ai_chat_rejects_unknown_action(client, monkeypatch) -> None:
    async def mocked_chat(question, history, board):
        return {
            "reply": "Done.",
            "actions": [
                {
                    "type": "unknown_action",
                    "card_id": None,
                    "column_id": None,
                    "title": None,
                    "details": None,
                    "position": None,
                }
            ],
        }

    monkeypatch.setattr(main_module, "chat_completion", mocked_chat)

    response = client.post(
        "/api/ai/chat",
        json={"question": "Do something unsupported"},
    )

    assert response.status_code == 502


def test_ai_chat_applies_edit_move_rename_and_delete(client, monkeypatch) -> None:
    async def mocked_chat(question, history, board):
        return {
            "reply": "Updated the board.",
            "actions": [
                {
                    "type": "rename_column",
                    "card_id": None,
                    "column_id": "col-backlog",
                    "title": "Ideas",
                    "details": None,
                    "position": None,
                },
                {
                    "type": "edit_card",
                    "card_id": "card-1",
                    "column_id": None,
                    "title": "Updated roadmap",
                    "details": "Edited by AI",
                    "position": None,
                },
                {
                    "type": "move_card",
                    "card_id": "card-1",
                    "column_id": "col-review",
                    "title": None,
                    "details": None,
                    "position": 0,
                },
                {
                    "type": "delete_card",
                    "card_id": "card-2",
                    "column_id": None,
                    "title": None,
                    "details": None,
                    "position": None,
                },
            ],
        }

    monkeypatch.setattr(main_module, "chat_completion", mocked_chat)

    response = client.post(
        "/api/ai/chat",
        json={"question": "Rename, edit, move, and delete cards"},
    )

    assert response.status_code == 200
    board = response.json()["board"]
    assert board["columns"][0]["title"] == "Ideas"
    assert board["cards"]["card-1"]["title"] == "Updated roadmap"
    assert "card-2" not in board["cards"]
    review = next(column for column in board["columns"] if column["id"] == "col-review")
    assert review["cardIds"][0] == "card-1"
