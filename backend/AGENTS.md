# Backend guide

The backend is a FastAPI application managed with `uv`.

- `app/main.py` defines the API and serves files from `static/`.
- `static/` contains the temporary scaffolding HTML.
- `tests/` contains backend tests.
- `pyproject.toml` defines runtime and test dependencies.
- `app/database.py` initializes SQLite and seeds the demo board.
- `backend/data/pm.db` is local runtime data and is excluded from Git.
- Docker Compose persists SQLite at the `pm-data` named volume.

Run tests from `backend/` with `uv run pytest`.