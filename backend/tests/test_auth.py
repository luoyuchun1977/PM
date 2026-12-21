import pytest

from tests.helpers import bearer, register


def test_demo_user_can_sign_in(anon) -> None:
    response = anon.post("/api/auth/login", json={"username": "user", "password": "password"})

    assert response.status_code == 200
    body = response.json()
    assert body["user"]["username"] == "user"
    assert anon.get("/api/auth/me", headers=bearer(body["token"])).json()["username"] == "user"


@pytest.mark.parametrize(
    "username, password",
    [("user", "wrong-password"), ("nobody", "password"), ("", "")],
)
def test_bad_credentials_are_rejected_with_one_message(anon, username, password) -> None:
    response = anon.post("/api/auth/login", json={"username": username, "password": password})

    assert response.status_code == 401
    assert response.json()["detail"] == "Invalid username or password."


def test_register_creates_account_with_starter_board(anon) -> None:
    response = anon.post("/api/auth/register", json={"username": " new.user ", "password": "long-enough"})

    assert response.status_code == 201
    headers = bearer(response.json()["token"])
    assert response.json()["user"]["username"] == "new.user"
    boards = anon.get("/api/boards", headers=headers).json()
    assert [board["title"] for board in boards] == ["My first board"]
    assert boards[0]["cardCount"] == 8
    # The new account can sign in again with its password.
    login = anon.post("/api/auth/login", json={"username": "new.user", "password": "long-enough"})
    assert login.status_code == 200


def test_usernames_are_unique_ignoring_case(anon) -> None:
    register(anon, "alice")

    response = anon.post("/api/auth/register", json={"username": "ALICE", "password": "secret-pass"})

    assert response.status_code == 409
    assert anon.post("/api/auth/login", json={"username": "Alice", "password": "secret-pass"}).status_code == 200


@pytest.mark.parametrize(
    "username, password",
    [("ab", "secret-pass"), ("has space", "secret-pass"), ("x" * 33, "secret-pass"), ("valid", "short")],
)
def test_register_validates_username_and_password(anon, username, password) -> None:
    response = anon.post("/api/auth/register", json={"username": username, "password": password})

    assert response.status_code == 422


@pytest.mark.parametrize("headers", [{}, bearer("not-a-real-token"), {"Authorization": "Basic abc"}])
def test_protected_routes_reject_missing_or_bad_tokens(anon, headers) -> None:
    assert anon.get("/api/auth/me", headers=headers).status_code == 401
    assert anon.get("/api/boards", headers=headers).status_code == 401


def test_logout_ends_only_that_session(anon) -> None:
    first = register(anon, "carol")
    second = bearer(anon.post("/api/auth/login", json={"username": "carol", "password": "secret-pass"}).json()["token"])

    assert anon.post("/api/auth/logout", headers=first).status_code == 204

    assert anon.get("/api/auth/me", headers=first).status_code == 401
    assert anon.get("/api/auth/me", headers=second).status_code == 200


def test_expired_session_is_rejected(anon) -> None:
    import app.database as database

    headers = register(anon, "dave")
    with database.transaction() as connection:
        connection.execute("UPDATE sessions SET expires_at = '2000-01-01T00:00:00+00:00'")

    assert anon.get("/api/auth/me", headers=headers).status_code == 401


def test_change_password_signs_out_other_sessions(anon) -> None:
    current = register(anon, "erin", "first-pass")
    other = bearer(anon.post("/api/auth/login", json={"username": "erin", "password": "first-pass"}).json()["token"])

    response = anon.post(
        "/api/auth/password",
        json={"current_password": "first-pass", "new_password": "second-pass"},
        headers=current,
    )

    assert response.status_code == 204
    assert anon.get("/api/auth/me", headers=current).status_code == 200
    assert anon.get("/api/auth/me", headers=other).status_code == 401
    assert anon.post("/api/auth/login", json={"username": "erin", "password": "first-pass"}).status_code == 401
    assert anon.post("/api/auth/login", json={"username": "erin", "password": "second-pass"}).status_code == 200


def test_change_password_requires_current_password(anon) -> None:
    headers = register(anon, "frank")

    wrong = anon.post(
        "/api/auth/password",
        json={"current_password": "nope-nope", "new_password": "another-pass"},
        headers=headers,
    )
    too_short = anon.post(
        "/api/auth/password",
        json={"current_password": "secret-pass", "new_password": "short"},
        headers=headers,
    )

    assert wrong.status_code == 403
    assert too_short.status_code == 422


def test_delete_account_removes_user_and_data(anon) -> None:
    import app.database as database

    headers = register(anon, "grace")

    wrong = anon.request("DELETE", "/api/auth/me", json={"password": "bad"}, headers=headers)
    assert wrong.status_code == 403

    response = anon.request("DELETE", "/api/auth/me", json={"password": "secret-pass"}, headers=headers)

    assert response.status_code == 204
    assert anon.get("/api/auth/me", headers=headers).status_code == 401
    assert anon.post("/api/auth/login", json={"username": "grace", "password": "secret-pass"}).status_code == 401
    with database.transaction() as connection:
        # Only the demo user's board and cards remain.
        assert connection.execute("SELECT COUNT(*) FROM boards").fetchone()[0] == 1
        assert connection.execute("SELECT COUNT(*) FROM cards").fetchone()[0] == 8
        assert connection.execute("SELECT COUNT(*) FROM sessions").fetchone()[0] == 0


def test_passwords_are_not_stored_in_plain_text(anon) -> None:
    import app.database as database

    register(anon, "heidi", "plain-text-pass")
    with database.transaction() as connection:
        stored = connection.execute("SELECT password_hash FROM users WHERE username = 'heidi'").fetchone()[0]
        token_hashes = [row[0] for row in connection.execute("SELECT token_hash FROM sessions")]

    assert stored.startswith("scrypt$") and "plain-text-pass" not in stored
    assert all(len(value) == 64 for value in token_hashes)
