"""Request authentication: a bearer session token identifies the user."""

import sqlite3
from typing import Annotated

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.database import transaction
from app.services.users import user_for_token

bearer = HTTPBearer(auto_error=False)
Credentials = Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]


def session_token(credentials: Credentials) -> str:
    if credentials is None:
        raise HTTPException(status_code=401, detail="Not signed in.")
    return credentials.credentials


def current_user(token: Annotated[str, Depends(session_token)]) -> sqlite3.Row:
    with transaction() as connection:
        user = user_for_token(connection, token)
    if user is None:
        raise HTTPException(status_code=401, detail="Session expired. Sign in again.")
    return user


Token = Annotated[str, Depends(session_token)]
CurrentUser = Annotated[sqlite3.Row, Depends(current_user)]
