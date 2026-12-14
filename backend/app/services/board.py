"""Board reads and mutations. Mutations run on the caller's connection, so
update_board can wrap one change (or a whole batch of AI actions) in a single
transaction."""

import sqlite3
from collections.abc import Callable

from fastapi import HTTPException

from app.database import new_id, transaction, utc_now

Change = Callable[[sqlite3.Connection, str], None]


def update_board(username: str, change: Change | None = None) -> dict:
    """Apply an optional change to the user's board in one transaction and return the board."""
    with transaction() as connection:
        board_id = get_board_id(connection, username)
        if change:
            change(connection, board_id)
        return read_board(connection, board_id)


def get_board_id(connection: sqlite3.Connection, username: str) -> str:
    row = connection.execute(
        "SELECT boards.id FROM boards JOIN users ON users.id = boards.user_id WHERE users.username = ?",
        (username,),
    ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Board not found")
    return row["id"]


def read_board(connection: sqlite3.Connection, board_id: str) -> dict:
    columns = connection.execute(
        "SELECT id, title FROM columns WHERE board_id = ? ORDER BY position", (board_id,)
    ).fetchall()
    cards = connection.execute(
        "SELECT id, column_id, title, details FROM cards WHERE board_id = ? ORDER BY position",
        (board_id,),
    ).fetchall()
    card_ids = {column["id"]: [] for column in columns}
    for card in cards:
        card_ids[card["column_id"]].append(card["id"])
    return {
        "columns": [
            {"id": column["id"], "title": column["title"], "cardIds": card_ids[column["id"]]}
            for column in columns
        ],
        "cards": {
            card["id"]: {"id": card["id"], "title": card["title"], "details": card["details"]}
            for card in cards
        },
    }


def require_column(connection: sqlite3.Connection, board_id: str, column_id: str) -> None:
    if not connection.execute(
        "SELECT 1 FROM columns WHERE id = ? AND board_id = ?", (column_id, board_id)
    ).fetchone():
        raise HTTPException(status_code=404, detail=f"Column not found: {column_id}")


def require_card(connection: sqlite3.Connection, board_id: str, card_id: str) -> sqlite3.Row:
    card = connection.execute(
        "SELECT column_id, title, details FROM cards WHERE id = ? AND board_id = ?",
        (card_id, board_id),
    ).fetchone()
    if not card:
        raise HTTPException(status_code=404, detail=f"Card not found: {card_id}")
    return card


def column_card_ids(connection: sqlite3.Connection, column_id: str) -> list[str]:
    rows = connection.execute(
        "SELECT id FROM cards WHERE column_id = ? ORDER BY position", (column_id,)
    ).fetchall()
    return [row["id"] for row in rows]


def place_cards(connection: sqlite3.Connection, column_id: str, card_ids: list[str]) -> None:
    """Put card_ids into column_id at positions 0..n-1.

    Cards first go to unique negative positions so that no intermediate row
    breaks UNIQUE(column_id, position)."""
    for index, card_id in enumerate(card_ids):
        connection.execute(
            "UPDATE cards SET column_id = ?, position = ? WHERE id = ?",
            (column_id, -index - 1, card_id),
        )
    now = utc_now()
    for index, card_id in enumerate(card_ids):
        connection.execute(
            "UPDATE cards SET position = ?, updated_at = ? WHERE id = ?", (index, now, card_id)
        )


def rename_column(connection: sqlite3.Connection, board_id: str, column_id: str, title: str) -> None:
    require_column(connection, board_id, column_id)
    connection.execute(
        "UPDATE columns SET title = ?, updated_at = ? WHERE id = ?", (title, utc_now(), column_id)
    )


def create_card(
    connection: sqlite3.Connection, board_id: str, column_id: str, title: str, details: str
) -> None:
    require_column(connection, board_id, column_id)
    now = utc_now()
    connection.execute(
        "INSERT INTO cards (id, board_id, column_id, title, details, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (new_id("card"), board_id, column_id, title, details,
         len(column_card_ids(connection, column_id)), now, now),
    )


def edit_card(
    connection: sqlite3.Connection, board_id: str, card_id: str, title: str, details: str
) -> None:
    require_card(connection, board_id, card_id)
    connection.execute(
        "UPDATE cards SET title = ?, details = ?, updated_at = ? WHERE id = ?",
        (title, details, utc_now(), card_id),
    )


def move_card(
    connection: sqlite3.Connection, board_id: str, card_id: str, column_id: str, position: int
) -> None:
    source_column_id = require_card(connection, board_id, card_id)["column_id"]
    require_column(connection, board_id, column_id)

    target_ids = [id_ for id_ in column_card_ids(connection, column_id) if id_ != card_id]
    target_ids.insert(min(position, len(target_ids)), card_id)
    place_cards(connection, column_id, target_ids)
    if source_column_id != column_id:
        place_cards(connection, source_column_id, column_card_ids(connection, source_column_id))


def delete_card(connection: sqlite3.Connection, board_id: str, card_id: str) -> None:
    column_id = require_card(connection, board_id, card_id)["column_id"]
    connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    place_cards(connection, column_id, column_card_ids(connection, column_id))
