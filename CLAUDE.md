# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Read `AGENTS.md` first: it holds the business requirements, MVP limits, tech decisions, color scheme and coding standards (keep it simple, no over-engineering, no emojis, find the root cause with evidence before fixing). `docs/PLAN.md` tracks the implementation parts (1-10, all done). `docs/DATABASE.md` and `docs/database-schema.json` describe the data model.

## Commands

Run the whole app (Docker, http://localhost:8000):
- Start: `scripts/start.ps1` (Windows) or `scripts/start.sh` (macOS/Linux) -> `docker compose up --build -d`
- Stop: `scripts/stop.ps1` / `scripts/stop.sh`

Backend (from `backend/`, uses `uv`):
- All tests: `uv run pytest`
- One test: `uv run pytest tests/test_main.py::test_move_card_between_columns`
- Dev server: `uv run uvicorn app.main:app --reload` (needs `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` in the environment for AI routes)

Frontend (from `frontend/`):
- Unit tests (Vitest + Testing Library): `npm run test:unit`; one file: `npx vitest run src/lib/kanban.test.ts`; one test: add `-t "name"`
- E2E (Playwright): `npm run test:e2e`; one test: `npx playwright test -g "renames a column"`
- Lint: `npm run lint`
- Build (static export to `out/`): `npm run build`

Playwright runs against the Docker app on port 8000 (its `webServer` runs `docker compose up --build -d` and reuses a running container) and uses the installed Chrome channel. Rebuild the container after frontend or backend changes before running E2E tests.

## Architecture

One container: a multi-stage `Dockerfile` builds the Next.js app as a static export (`output: "export"`), then copies `frontend/out` into `/app/static` in the Python image, where FastAPI mounts it at `/`. All API routes live under `/api` and must be registered before the static mount at the bottom of `backend/app/main.py`. Locally, `backend/static/` holds only a placeholder `index.html` (the backend test `test_root_serves_static_html` checks it for "Hello world").

Backend (`backend/app/`):
- `main.py`: all routes. Board CRUD is under `/api/users/{username}/...`; each mutation validates against `get_board()` and returns the full updated board JSON (`{columns: [{id, title, cardIds}], cards: {id: {id, title, details}}}`), which the frontend uses directly as its state.
- Card ordering is an integer `position` with `UNIQUE(column_id, position)`; `move_card` shifts rows to temporary offset positions (1000/2000/3000) before writing final positions to avoid unique-constraint clashes. `delete_card` compacts positions.
- `database.py`: plain `sqlite3`, no ORM or migrations. `initialize_database()` runs at app startup (lifespan), creates tables if missing and seeds user `user` with five fixed columns (with `role`) and demo cards. The DB path is `backend/data/pm.db` or `PM_DATABASE_PATH`; in Docker it is the `pm-data` volume at `/app/data`. Tests monkeypatch `database.DATABASE_PATH` to a tmp file.
- `openrouter.py`: calls OpenRouter chat completions over `httpx` with a strict JSON schema (`CHAT_SCHEMA`) returning `{reply, actions}`. The model comes from `OPENROUTER_MODEL`. Tests monkeypatch `chat_completion`/the HTTP call rather than calling the network.
- `/api/ai/chat` sends the current board plus client-held history, validates each action (`create_card`, `edit_card`, `move_card`, `delete_card`, `rename_column`), and applies them by calling the same route functions used by the REST API. Bad or unknown actions return 502. The response includes the refreshed board.

Frontend (`frontend/src/`):
- `app/page.tsx` gates on `lib/auth.ts`: sign-in is client-only (hardcoded `user`/`password`, flag in `sessionStorage`). The backend has no auth and the frontend always uses username `user`.
- `lib/board-api.ts` is the only place that calls the backend; `KanbanBoard.tsx` owns board state (replaced by each API response) and dnd-kit drag/drop; `ChatSidebar.tsx` keeps chat history in component state and pushes the returned board back to the board.
- `lib/kanban.ts` holds the `BoardData` types and client-side move logic.
- Use the CSS variables in `app/globals.css` for the project colors.

Note: `frontend/AGENTS.md` describes the original in-memory demo and is out of date (persistence, auth and chat now exist).
