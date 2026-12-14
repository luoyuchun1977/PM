import pytest

import app.database as database
from tests.helpers import BOARD, card_id, column_id, titles


def test_database_initializes_and_seeds_board(client) -> None:
    board = client.get(BOARD).json()

    assert [column["title"] for column in board["columns"]] == [
        "Backlog", "Discovery", "In Progress", "Review", "Done"
    ]
    assert len(board["cards"]) == 8
    assert titles(board, "Backlog") == ["Align roadmap themes", "Gather customer signals"]


def test_second_user_gets_own_board_with_unique_ids(client) -> None:
    with database.transaction() as connection:
        database.seed_demo_board(connection, "alice")

    user_board = client.get(BOARD).json()
    alice_board = client.get("/api/users/alice/board").json()

    assert len(alice_board["cards"]) == 8
    assert not set(user_board["cards"]) & set(alice_board["cards"])
    alice_backlog = column_id(alice_board, "Backlog")
    # A user cannot touch another user's column.
    response = client.patch(f"/api/users/user/columns/{alice_backlog}", json={"title": "Nope"})
    assert response.status_code == 404


def test_unknown_user_returns_404(client) -> None:
    assert client.get("/api/users/nobody/board").status_code == 404


def test_rename_column(client) -> None:
    board = client.get(BOARD).json()
    response = client.patch(
        f"/api/users/user/columns/{column_id(board, 'Backlog')}", json={"title": "  Ideas "}
    )

    assert response.status_code == 200
    assert response.json()["columns"][0]["title"] == "Ideas"


@pytest.mark.parametrize("title", ["", "   "])
def test_blank_titles_are_rejected(client, title) -> None:
    board = client.get(BOARD).json()
    backlog = column_id(board, "Backlog")

    assert client.patch(f"/api/users/user/columns/{backlog}", json={"title": title}).status_code == 422
    assert client.post(f"/api/users/user/columns/{backlog}/cards", json={"title": title}).status_code == 422
    assert client.get(BOARD).json() == board


def test_create_edit_delete_card(client) -> None:
    board = client.get(BOARD).json()
    review = column_id(board, "Review")

    created = client.post(
        f"/api/users/user/columns/{review}/cards", json={"title": "New task", "details": "Testing"}
    )
    assert created.status_code == 200
    new_id = created.json()["columns"][3]["cardIds"][-1]

    edited = client.patch(
        f"/api/users/user/cards/{new_id}", json={"title": "Updated task", "details": "Updated"}
    )
    assert edited.status_code == 200
    assert edited.json()["cards"][new_id] == {"id": new_id, "title": "Updated task", "details": "Updated"}

    deleted = client.delete(f"/api/users/user/cards/{new_id}")
    assert deleted.status_code == 200
    assert new_id not in deleted.json()["cards"]


def test_move_card_between_columns(client) -> None:
    board = client.get(BOARD).json()
    response = client.post(
        f"/api/users/user/cards/{card_id(board, 'Align roadmap themes')}/move",
        json={"column_id": column_id(board, "Review"), "position": 1},
    )

    assert response.status_code == 200
    board = response.json()
    assert titles(board, "Backlog") == ["Gather customer signals"]
    assert titles(board, "Review") == ["QA micro-interactions", "Align roadmap themes"]


def test_reorder_card_in_same_column(client) -> None:
    board = client.get(BOARD).json()
    response = client.post(
        f"/api/users/user/cards/{card_id(board, 'Gather customer signals')}/move",
        json={"column_id": column_id(board, "Backlog"), "position": 0},
    )

    assert response.status_code == 200
    assert titles(response.json(), "Backlog") == ["Gather customer signals", "Align roadmap themes"]


def test_move_position_past_end_appends(client) -> None:
    board = client.get(BOARD).json()
    response = client.post(
        f"/api/users/user/cards/{card_id(board, 'Align roadmap themes')}/move",
        json={"column_id": column_id(board, "Done"), "position": 99},
    )

    assert titles(response.json(), "Done")[-1] == "Align roadmap themes"


def test_delete_after_reorder(client) -> None:
    # Regression: positions no longer follow rowid order after a reorder.
    board = client.get(BOARD).json()
    review = column_id(board, "Review")
    client.post(f"/api/users/user/columns/{review}/cards", json={"title": "a"})
    board = client.post(f"/api/users/user/columns/{review}/cards", json={"title": "b"}).json()
    board = client.post(
        f"/api/users/user/cards/{card_id(board, 'b')}/move", json={"column_id": review, "position": 1}
    ).json()
    assert titles(board, "Review") == ["QA micro-interactions", "b", "a"]

    for expected in (["b", "a"], ["a"], []):
        first = next(column for column in board["columns"] if column["id"] == review)["cardIds"][0]
        response = client.delete(f"/api/users/user/cards/{first}")
        assert response.status_code == 200
        board = response.json()
        assert titles(board, "Review") == expected
