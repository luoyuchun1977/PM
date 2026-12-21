from fastapi.testclient import TestClient
import pytest

import app.database as database
from app.main import app


@pytest.fixture
def anon(tmp_path, monkeypatch):
    """Unauthenticated app client backed by a fresh, seeded temporary database."""
    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path / "test.db")
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def client(anon):
    """The same client, signed in as the seeded demo user."""
    anon.headers["Authorization"] = f"Bearer {login(anon, 'user', 'password')}"
    return anon


@pytest.fixture
def base(client) -> str:
    """URL of the demo user's seeded board."""
    return f"/api/boards/{client.get('/api/boards').json()[0]['id']}"


def login(client: TestClient, username: str, password: str) -> str:
    response = client.post("/api/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text
    return response.json()["token"]
