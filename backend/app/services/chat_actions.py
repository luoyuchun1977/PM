"""Apply validated AI board actions through the board service."""

import sqlite3

from fastapi import HTTPException

from app.schemas import ChatAction
from app.services import board


def require(action: ChatAction, *fields: str) -> None:
    missing = [field for field in fields if getattr(action, field) is None]
    if missing:
        raise HTTPException(status_code=422, detail=f"{action.type} requires {', '.join(missing)}")


def apply_action(connection: sqlite3.Connection, board_id: str, action: ChatAction) -> None:
    if action.type == "create_card":
        require(action, "column_id", "title")
        board.create_card(connection, board_id, action.column_id, action.title, action.details or "")
    elif action.type == "edit_card":
        require(action, "card_id")
        if action.title is None and action.details is None:
            raise HTTPException(status_code=422, detail="edit_card requires title or details")
        current = board.require_card(connection, board_id, action.card_id)
        board.edit_card(
            connection,
            board_id,
            action.card_id,
            action.title if action.title is not None else current["title"],
            action.details if action.details is not None else current["details"],
        )
    elif action.type == "move_card":
        require(action, "card_id", "column_id", "position")
        board.move_card(connection, board_id, action.card_id, action.column_id, action.position)
    elif action.type == "delete_card":
        require(action, "card_id")
        board.delete_card(connection, board_id, action.card_id)
    elif action.type == "rename_column":
        require(action, "column_id", "title")
        board.rename_column(connection, board_id, action.column_id, action.title)


def apply_actions(user_id: str, board_id: str, actions: list[ChatAction]) -> dict:
    """Apply all actions in one transaction; any failure rolls back the batch."""

    def apply_all(connection: sqlite3.Connection, board_id: str) -> None:
        for action in actions:
            apply_action(connection, board_id, action)

    return board.update_board(user_id, board_id, apply_all)
