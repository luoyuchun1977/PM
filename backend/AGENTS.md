# Backend guide

The backend is a FastAPI application managed with `uv`.

- `app/main.py` builds the app: lifespan, health check, routers, and the static mount for `static/`.
- `app/schemas.py` holds the Pydantic request and AI-action models.
- `app/routers/` holds the HTTP routes (`board.py`, `ai.py`).
- `app/services/` holds the logic: `board.py` (board reads and mutations), `chat_actions.py` (applies AI actions), `openrouter.py` (OpenRouter client).
- `static/` contains the temporary scaffolding HTML.
- `tests/` contains backend tests.
- `pyproject.toml` defines runtime and test dependencies.
- `app/database.py` initializes SQLite and seeds the demo board.
- `backend/data/pm.db` is local runtime data and is excluded from Git.
- Docker Compose persists SQLite at the `pm-data` named volume.

Run tests from `backend/` with `uv run pytest`.