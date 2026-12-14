from fastapi.testclient import TestClient
import pytest

import app.database as database
from app.main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    """App client backed by a fresh, seeded temporary database."""
    monkeypatch.setattr(database, "DATABASE_PATH", tmp_path / "test.db")
    with TestClient(app) as test_client:
        yield test_client
