"""Request and AI-action models shared by the routers and services."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Details = Annotated[str, StringConstraints(strip_whitespace=True)]


class RenameColumnRequest(BaseModel):
    title: Title


class CardRequest(BaseModel):
    title: Title
    details: Details = ""


class MoveCardRequest(BaseModel):
    column_id: str
    position: int = Field(ge=0)


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str


class ChatRequest(BaseModel):
    question: Title
    history: list[ChatMessage] = Field(default_factory=list)


class ChatAction(BaseModel):
    type: Literal["create_card", "edit_card", "move_card", "delete_card", "rename_column"]
    card_id: str | None = None
    column_id: str | None = None
    title: Title | None = None
    details: Details | None = None
    position: int | None = Field(default=None, ge=0)
