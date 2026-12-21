from tests.helpers import column_id, register, titles


def test_lists_boards_with_card_counts(client) -> None:
    boards = client.get("/api/boards").json()

    assert len(boards) == 1
    assert boards[0]["title"] == "Kanban Studio"
    assert boards[0]["cardCount"] == 8


def test_create_board_has_standard_empty_columns(client) -> None:
    response = client.post("/api/boards", json={"title": "  Launch plan "})

    assert response.status_code == 201
    board = response.json()
    assert board["title"] == "Launch plan"
    assert [column["title"] for column in board["columns"]] == [
        "Backlog", "Discovery", "In Progress", "Review", "Done"
    ]
    assert board["cards"] == {}
    assert [b["title"] for b in client.get("/api/boards").json()] == ["Kanban Studio", "Launch plan"]


def test_blank_board_title_is_rejected(client, base) -> None:
    assert client.post("/api/boards", json={"title": "  "}).status_code == 422
    assert client.patch(base, json={"title": ""}).status_code == 422


def test_rename_board(client, base) -> None:
    response = client.patch(base, json={"title": "Roadmap"})

    assert response.status_code == 200
    assert response.json()["title"] == "Roadmap"
    assert client.get("/api/boards").json()[0]["title"] == "Roadmap"


def test_delete_board_removes_its_cards(client, base) -> None:
    import app.database as database

    keep = client.post("/api/boards", json={"title": "Keep"}).json()

    assert client.delete(base).status_code == 204

    assert client.get(base).status_code == 404
    assert [b["id"] for b in client.get("/api/boards").json()] == [keep["id"]]
    with database.transaction() as connection:
        assert connection.execute("SELECT COUNT(*) FROM cards").fetchone()[0] == 0
        assert connection.execute("SELECT COUNT(*) FROM columns").fetchone()[0] == 5


def test_boards_have_independent_ids_and_cards(client, base) -> None:
    second = client.post("/api/boards", json={"title": "Second"}).json()
    first = client.get(base).json()

    assert not set(c["id"] for c in first["columns"]) & set(c["id"] for c in second["columns"])
    # A column from one board cannot be used through another board's URL.
    response = client.post(
        f"/api/boards/{second['id']}/columns/{column_id(first, 'Backlog')}/cards", json={"title": "x"}
    )
    assert response.status_code == 404


def test_users_cannot_see_or_change_each_others_boards(client, base) -> None:
    other = register(client, "mallory")
    board = client.get(base).json()
    backlog = column_id(board, "Backlog")
    card = board["columns"][0]["cardIds"][0]

    assert [b["title"] for b in client.get("/api/boards", headers=other).json()] == ["My first board"]
    for method, url, body in [
        ("GET", base, None),
        ("PATCH", base, {"title": "Mine"}),
        ("DELETE", base, None),
        ("PATCH", f"{base}/columns/{backlog}", {"title": "Mine"}),
        ("POST", f"{base}/columns/{backlog}/cards", {"title": "Mine"}),
        ("PATCH", f"{base}/cards/{card}", {"title": "Mine"}),
        ("POST", f"{base}/cards/{card}/move", {"column_id": backlog, "position": 0}),
        ("DELETE", f"{base}/cards/{card}", None),
    ]:
        response = client.request(method, url, json=body, headers=other)
        assert response.status_code == 404, (method, url)

    assert client.get(base).json() == board


def test_new_board_supports_card_workflow(client) -> None:
    board = client.post("/api/boards", json={"title": "Flow"}).json()
    url = f"/api/boards/{board['id']}"
    board = client.post(f"{url}/columns/{column_id(board, 'Backlog')}/cards", json={"title": "Task"}).json()
    card = board["columns"][0]["cardIds"][0]

    board = client.post(f"{url}/cards/{card}/move", json={"column_id": column_id(board, "Done"), "position": 0}).json()

    assert titles(board, "Backlog") == []
    assert titles(board, "Done") == ["Task"]
    assert next(b for b in client.get("/api/boards").json() if b["id"] == board["id"])["cardCount"] == 1
