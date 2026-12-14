"""AI routes: OpenRouter connectivity check and board-aware chat."""

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import ValidationError

from app.schemas import ChatAction, ChatRequest
from app.services import board
from app.services.chat_actions import apply_actions
from app.services.openrouter import chat_completion, test_connection

# MVP: the chat always works on the hardcoded user's board.
USERNAME = "user"

router = APIRouter(prefix="/api/ai")


@router.post("/test")
async def ai_test() -> dict:
    return await test_connection()


@router.post("/chat")
async def ai_chat(request: ChatRequest) -> dict:
    current = await run_in_threadpool(board.update_board, USERNAME)
    history = [message.model_dump() for message in request.history]
    response = await chat_completion(request.question, history, current)

    try:
        actions = [ChatAction.model_validate(action) for action in response["actions"]]
    except ValidationError as error:
        raise HTTPException(status_code=502, detail="OpenRouter returned invalid board actions.") from error

    try:
        updated = await run_in_threadpool(apply_actions, USERNAME, actions)
    except HTTPException as error:
        raise HTTPException(status_code=502, detail=f"AI action rejected: {error.detail}") from error

    return {
        "reply": response["reply"],
        "actions": [action.model_dump() for action in actions],
        "board": updated,
    }
