# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Read `AGENTS.md` first: it holds the business requirements, MVP limits, tech decisions, color scheme and coding standards (keep it simple, no over-engineering, no emojis, find the root cause with evidence before fixing). `docs/PLAN.md` tracks the implementation parts. `docs/DATABASE.md` and `docs/database-schema.json` describe the data model.

## Commands

Run the whole app (Docker, http://localhost:8000):
- Start: `scripts/start.ps1` (Windows) or `scripts/start.sh` (macOS/Linux) -> `docker compose up --build -d`
- Stop: `scripts/stop.ps1` / `scripts/stop.sh`

Backend (from `backend/`, uses `uv`; if `uv` is not installed locally, run the tests in the app image, see below):
- All tests: `uv run pytest`
- One test: `uv run pytest tests/test_board.py::test_move_card_between_columns`
- Dev server: `uv run uvicorn app.main:app --reload` (needs `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` in the environment for AI routes)
- Without local `uv`: `docker run --rm -v "<abs path to backend>:/src:ro" pm-app sh -c "cp -r /src /tmp/b && cd /tmp/b && rm -rf .venv && unset UV_NO_DEV && uv run --group dev pytest -q"` (the image sets `UV_NO_DEV=1`, which hides pytest)

Frontend (from `frontend/`):
- Unit tests (Vitest + Testing Library): `npm run test:unit`; one file: `npx vitest run src/lib/kanban.test.ts`; one test: add `-t "name"`
- E2E (Playwright): `npm run test:e2e`; one test: `npx playwright test -g "renames a column"`
- Lint: `npm run lint`
- Build (static export to `out/`): `npm run build`

Playwright builds and starts its own compose project (`pm-e2e`, port 8001, fresh database) in `tests/global-setup.ts` and removes it with its volume in `tests/global-teardown.ts`, so E2E never touches the app data on port 8000. It uses the installed Chrome channel. Each E2E test registers its own account through the API (so tests share no data and need no cleanup) and looks cards and columns up by title, because IDs are random.

Python dependencies are locked in `backend/uv.lock` (the Docker build uses `uv sync --locked`); run `uv lock` after changing `pyproject.toml`.

## Architecture

One container: a multi-stage `Dockerfile` builds the Next.js app as a static export (`output: "export"`), then copies `frontend/out` into `/app/static` in the Python image, where FastAPI mounts it at `/`. All API routes live under `/api` and must be registered before the static mount at the bottom of `backend/app/main.py`. Locally, `backend/static/` holds only a placeholder `index.html` (the backend test `test_root_serves_static_html` checks it for "Hello world").

Backend (`backend/app/`), layered as routers -> services -> database:
- `main.py`: only builds the app: lifespan (`initialize_database()`), `/api/health`, `include_router` for each router, then the static mount (keep it last so `/api` wins).
- `auth.py`: the `CurrentUser` and `Token` dependencies. A request is authenticated by `Authorization: Bearer <token>`; a missing, unknown or expired token is 401.
- `security.py`: scrypt password hashing and session tokens (stdlib only). Sessions store only the token's SHA-256.
- `schemas.py`: Pydantic request models and `ChatAction`. `Title` strips whitespace and must be non-empty; `Username` is 3-32 of `[A-Za-z0-9_.-]`; `Password` is 8-128 characters.
- `routers/auth.py`: `/api/auth/register|login|logout|me|password`, and `DELETE /api/auth/me` (with the password) to delete the account.
- `routers/board.py`: `/api/boards` (list, create) and `/api/boards/{board_id}/...` (read, rename, delete, columns, cards). Every board route checks ownership through `services.board.update_board(user_id, board_id, change)` or `require_board` (404 for boards that are missing or someone else's), runs one change in a single transaction, and returns the full board JSON (`{id, title, columns: [{id, title, cardIds}], cards: {id: {id, title, details}}}`), which the frontend uses directly as its state. Handlers are sync `def` because sqlite3 blocks.
- `routers/ai.py`: `/api/ai/test` and `/api/boards/{board_id}/chat` (both need sign-in). Chat sends the current board plus client-held history to OpenRouter, validates the actions, then applies them with `services.chat_actions.apply_actions` in the threadpool. Any bad action returns 502 and nothing is saved.
- `services/users.py`: accounts and sessions (create, authenticate, change password, which also ends the user's other sessions, delete).
- `services/board.py`: board listing and mutations, each taking the caller's connection and checking that columns/cards belong to the board. Card order is an integer `position` with `UNIQUE(column_id, position)`; any reorder goes through `place_cards`, which moves cards to negative temporary positions before writing 0..n-1.
- `services/chat_actions.py`: maps each `ChatAction` to a board mutation and runs the whole batch in one transaction. `edit_card` keeps the current title/details when the model sends null.
- `services/openrouter.py`: OpenRouter chat completions over `httpx` with a strict JSON schema (`CHAT_SCHEMA`) returning `{reply, actions}`. The model comes from `OPENROUTER_MODEL`.
- `database.py`: plain `sqlite3`, no ORM. `migrate()` upgrades older databases using `PRAGMA user_version` (see `docs/DATABASE.md`) and creates missing tables; `initialize_database()` then seeds the demo account `user` / `password`. `create_board()` makes a board with the five fixed columns (with `role`), optionally with the demo cards. `transaction()` opens, commits/rolls back and closes a connection. The DB path is `backend/data/pm.db` or `PM_DATABASE_PATH`; in Docker it is the `pm-data` volume at `/app/data`.

Backend tests (`backend/tests/`): `conftest.py` provides `anon` (an unauthenticated client on a fresh tmp database), `client` (the same client signed in as the demo user) and `base` (the URL of the demo user's board); `helpers.py` has `register()` to create other users and looks up ids by title. Test files mirror the modules; `test_migration.py` builds a v1 database and checks the upgrade. AI tests monkeypatch `app.routers.ai.chat_completion` (or `httpx` in `app.services.openrouter`) rather than calling the network.

Frontend (`frontend/src/`):
- `app/page.tsx` reads the session from `lib/auth.ts` via `useSyncExternalStore` (server snapshot `undefined`, so the static export renders nothing and hydration matches), then shows `SignIn` (sign in or create an account) or `Workspace`.
- `lib/auth.ts` keeps `{token, username}` in `sessionStorage`; `getSession()` returns a cached object so the store snapshot is stable.
- `lib/board-api.ts` is the only place that calls the backend. Its `request()` adds the bearer token, clears the session on a 401 (which returns the user to sign-in), and throws the server's `detail` message or a fallback.
- `Workspace.tsx` owns the board list and the active board (remembered per user in `localStorage`), the header with `BoardMenu` (switch, create, rename, delete boards) and `AccountDialog` (change password, delete account). It renders `KanbanBoard` keyed by board id.
- `KanbanBoard.tsx` owns one board's state (replaced by each API response) and dnd-kit drag/drop, and on a failed change shows the error and reloads the board from the server; `ChatSidebar.tsx` keeps chat history in component state and pushes the returned board back to the board.
- `lib/kanban.ts` holds the `BoardData` types and client-side move logic.
- Use the CSS variables in `app/globals.css` for the project colors; icons are inline SVGs in `components/icons.tsx`.
- Unit tests run in jsdom. `src/test/setup.ts` points `localStorage` back at jsdom's, because Node 22+ defines an empty global `localStorage` that hides it.

Note: `frontend/AGENTS.md` describes the original in-memory demo and is out of date.
