# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Read `AGENTS.md` first: it holds the business requirements, MVP limits, tech decisions, color scheme and coding standards (keep it simple, no over-engineering, no emojis, find the root cause with evidence before fixing). `docs/PLAN.md` tracks the implementation parts (1-10, all done). `docs/DATABASE.md` and `docs/database-schema.json` describe the data model.

## Commands

Run the whole app (Docker, http://localhost:8000):
- Start: `scripts/start.ps1` (Windows) or `scripts/start.sh` (macOS/Linux) -> `docker compose up --build -d`
- Stop: `scripts/stop.ps1` / `scripts/stop.sh`

Backend (from `backend/`, uses `uv`):
- All tests: `uv run pytest`
- One test: `uv run pytest tests/test_board.py::test_move_card_between_columns`
- Dev server: `uv run uvicorn app.main:app --reload` (needs `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` in the environment for AI routes)

Frontend (from `frontend/`):
- Unit tests (Vitest + Testing Library): `npm run test:unit`; one file: `npx vitest run src/lib/kanban.test.ts`; one test: add `-t "name"`
- E2E (Playwright): `npm run test:e2e`; one test: `npx playwright test -g "renames a column"`
- Lint: `npm run lint`
- Build (static export to `out/`): `npm run build`

Playwright builds and starts its own compose project (`pm-e2e`, port 8001, fresh database) in `tests/global-setup.ts` and removes it with its volume in `tests/global-teardown.ts`, so E2E never touches the app data on port 8000. It uses the installed Chrome channel. Seeded IDs are random, so E2E tests look cards and columns up by title through the API.

Python dependencies are locked in `backend/uv.lock` (the Docker build uses `uv sync --locked`); run `uv lock` after changing `pyproject.toml`.

## Architecture

One container: a multi-stage `Dockerfile` builds the Next.js app as a static export (`output: "export"`), then copies `frontend/out` into `/app/static` in the Python image, where FastAPI mounts it at `/`. All API routes live under `/api` and must be registered before the static mount at the bottom of `backend/app/main.py`. Locally, `backend/static/` holds only a placeholder `index.html` (the backend test `test_root_serves_static_html` checks it for "Hello world").

Backend (`backend/app/`), layered as routers -> services -> database:
- `main.py`: only builds the app: lifespan (`initialize_database()`), `/api/health`, `include_router` for each router, then the static mount (keep it last so `/api` wins).
- `schemas.py`: Pydantic request models and `ChatAction`. `Title` strips whitespace and must be non-empty.
- `routers/board.py`: board CRUD under `/api/users/{username}/...`. Each route runs one change inside `services.board.update_board()` (a single transaction) and returns the full board JSON (`{columns: [{id, title, cardIds}], cards: {id: {id, title, details}}}`), which the frontend uses directly as its state. Handlers are sync `def` because sqlite3 blocks.
- `routers/ai.py`: `/api/ai/test` and `/api/ai/chat`. Chat sends the current board plus client-held history to OpenRouter, validates the actions, then applies them with `services.chat_actions.apply_actions` in the threadpool. Any bad action returns 502 and nothing is saved.
- `services/board.py`: board reads and mutations, each taking the caller's connection and checking that columns/cards belong to the board. Card order is an integer `position` with `UNIQUE(column_id, position)`; any reorder goes through `place_cards`, which moves cards to negative temporary positions before writing 0..n-1.
- `services/chat_actions.py`: maps each `ChatAction` to a board mutation and runs the whole batch in one transaction. `edit_card` keeps the current title/details when the model sends null.
- `services/openrouter.py`: OpenRouter chat completions over `httpx` with a strict JSON schema (`CHAT_SCHEMA`) returning `{reply, actions}`. The model comes from `OPENROUTER_MODEL`.
- `database.py`: plain `sqlite3`, no ORM or migrations. `initialize_database()` creates tables if missing and seeds user `user` with five fixed columns (with `role`) and demo cards; column and card IDs are random per board. `transaction()` opens, commits/rolls back and closes a connection. The DB path is `backend/data/pm.db` or `PM_DATABASE_PATH`; in Docker it is the `pm-data` volume at `/app/data`.

Backend tests (`backend/tests/`): `conftest.py` provides a `client` fixture on a fresh tmp database; `helpers.py` looks up ids by title (seeded ids are random); `test_app.py`, `test_board.py`, `test_ai.py` mirror the modules. AI tests monkeypatch `app.routers.ai.chat_completion` (or `httpx` in `app.services.openrouter`) rather than calling the network.

Frontend (`frontend/src/`):
- `app/page.tsx` reads the sign-in flag from `lib/auth.ts` via `useSyncExternalStore` (server snapshot `null`, so the static export renders nothing and hydration matches). Sign-in is client-only (hardcoded `user`/`password`, flag in `sessionStorage`). The backend has no auth and the frontend always uses username `user`.
- `lib/board-api.ts` is the only place that calls the backend; `KanbanBoard.tsx` owns board state (replaced by each API response) and dnd-kit drag/drop, and on a failed change shows the error and reloads the board from the server; `ChatSidebar.tsx` keeps chat history in component state and pushes the returned board back to the board.
- `lib/kanban.ts` holds the `BoardData` types and client-side move logic.
- Use the CSS variables in `app/globals.css` for the project colors.

Note: `frontend/AGENTS.md` describes the original in-memory demo and is out of date (persistence, auth and chat now exist).
