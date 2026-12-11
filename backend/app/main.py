from pathlib import Path
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from pydantic import ValidationError

from app.database import get_connection, initialize_database, utc_now
from app.openrouter import chat_completion, test_connection

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


class RenameColumnRequest(BaseModel):
    title: str = Field(min_length=1)


class CardRequest(BaseModel):
    title: str = Field(min_length=1)
    details: str = ""


class MoveCardRequest(BaseModel):
    column_id: str
    position: int = Field(ge=0)


class ChatMessage(BaseModel):
    role: str = Field(pattern="^(user|assistant)$")
    content: str


class ChatRequest(BaseModel):
    question: str = Field(min_length=1)
    history: list[ChatMessage] = Field(default_factory=list)


class ChatAction(BaseModel):
    type: str
    card_id: str | None = None
    column_id: str | None = None
    title: str | None = None
    details: str | None = None
    position: int | None = Field(default=None, ge=0)


@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_database()
    yield


app = FastAPI(title="Project Management MVP", lifespan=lifespan)

@app.get("/api/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/ai/test")
async def ai_test() -> dict:
    return await test_connection()


@app.post("/api/ai/chat")
async def ai_chat(request: ChatRequest) -> dict:
    board = get_board("user")
    history = [message.model_dump() for message in request.history]
    response = await chat_completion(request.question, history, board)

    try:
        actions = [ChatAction.model_validate(action) for action in response["actions"]]
    except ValidationError as error:
        raise HTTPException(status_code=502, detail="OpenRouter returned invalid board actions.") from error

    supported_types = {
        "create_card",
        "edit_card",
        "move_card",
        "delete_card",
        "rename_column",
    }
    for action in actions:
        if action.type not in supported_types:
            raise HTTPException(status_code=502, detail=f"Unsupported AI action: {action.type}")

        try:
            if action.type == "create_card":
                if not action.column_id or not action.title:
                    raise HTTPException(status_code=502, detail="create_card requires column_id and title.")
                await create_card(
                    "user",
                    action.column_id,
                    CardRequest(title=action.title, details=action.details or ""),
                )
            elif action.type == "edit_card":
                if not action.card_id or not action.title:
                    raise HTTPException(status_code=502, detail="edit_card requires card_id and title.")
                await edit_card(
                    "user",
                    action.card_id,
                    CardRequest(title=action.title, details=action.details or ""),
                )
            elif action.type == "move_card":
                if not action.card_id or not action.column_id or action.position is None:
                    raise HTTPException(
                        status_code=502,
                        detail="move_card requires card_id, column_id, and position.",
                    )
                await move_card(
                    "user",
                    action.card_id,
                    MoveCardRequest(column_id=action.column_id, position=action.position),
                )
            elif action.type == "delete_card":
                if not action.card_id:
                    raise HTTPException(status_code=502, detail="delete_card requires card_id.")
                await delete_card("user", action.card_id)
            elif action.type == "rename_column":
                if not action.column_id or not action.title:
                    raise HTTPException(status_code=502, detail="rename_column requires column_id and title.")
                await rename_column(
                    "user",
                    action.column_id,
                    RenameColumnRequest(title=action.title),
                )
        except HTTPException as error:
            if error.status_code == 404:
                raise HTTPException(status_code=502, detail=f"AI action referenced an unknown board item: {action.type}") from error
            raise

    return {
        "reply": response["reply"],
        "actions": [action.model_dump() for action in actions],
        "board": get_board("user"),
    }


def get_board(username: str) -> dict:
    with get_connection() as connection:
        user = connection.execute(
            "SELECT id FROM users WHERE username = ?", (username,)
        ).fetchone()
        if not user:
            raise HTTPException(status_code=404, detail="User not found")

        board = connection.execute(
            "SELECT id, title FROM boards WHERE user_id = ?", (user["id"],)
        ).fetchone()
        if not board:
            raise HTTPException(status_code=404, detail="Board not found")

        column_rows = connection.execute(
            "SELECT id, title FROM columns WHERE board_id = ? ORDER BY position",
            (board["id"],),
        ).fetchall()
        card_rows = connection.execute(
            "SELECT id, title, details FROM cards WHERE board_id = ?",
            (board["id"],),
        ).fetchall()
        position_rows = connection.execute(
            "SELECT id, column_id, position FROM cards WHERE board_id = ?",
            (board["id"],),
        ).fetchall()

        cards = {
            card["id"]: {
                "id": card["id"],
                "title": card["title"],
                "details": card["details"],
            }
            for card in card_rows
        }
        columns = []
        for column in column_rows:
            card_ids = [
                row["id"]
                for row in sorted(
                    (row for row in position_rows if row["column_id"] == column["id"]),
                    key=lambda row: row["position"],
                )
            ]
            columns.append(
                {"id": column["id"], "title": column["title"], "cardIds": card_ids}
            )

        return {"columns": columns, "cards": cards}


@app.get("/api/users/{username}/board")
async def read_board(username: str) -> dict:
    return get_board(username)


@app.patch("/api/users/{username}/columns/{column_id}")
async def rename_column(username: str, column_id: str, request: RenameColumnRequest) -> dict:
    board = get_board(username)
    if not any(column["id"] == column_id for column in board["columns"]):
        raise HTTPException(status_code=404, detail="Column not found")

    with get_connection() as connection:
        connection.execute(
            "UPDATE columns SET title = ?, updated_at = ? WHERE id = ?",
            (request.title.strip(), utc_now(), column_id),
        )
    return get_board(username)


@app.post("/api/users/{username}/columns/{column_id}/cards")
async def create_card(username: str, column_id: str, request: CardRequest) -> dict:
    board = get_board(username)
    if not any(column["id"] == column_id for column in board["columns"]):
        raise HTTPException(status_code=404, detail="Column not found")

    with get_connection() as connection:
        board_row = connection.execute(
            """
            SELECT boards.id
            FROM boards JOIN users ON users.id = boards.user_id
            WHERE users.username = ?
            """,
            (username,),
        ).fetchone()
        position = connection.execute(
            "SELECT COALESCE(MAX(position), -1) + 1 FROM cards WHERE column_id = ?",
            (column_id,),
        ).fetchone()[0]
        card_id = f"card-{uuid.uuid4().hex}"
        now = utc_now()
        connection.execute(
            "INSERT INTO cards (id, board_id, column_id, title, details, position, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            (card_id, board_row["id"], column_id, request.title.strip(), request.details.strip(), position, now, now),
        )
    return get_board(username)


@app.patch("/api/users/{username}/cards/{card_id}")
async def edit_card(username: str, card_id: str, request: CardRequest) -> dict:
    board = get_board(username)
    if card_id not in board["cards"]:
        raise HTTPException(status_code=404, detail="Card not found")

    with get_connection() as connection:
        connection.execute(
            "UPDATE cards SET title = ?, details = ?, updated_at = ? WHERE id = ?",
            (request.title.strip(), request.details.strip(), utc_now(), card_id),
        )
    return get_board(username)


@app.post("/api/users/{username}/cards/{card_id}/move")
async def move_card(username: str, card_id: str, request: MoveCardRequest) -> dict:
    board = get_board(username)
    if card_id not in board["cards"]:
        raise HTTPException(status_code=404, detail="Card not found")
    target_column = next(
        (column for column in board["columns"] if column["id"] == request.column_id),
        None,
    )
    if target_column is None:
        raise HTTPException(status_code=404, detail="Column not found")

    source_column = next(
        column
        for column in board["columns"]
        if card_id in column["cardIds"]
    )
    maximum_position = (
        len(target_column["cardIds"]) - 1
        if source_column["id"] == request.column_id
        else len(target_column["cardIds"])
    )
    position = min(request.position, max(0, maximum_position))

    with get_connection() as connection:
        card = connection.execute(
            "SELECT column_id, position FROM cards WHERE id = ?", (card_id,)
        ).fetchone()
        old_column_id = card["column_id"]

        if old_column_id == request.column_id and position == card["position"]:
            return get_board(username)

        if old_column_id == request.column_id:
            cards_in_column = connection.execute(
                "SELECT id FROM cards WHERE column_id = ? ORDER BY position",
                (old_column_id,),
            ).fetchall()
            card_ids = [row["id"] for row in cards_in_column if row["id"] != card_id]
            card_ids.insert(position, card_id)

            for temporary_position, id_in_column in enumerate(card_ids, start=1000):
                connection.execute(
                    "UPDATE cards SET position = ? WHERE id = ?",
                    (temporary_position, id_in_column),
                )
            for final_position, id_in_column in enumerate(card_ids):
                connection.execute(
                    "UPDATE cards SET position = ?, updated_at = ? WHERE id = ?",
                    (final_position, utc_now(), id_in_column),
                )
        else:
            connection.execute(
                "UPDATE cards SET position = -1 WHERE id = ?",
                (card_id,),
            )
            old_card_rows = connection.execute(
                "SELECT id FROM cards WHERE column_id = ? AND id != ? ORDER BY position",
                (old_column_id, card_id),
            ).fetchall()
            old_card_ids = [row["id"] for row in old_card_rows]
            for temporary_position, id_in_column in enumerate(old_card_ids, start=2000):
                connection.execute(
                    "UPDATE cards SET position = ? WHERE id = ?",
                    (temporary_position, id_in_column),
                )
            for final_position, id_in_column in enumerate(old_card_ids):
                connection.execute(
                    "UPDATE cards SET position = ?, updated_at = ? WHERE id = ?",
                    (final_position, utc_now(), id_in_column),
                )

            target_card_rows = connection.execute(
                "SELECT id FROM cards WHERE column_id = ? ORDER BY position",
                (request.column_id,),
            ).fetchall()
            target_card_ids = [row["id"] for row in target_card_rows]
            target_card_ids.insert(position, card_id)

            for temporary_position, id_in_column in enumerate(target_card_ids, start=3000):
                connection.execute(
                    "UPDATE cards SET position = ? WHERE id = ?",
                    (temporary_position, id_in_column),
                )
            connection.execute(
                "UPDATE cards SET column_id = ? WHERE id = ?",
                (request.column_id, card_id),
            )
            for final_position, id_in_column in enumerate(target_card_ids):
                connection.execute(
                    "UPDATE cards SET position = ?, updated_at = ? WHERE id = ?",
                    (final_position, utc_now(), id_in_column),
                )
    return get_board(username)


@app.delete("/api/users/{username}/cards/{card_id}")
async def delete_card(username: str, card_id: str) -> dict:
    board = get_board(username)
    if card_id not in board["cards"]:
        raise HTTPException(status_code=404, detail="Card not found")

    with get_connection() as connection:
        card = connection.execute(
            "SELECT column_id, position FROM cards WHERE id = ?", (card_id,)
        ).fetchone()
        connection.execute("DELETE FROM cards WHERE id = ?", (card_id,))
        connection.execute(
            "UPDATE cards SET position = position - 1 WHERE column_id = ? AND position > ?",
            (card["column_id"], card["position"]),
        )
    return get_board(username)


if STATIC_DIR.exists():
    app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")
else:
    @app.get("/", include_in_schema=False)
    async def missing_static_files() -> FileResponse:
        return FileResponse(STATIC_DIR / "index.html")
