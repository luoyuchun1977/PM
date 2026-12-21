"""AI routes: OpenRouter connectivity check and board-aware chat."""

from fastapi import APIRouter, HTTPException
from fastapi.concurrency import run_in_threadpool
from pydantic import ValidationError

from app.auth import CurrentUser
from app.schemas import ChatAction, ChatRequest
from app.services import board
from app.services.chat_actions import apply_actions
from app.services.openrouter import chat_completion, test_connection

router = APIRouter(prefix="/api")


@router.post("/ai/test")
async def ai_test(_: CurrentUser) -> dict:
    return await test_connection()


@router.post("/boards/{board_id}/chat")
async def ai_chat(user: CurrentUser, board_id: str, request: ChatRequest) -> dict:
    current = await run_in_threadpool(board.update_board, user["id"], board_id)
    history = [message.model_dump() for message in request.history]
    response = await chat_completion(request.question, history, current)

    try:
        actions = [ChatAction.model_validate(action) for action in response["actions"]]
    except ValidationError as error:
        raise HTTPException(status_code=502, detail="OpenRouter returned invalid board actions.") from error

    try:
        updated = await run_in_threadpool(apply_actions, user["id"], board_id, actions)
    except HTTPException as error:
        raise HTTPException(status_code=502, detail=f"AI action rejected: {error.detail}") from error

    return {
        "reply": response["reply"],
        "actions": [action.model_dump() for action in actions],
        "board": updated,
    }
