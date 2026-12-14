"""Board CRUD routes. Each returns the full updated board."""

from fastapi import APIRouter

from app.schemas import CardRequest, MoveCardRequest, RenameColumnRequest
from app.services import board

# Sync handlers: sqlite3 blocks, so FastAPI runs them in its threadpool.
router = APIRouter(prefix="/api/users/{username}")


@router.get("/board")
def read_board(username: str) -> dict:
    return board.update_board(username)


@router.patch("/columns/{column_id}")
def rename_column(username: str, column_id: str, request: RenameColumnRequest) -> dict:
    return board.update_board(
        username, lambda c, b: board.rename_column(c, b, column_id, request.title)
    )


@router.post("/columns/{column_id}/cards")
def create_card(username: str, column_id: str, request: CardRequest) -> dict:
    return board.update_board(
        username, lambda c, b: board.create_card(c, b, column_id, request.title, request.details)
    )


@router.patch("/cards/{card_id}")
def edit_card(username: str, card_id: str, request: CardRequest) -> dict:
    return board.update_board(
        username, lambda c, b: board.edit_card(c, b, card_id, request.title, request.details)
    )


@router.post("/cards/{card_id}/move")
def move_card(username: str, card_id: str, request: MoveCardRequest) -> dict:
    return board.update_board(
        username, lambda c, b: board.move_card(c, b, card_id, request.column_id, request.position)
    )


@router.delete("/cards/{card_id}")
def delete_card(username: str, card_id: str) -> dict:
    return board.update_board(username, lambda c, b: board.delete_card(c, b, card_id))
