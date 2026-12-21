import app.routers.ai as ai_router
import app.services.openrouter as openrouter
from tests.helpers import card_id, column_id, register, titles


def mock_ai(monkeypatch, actions: list[dict], reply: str = "Done.") -> None:
    async def mocked_chat(question, history, board):
        return {"reply": reply, "actions": actions}

    monkeypatch.setattr(ai_router, "chat_completion", mocked_chat)


def action(type_: str, **fields) -> dict:
    return {"type": type_, "card_id": None, "column_id": None, "title": None,
            "details": None, "position": None, **fields}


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
            return {"choices": [{"message": {"content": "4"}}]}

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


def test_ai_chat_message_only(client, base, monkeypatch) -> None:
    async def mocked_chat(question, history, board):
        assert len(board["columns"]) == 5
        assert history == [{"role": "user", "content": "Hello"}]
        return {"reply": "I can help.", "actions": []}

    monkeypatch.setattr(ai_router, "chat_completion", mocked_chat)

    response = client.post(
        f"{base}/chat",
        json={"question": "What is on the board?", "history": [{"role": "user", "content": "Hello"}]},
    )

    assert response.status_code == 200
    assert response.json()["reply"] == "I can help."
    assert response.json()["actions"] == []


def test_ai_chat_creates_and_moves_cards(client, base, monkeypatch) -> None:
    board = client.get(base).json()
    discovery = column_id(board, "Discovery")
    mock_ai(monkeypatch, [
        action("create_card", column_id=discovery, title="AI task", details="Created by AI"),
        action("move_card", card_id=card_id(board, "Align roadmap themes"), column_id=discovery, position=0),
    ])

    response = client.post(f"{base}/chat", json={"question": "Add AI task and move card 1"})

    assert response.status_code == 200
    assert titles(response.json()["board"], "Discovery") == [
        "Align roadmap themes", "Prototype analytics view", "AI task"
    ]


def test_ai_chat_rejects_unknown_action(client, base, monkeypatch) -> None:
    mock_ai(monkeypatch, [action("unknown_action")])

    response = client.post(f"{base}/chat", json={"question": "Do something unsupported"})

    assert response.status_code == 502


def test_ai_chat_applies_edit_move_rename_and_delete(client, base, monkeypatch) -> None:
    board = client.get(base).json()
    roadmap = card_id(board, "Align roadmap themes")
    mock_ai(monkeypatch, [
        action("rename_column", column_id=column_id(board, "Backlog"), title="Ideas"),
        action("edit_card", card_id=roadmap, title="Updated roadmap", details="Edited by AI"),
        action("move_card", card_id=roadmap, column_id=column_id(board, "Review"), position=0),
        action("delete_card", card_id=card_id(board, "Gather customer signals")),
    ])

    response = client.post(f"{base}/chat", json={"question": "Rename, edit, move, and delete cards"})

    assert response.status_code == 200
    board = response.json()["board"]
    assert board["columns"][0]["title"] == "Ideas"
    assert titles(board, "Ideas") == []
    assert titles(board, "Review") == ["Updated roadmap", "QA micro-interactions"]
    assert board["cards"][roadmap]["details"] == "Edited by AI"


def test_ai_edit_keeps_fields_not_supplied(client, base, monkeypatch) -> None:
    board = client.get(base).json()
    roadmap = card_id(board, "Align roadmap themes")
    mock_ai(monkeypatch, [action("edit_card", card_id=roadmap, title="Renamed")])

    card = client.post(f"{base}/chat", json={"question": "Rename it"}).json()["board"]["cards"][roadmap]

    assert card["title"] == "Renamed"
    assert card["details"] == "Draft quarterly themes with impact statements and metrics."


def test_ai_batch_is_all_or_nothing(client, base, monkeypatch) -> None:
    board = client.get(base).json()
    mock_ai(monkeypatch, [
        action("create_card", column_id=column_id(board, "Review"), title="Partial"),
        action("delete_card", card_id="card-missing"),
    ])

    response = client.post(f"{base}/chat", json={"question": "x"})

    assert response.status_code == 502
    assert "card-missing" in response.json()["detail"]
    assert client.get(base).json() == board


def test_ai_action_missing_fields_is_rejected(client, base, monkeypatch) -> None:
    board = client.get(base).json()
    mock_ai(monkeypatch, [action("create_card", column_id=column_id(board, "Review"))])

    response = client.post(f"{base}/chat", json={"question": "x"})

    assert response.status_code == 502
    assert "title" in response.json()["detail"]


def test_ai_routes_require_sign_in(anon) -> None:
    assert anon.post("/api/ai/test").status_code == 401
    assert anon.post("/api/boards/any/chat", json={"question": "Hi"}).status_code == 401


def test_ai_chat_on_another_users_board_is_404(client, base, monkeypatch) -> None:
    mock_ai(monkeypatch, [])
    other = register(client, "mallory")

    response = client.post(f"{base}/chat", json={"question": "Hi"}, headers=other)

    assert response.status_code == 404


def test_ai_chat_works_on_the_selected_board(client, monkeypatch) -> None:
    second = client.post("/api/boards", json={"title": "Second"}).json()
    mock_ai(monkeypatch, [
        action("create_card", column_id=column_id(second, "Backlog"), title="Only here"),
    ])

    response = client.post(f"/api/boards/{second['id']}/chat", json={"question": "Add"})

    assert response.status_code == 200
    assert titles(response.json()["board"], "Backlog") == ["Only here"]
    first = client.get("/api/boards").json()[0]["id"]
    assert "Only here" not in [c["title"] for c in client.get(f"/api/boards/{first}").json()["cards"].values()]
