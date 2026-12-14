# Code review

Date: 2026-12-13. Scope: whole repository (backend, frontend, Docker, scripts, tests, docs).

Baseline: backend pytest 13/13, frontend Vitest 10/10, Playwright 10/10, ESLint clean, live OpenRouter call OK.

Findings marked **Reproduced** were confirmed by running the backend against a temporary database. The others come from reading the code.

## Remediation status (2026-12-13)

All high and medium findings are addressed. Tests after the fixes: backend pytest 22/22, Vitest 12/12, Playwright 13/13, ESLint clean. Live checks: `/api/ai/test` and `/api/ai/chat` pass with `openai/gpt-oss-120b`, and a live title-only AI edit kept the card's details.

| ID | Status | Change | Regression test |
|---|---|---|---|
| H1 | Fixed | New board service (now `backend/app/services/board.py`). All reorders go through `place_cards` (negative temporary positions, then 0..n-1) | `test_delete_after_reorder`, E2E "deletes a card after reordering its column" |
| H2 | Fixed | `KanbanBoard.tsx` keeps a load error separate from mutation errors. On a failed change it shows the message, reloads the board and keeps rendering it | Vitest "keeps the board and reloads it when a change fails", E2E "a rejected rename keeps the board..." |
| H3 | Fixed | AI `edit_card` keeps the current title/details for null fields and needs at least one of them | `test_ai_edit_keeps_fields_not_supplied` |
| H4 | Fixed | All actions apply in one transaction (`update_board` + `apply_action`). Any failure rolls back the batch and returns 502 | `test_ai_batch_is_all_or_nothing`, `test_ai_action_missing_fields_is_rejected` |
| H5 | Fixed | Seeded column and card ids are `col-<uuid>`/`card-<uuid>`. `seed_demo_board(connection, username)`. Every lookup is scoped to the board | `test_second_user_gets_own_board_with_unique_ids` |
| M1 | Documented | Recorded as a known MVP limit in `docs/PLAN.md` Part 4. Backend auth is left for post-MVP | - |
| M2 | Fixed | `page.tsx` uses `useSyncExternalStore` with a `null` server snapshot. `lib/auth.ts` notifies subscribers | E2E "stays signed in across a reload without hydration errors" |
| M3 | Fixed | `Title` / `Details` types strip whitespace in the model, and the route `.strip()` calls are gone | `test_blank_titles_are_rejected` |
| M4 | Fixed | `backend/uv.lock` added. The Dockerfile uses `uv sync --locked` and `uv run --locked` | Docker build |
| M5 | Fixed | Board routes are sync `def`. `ai_chat` runs database work via `run_in_threadpool` | - |
| M6 | Fixed | Every backend test uses the tmp database fixture. Playwright runs its own compose project (`pm-e2e`, port 8001, fresh volume, removed on teardown) | - |

Also done as part of these changes: L1 (one card query), L2 (connections closed), L3 (validation and mutation on one connection), L4 (dead static fallback removed), the `httpx` dev duplicate from L6, the `utc_now` import from L8, and D4. The other low and doc items are still open.

Follow-up refactor: the single `main.py` module was split into a package. `main.py` now only builds the app; `schemas.py` holds the models; `routers/board.py` and `routers/ai.py` hold the HTTP layer; `services/board.py`, `services/chat_actions.py` and `services/openrouter.py` hold the logic. The backend tests are split to match (`conftest.py`, `helpers.py`, `test_app.py`, `test_board.py`, `test_ai.py`). The file and line references in the findings below describe the code before that refactor.

Existing database volumes keep their old fixed ids (`col-backlog`, `card-1`). That is harmless for the single MVP user. New users and new databases get unique ids.

## Summary

The MVP works end to end and the code is small and readable. SQL is parameterized and React escapes all user and AI text, so there is no injection or XSS exposure. The main problems are:

- one crash bug in card deletion
- error handling that hides the whole board after any failed request
- AI edits that lose data
- AI batches that are not atomic
- seed data that blocks the planned multi-user support

## High

### H1. Deleting a card can fail with HTTP 500 (Reproduced)
`backend/app/main.py`, `delete_card`: `UPDATE cards SET position = position - 1 WHERE column_id = ? AND position > ?` runs one row at a time against `UNIQUE(column_id, position)`. Once cards in a column have been reordered, rowid order no longer matches position order and the update collides.

Repro: add cards a and b to Review, move b to position 1, then delete the first card. The result is `sqlite3.IntegrityError: UNIQUE constraint failed: cards.column_id, cards.position`.

**Action:** Reuse the renumbering approach from `move_card`: read the remaining ids in order, shift them to temporary positions, then write 0..n. Better still, extract one `reorder(connection, column_id, card_ids)` helper and use it in both functions. Add a regression test for this repro.

### H2. Any failed request hides the whole board
`frontend/src/components/KanbanBoard.tsx:168` renders the board only when `!error`. Every mutation handler sets `error` on failure, and nothing ever clears it. A single failed request leaves only an error message, and reloading is the only way back. Ways to trigger this:

- clearing a column title (the 422 response from `min_length=1`)
- H1
- a network glitch

**Action:** Keep the load error separate from mutation errors. On a mutation error, show the message above the board, re-fetch the board, and keep rendering it.

### H3. AI `edit_card` erases card details (Reproduced)
`main.py` `ai_chat` sends `details=action.details or ""`. The response schema makes `details` nullable, so a title-only edit (`details: null`) wipes the existing details.

**Action:** When `title` or `details` is null, keep the current value from the board. Allow `edit_card` with only one of the two fields set.

### H4. AI action batches are applied partially (Reproduced)
`ai_chat` applies the actions one at a time, each through a separate route call and connection. If a later action fails, the endpoint returns 502 but the earlier actions stay saved. The frontend shows only the error and does not refresh, so the board on screen is now stale.

**Action:** Validate every action against the board before applying any of them, then apply them all in a single transaction. Small internal functions that take a connection make that possible. On a chat error, re-fetch the board.

### H5. Seed data uses fixed global ids, which blocks multiple users
`backend/app/database.py`, `seed_demo_board`: column and card ids such as `col-backlog` and `card-1` are table primary keys. Seeding a second user's board would break the primary-key constraint, and `/api/users/alice/board` returns 404. `AGENTS.md` requires the database to support multiple users.

**Action:** Generate the ids at seed time, for example `col-{uuid}`, and reference the fixed columns by `role`. Update the frontend and Playwright tests that use the literal ids (`col-backlog`, `card-1`).

## Medium

### M1. The board API has no authentication
Sign-in exists only in the browser (`lib/auth.ts`, a `sessionStorage` flag), and `/api/users/{username}/...` accepts any username. That is acceptable for a local MVP, but Part 4's goal that "an anonymous request cannot view the board" holds for the page only.

**Action:** Record this as a known MVP limit in `docs/PLAN.md`. When it gets addressed, add a backend login that sets a session cookie and derive the username from the session, not the URL.

### M2. Hydration mismatch after sign-in
`frontend/src/app/page.tsx`: `useState(isAuthenticated)` runs during static prerender with no `window`, so the exported HTML always contains the sign-in screen. For a signed-in user, the first client render produces the board instead, React reports a hydration mismatch, and the sign-in form briefly flashes.

**Action:** Start with `authenticated = false` and read `sessionStorage` after mount, or render nothing until mounted.

### M3. Whitespace-only titles are stored as empty (Reproduced)
`RenameColumnRequest` and `CardRequest` check `min_length=1` before the route strips the value, so `"   "` passes and is saved as `""`.

**Action:** Strip in the model (`Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]`) and remove the `.strip()` calls in the routes.

### M4. Python dependencies are not locked
`uv.lock` is not committed and the Dockerfile runs `uv sync` without `--locked`, so every build may resolve different versions.

**Action:** Commit `backend/uv.lock`, copy it in the Dockerfile, and use `uv sync --locked --no-dev`.

### M5. Blocking SQLite calls inside `async def` routes
All board routes are `async def` but use synchronous `sqlite3`, which blocks the event loop.

**Action:** Make the board routes plain `def`, so FastAPI runs them in a threadpool. Keep `ai_chat` async. This goes naturally with the refactor in H4, where `ai_chat` stops calling route functions directly.

### M6. Tests write to the real local database
`backend/tests/test_main.py`: `test_health` and `test_root_serves_static_html` start the app without the `client` fixture, so they create and seed `backend/data/pm.db`. The Playwright tests also add cards and rename columns in the persistent `pm-data` Docker volume.

**Action:** Use the tmp-path fixture for every backend test. For E2E, either accept that tests change real data or point compose at a separate test database file via `PM_DATABASE_PATH`.

## Low / simplification

- **L1.** `get_board` queries `cards` twice and sorts per column in Python. One `SELECT id, column_id, title, details FROM cards WHERE board_id = ? ORDER BY column_id, position` is enough.
- **L2.** `get_connection` connections are never closed (`with sqlite3.connect()` commits but does not close). Use `contextlib.closing` or close explicitly.
- **L3.** Board routes call `get_board()` on one connection, then mutate on another. Validate and mutate on the same connection (see H4).
- **L4.** `main.py` has a dead `else` branch: it serves `static/index.html` only when `static/` does not exist. Remove it.
- **L5.** `/api/ai/test` was a Part 8 connectivity helper. It ships in the app and makes a paid call on every request. Remove it, or keep it for diagnostics and document that choice.
- **L6.** `pyproject.toml` lists `httpx` in both the runtime and dev dependency groups. Drop the dev entry. Pytest warns that Starlette's `TestClient` on `httpx` is deprecated, so follow the recommended replacement when upgrading.
- **L7.** `openrouter.py` repeats the configuration checks, HTTP call and error mapping in `test_connection` and `chat_completion`. Extract one `_post(messages, **extra)` helper.
- **L8.** `database.py` `utc_now` imports `datetime` inside the function. Move the import to the top of the module.
- **L9.** Frontend dead code:
  - `createId` in `lib/kanban.ts` is unused.
  - `initialData` is used only by tests; move it to a test fixture.
  - `cardsById` (`useMemo` returning `board.cards`) is a no-op.
  - The `columnId` argument of `onDeleteCard` is unused.
  - `baseUrl = ""` in `board-api.ts` does nothing.
- **L10.** `board-api.ts` repeats fetch, error-check and parse in every function. One small `request(path, init, errorMessage)` helper would halve the file.
- **L11.** The column title saves on every blur, even when unchanged. Skip the request when the title did not change.
- **L12.** The chat Send button uses the blue primary color. `AGENTS.md` reserves purple (`--secondary-purple`) for submit buttons, which the sign-in and add-card buttons already use.
- **L13.** Chat history is sent unbounded with every request. Trim it to the last N messages to cap token cost.
- **L14.** The whole card is the drag handle, including the edit form, so selecting text in the edit inputs by dragging can start a card drag. Disable the sortable listeners while `isEditing` is true.

## Repository hygiene and docs

- **D1.** `frontend/test-results/.last-run.json` is committed. Add `test-results/` and `playwright-report/` to `frontend/.gitignore` and remove the file from git.
- **D2.** `frontend/AGENTS.md` still describes the in-memory demo ("no persistence, auth or API calls"). Update it to match the current app.
- **D3.** There is no root `README.md`, and `frontend/README.md` is the leftover demo readme. Add a minimal root README (prerequisites, `.env` keys, start/stop scripts, test commands) and delete or trim the frontend one.
- **D4.** `docs/PLAN.md` Part 2 still has "Stop the container using the platform script" unchecked. It was verified on 2026-12-13 with `scripts/stop.ps1`, so tick it.
- **D5.** The Docker image runs as root. That is acceptable locally, but add `USER` if the image is ever deployed.

## Suggested order

1. H1 and H2 (crash and hidden board), each with a regression test.
2. H3 and H4 (AI correctness): validate first, then apply in one transaction, with one shared reorder helper.
3. M2, M3, M4.
4. H5 (multi-user ids), before any work on a second user.
5. Low items and docs as cleanup in a single pass.
