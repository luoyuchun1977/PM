import os
import json

import httpx
from fastapi import HTTPException


OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions"


CHAT_SCHEMA = {
    "name": "kanban_chat_response",
    "strict": True,
    "schema": {
        "type": "object",
        "properties": {
            "reply": {"type": "string"},
            "actions": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "type": {
                            "type": "string",
                            "enum": ["create_card", "edit_card", "move_card", "delete_card", "rename_column"],
                        },
                        "card_id": {"type": ["string", "null"]},
                        "column_id": {"type": ["string", "null"]},
                        "title": {"type": ["string", "null"]},
                        "details": {"type": ["string", "null"]},
                        "position": {"type": ["integer", "null"], "minimum": 0},
                    },
                    "required": ["type", "card_id", "column_id", "title", "details", "position"],
                    "additionalProperties": False,
                },
            },
        },
        "required": ["reply", "actions"],
        "additionalProperties": False,
    },
}


async def test_connection() -> dict:
    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    model = os.getenv("OPENROUTER_MODEL", "").strip()

    if not api_key:
        raise HTTPException(
            status_code=503,
            detail="OPENROUTER_API_KEY is not configured.",
        )
    if not model:
        raise HTTPException(
            status_code=503,
            detail="OPENROUTER_MODEL is not configured.",
        )

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            response = await client.post(
                OPENROUTER_URL,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "max_tokens": 100,
                    "messages": [
                        {"role": "user", "content": "What is 2+2? Reply with only the number."}
                    ],
                },
            )
    except httpx.HTTPError as error:
        raise HTTPException(
            status_code=502,
            detail=f"OpenRouter request failed: {error}",
        ) from error

    if response.status_code >= 400:
        try:
            upstream = response.json()
            message = upstream.get("error", {}).get("message")
        except ValueError:
            message = None
        raise HTTPException(
            status_code=502,
            detail=message or f"OpenRouter returned HTTP {response.status_code}.",
        )

    try:
        payload = response.json()
        content = payload["choices"][0]["message"]["content"]
    except (ValueError, KeyError, IndexError, TypeError) as error:
        raise HTTPException(
            status_code=502,
            detail="OpenRouter returned an unexpected response.",
        ) from error

    return {"model": model, "answer": content}


async def chat_completion(question: str, history: list[dict], board: dict) -> dict:
    api_key = os.getenv("OPENROUTER_API_KEY", "").strip()
    model = os.getenv("OPENROUTER_MODEL", "").strip()

    if not api_key:
        raise HTTPException(status_code=503, detail="OPENROUTER_API_KEY is not configured.")
    if not model:
        raise HTTPException(status_code=503, detail="OPENROUTER_MODEL is not configured.")

    messages = [
        {
            "role": "system",
            "content": (
                "You manage a Kanban board. Use the supplied board JSON and conversation history. "
                "Return a reply and optional actions. Supported actions are create_card, edit_card, "
                "move_card, delete_card, and rename_column. Use existing card IDs and column IDs."
            ),
        }
    ]
    for message in history:
        role = message.get("role")
        content = message.get("content")
        if role in ("user", "assistant") and isinstance(content, str):
            messages.append({"role": role, "content": content})
    messages.append({
        "role": "user",
        "content": f"Current board JSON:\n{json.dumps(board, ensure_ascii=False)}\n\nUser question:\n{question}",
    })

    try:
        async with httpx.AsyncClient(timeout=60) as client:
            response = await client.post(
                OPENROUTER_URL,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": model,
                    "messages": messages,
                    "response_format": {
                        "type": "json_schema",
                        "json_schema": CHAT_SCHEMA,
                    },
                },
            )
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail=f"OpenRouter request failed: {error}") from error

    if response.status_code >= 400:
        try:
            upstream = response.json()
            message = upstream.get("error", {}).get("message")
        except ValueError:
            message = None
        raise HTTPException(
            status_code=502,
            detail=message or f"OpenRouter returned HTTP {response.status_code}.",
        )

    try:
        payload = response.json()
        content = payload["choices"][0]["message"]["content"]
        parsed = json.loads(content) if isinstance(content, str) else content
        reply = parsed["reply"]
        actions = parsed["actions"]
        if not isinstance(reply, str) or not isinstance(actions, list):
            raise TypeError
    except (ValueError, KeyError, IndexError, TypeError) as error:
        raise HTTPException(status_code=502, detail="OpenRouter returned invalid structured output.") from error

    return {"reply": reply, "actions": actions}
