"""Account routes: register, sign in and out, current user, password, deletion."""

from fastapi import APIRouter, Response

from app.auth import CurrentUser, Token
from app.database import transaction
from app.schemas import ChangePasswordRequest, CredentialsRequest, DeleteAccountRequest, LoginRequest
from app.services import users

router = APIRouter(prefix="/api/auth")


def signed_in(connection, user) -> dict:
    return {"token": users.create_session(connection, user["id"]), "user": users.public_user(user)}


@router.post("/register", status_code=201)
def register(request: CredentialsRequest) -> dict:
    with transaction() as connection:
        user = users.create_user(connection, request.username, request.password)
        return signed_in(connection, user)


@router.post("/login")
def login(request: LoginRequest) -> dict:
    with transaction() as connection:
        user = users.authenticate(connection, request.username.strip(), request.password)
        return signed_in(connection, user)


@router.post("/logout", status_code=204)
def logout(token: Token) -> Response:
    with transaction() as connection:
        users.delete_session(connection, token)
    return Response(status_code=204)


@router.get("/me")
def me(user: CurrentUser) -> dict:
    return users.public_user(user)


@router.post("/password", status_code=204)
def change_password(user: CurrentUser, token: Token, request: ChangePasswordRequest) -> Response:
    with transaction() as connection:
        users.change_password(connection, user, token, request.current_password, request.new_password)
    return Response(status_code=204)


@router.delete("/me", status_code=204)
def delete_account(user: CurrentUser, request: DeleteAccountRequest) -> Response:
    with transaction() as connection:
        users.delete_user(connection, user, request.password)
    return Response(status_code=204)
