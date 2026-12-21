def bearer(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def register(client, username: str, password: str = "secret-pass") -> dict:
    """Register a user and return auth headers for them."""
    response = client.post("/api/auth/register", json={"username": username, "password": password})
    assert response.status_code == 201, response.text
    return bearer(response.json()["token"])


def column_id(board: dict, title: str) -> str:
    return next(column["id"] for column in board["columns"] if column["title"] == title)


def card_id(board: dict, title: str) -> str:
    return next(card["id"] for card in board["cards"].values() if card["title"] == title)


def titles(board: dict, column_title: str) -> list[str]:
    column = next(column for column in board["columns"] if column["title"] == column_title)
    return [board["cards"][id_]["title"] for id_ in column["cardIds"]]
