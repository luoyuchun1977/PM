"""Board routes. Every board route checks that the board belongs to the signed-in
user, and each change returns the full updated board."""

from fastapi import APIRouter, Response

from app.auth import CurrentUser
from app.database import create_board as insert_board
from app.database import transaction
from app.schemas import BoardRequest, CardRequest, MoveCardRequest, RenameColumnRequest
from app.services import board

# Sync handlers: sqlite3 blocks, so FastAPI runs them in its threadpool.
router = APIRouter(prefix="/api/boards")


@router.get("")
def list_boards(user: CurrentUser) -> list[dict]:
    with transaction() as connection:
        return board.list_boards(connection, user["id"])


@router.post("", status_code=201)
def create_board(user: CurrentUser, request: BoardRequest) -> dict:
    with transaction() as connection:
        board_id = insert_board(connection, user["id"], request.title)
        return board.read_board(connection, board_id)


@router.get("/{board_id}")
def read_board(user: CurrentUser, board_id: str) -> dict:
    return board.update_board(user["id"], board_id)


@router.patch("/{board_id}")
def rename_board(user: CurrentUser, board_id: str, request: BoardRequest) -> dict:
    return board.update_board(
        user["id"], board_id, lambda c, b: board.rename_board(c, b, request.title)
    )


@router.delete("/{board_id}", status_code=204)
def delete_board(user: CurrentUser, board_id: str) -> Response:
    with transaction() as connection:
        board.delete_board(connection, user["id"], board_id)
    return Response(status_code=204)


@router.patch("/{board_id}/columns/{column_id}")
def rename_column(user: CurrentUser, board_id: str, column_id: str, request: RenameColumnRequest) -> dict:
    return board.update_board(
        user["id"], board_id, lambda c, b: board.rename_column(c, b, column_id, request.title)
    )


@router.post("/{board_id}/columns/{column_id}/cards")
def create_card(user: CurrentUser, board_id: str, column_id: str, request: CardRequest) -> dict:
    return board.update_board(
        user["id"], board_id,
        lambda c, b: board.create_card(c, b, column_id, request.title, request.details),
    )


@router.patch("/{board_id}/cards/{card_id}")
def edit_card(user: CurrentUser, board_id: str, card_id: str, request: CardRequest) -> dict:
    return board.update_board(
        user["id"], board_id,
        lambda c, b: board.edit_card(c, b, card_id, request.title, request.details),
    )


@router.post("/{board_id}/cards/{card_id}/move")
def move_card(user: CurrentUser, board_id: str, card_id: str, request: MoveCardRequest) -> dict:
    return board.update_board(
        user["id"], board_id,
        lambda c, b: board.move_card(c, b, card_id, request.column_id, request.position),
    )


@router.delete("/{board_id}/cards/{card_id}")
def delete_card(user: CurrentUser, board_id: str, card_id: str) -> dict:
    return board.update_board(user["id"], board_id, lambda c, b: board.delete_card(c, b, card_id))
