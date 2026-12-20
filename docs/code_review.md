# Code review

Date: 2026-12-19. Scope: whole repository (backend, frontend, Docker, scripts, tests, docs). This supersedes the 2026-12-13 review; the earlier high and medium findings are fixed in the current code.

## Verification

Run for this review:

- Backend: `python -m pytest -q` from `backend/` -> 22 passed.
- Frontend: `npm run lint` -> clean; `npm run test:unit` -> 12 passed.
- Not re-run in this pass: Playwright (needs Docker and the installed Chrome channel), the Docker build, and live OpenRouter calls. The previous review recorded Playwright 13/13 and successful live AI checks.

## Conclusion

The MVP is complete and the code is small, readable, and cleanly layered. SQL is parameterized, React escapes all user and AI text, board mutations are scoped to the user's board, card reordering avoids the `UNIQUE(column_id, position)` collision, and AI action batches apply in one transaction. There are no high-severity defects in the current code.

The issues that remain are: paid AI endpoints that are reachable without authentication, unbounded and client-trusted chat history, frontend state races caused by whole-board responses, and tests that claim more coverage than they provide. The rest is low-priority cleanup and documentation.

## Medium

### M1. AI endpoints are unauthenticated, and one is a paid diagnostic call
`backend/app/routers/ai.py` exposes `/api/ai/chat` and `/api/ai/test` with no credentials. Both call OpenRouter with the project key and always operate on the hardcoded `user` board. Sign-in is only a `sessionStorage` flag (`frontend/src/lib/auth.ts`), and `compose.yaml` publishes `8000:8000` on all host interfaces, so anyone who can reach the port can spend the key. The board API auth gap is a documented MVP limit; the diagnostic endpoint (previously L5) adds avoidable cost exposure.

**Action:** Remove `/api/ai/test` or put it behind an explicit config flag; consider binding compose to `127.0.0.1` for local use. Leave full backend auth as the documented post-MVP item.

### M2. Chat history is client-trusted and unbounded
`backend/app/routers/ai.py` forwards `request.history` to the model with only role and string checks. There is no message-count or content-length cap, so the caller controls token cost, and client-supplied `assistant` messages are treated as real prior turns. In `frontend/src/components/ChatSidebar.tsx`, a failed request leaves the user message in `messages` and clears the input, so a retry duplicates the failed turn in later history. If the server applies actions but the response is lost, the UI shows an error and never reloads the board.

**Action:** Cap history server-side (last N messages, max content length) and decide whether client-supplied assistant turns should be accepted. On chat failure, remove or mark the failed turn and refresh the board (or restore the question to the input).

### M3. Whole-board responses can overwrite newer or in-progress UI state
Every mutation and chat response replaces the entire board in `frontend/src/components/KanbanBoard.tsx` (`mutate`, lines 40-50; `ChatSidebar` calls `setBoard` directly). There is no request ordering or cancellation, so two quick drags, or a drag while chat is in flight, can resolve out of order and an older response wins. The same mechanism can overwrite unsaved column-title keystrokes: `KanbanColumn` updates the local title on every change but only saves on blur, so a concurrent card move or AI response can replace the typed value before it is saved. On the backend, `ai_chat` snapshots the board before the slow model call, so AI actions can be computed against state that changed while the model was thinking.

**Action:** Ignore superseded mutation responses (sequence id or abort), or queue mutations; on chat error or stale context, reload the board. Keep the server behavior as-is unless multi-client use is planned.

### M4. Tests claim more coverage than they provide
- `frontend/src/components/KanbanBoard.test.tsx:86` ("edits a card") asserts the old title after saving because the mocked `editCard` returns `initialData`. It passes even if editing is broken and does not check the `editCard` arguments.
- The same file's rename test only checks the input value, not that the API was called.
- `frontend/src/components/ChatSidebar.test.tsx` covers only the success path; there is no loading or error test despite `docs/PLAN.md` Part 10 claiming them.
- The E2E test "chat renders a response and refreshes board updates" (`frontend/tests/kanban.spec.ts:190`) stubs a response with an action but returns the unchanged board, so the board refresh is not actually verified. There is no E2E multi-card chat test either.
- `backend/tests/test_ai.py` does not cover `openrouter.py` error paths: missing `OPENROUTER_MODEL`, upstream 4xx/5xx, `httpx.HTTPError`, malformed JSON/structured output, or the `chat_completion` configuration checks. PLAN Part 8 lists invalid-model and upstream-failure tests, but none exist.
- `backend/tests/test_app.py:12` asserts the placeholder `backend/static/index.html` contains "Hello world", not the built frontend that Docker serves.
- Board tests do not cover 404s for unknown or mismatched card and column IDs in create, edit, move, and delete (only the cross-user column rename is covered).

**Action:** Assert edited values and mock calls in the unit tests; add chat loading/error tests; make the E2E chat stub return a changed board and assert it renders; add OpenRouter error-path tests with a mocked client; add missing-ID board tests.

## Low / simplification

- **L1. Dead code remains.** `createId` in `frontend/src/lib/kanban.ts` is unused; `initialData` is used only by tests; `cardsById` in `KanbanBoard.tsx:58` is a `useMemo` that returns `board.cards` unchanged; `handleDeleteCard` accepts an unused `columnId`; `baseUrl = ""` in `frontend/src/lib/board-api.ts` does nothing.
- **L2. `board-api.ts` repeats fetch, error-check, and parse in every function.** One small request helper would remove the duplication.
- **L3. Column titles save on every blur, even when unchanged** (`KanbanColumn.tsx:51`). Skip the PATCH when the value matches the saved title; pressing Enter also does not save.
- **L4. Chat Send uses the blue primary color** (`ChatSidebar.tsx:109`), while `AGENTS.md` reserves purple for submit buttons (sign-in and add-card already use purple).
- **L5. Drag listeners cover the edit form.** `KanbanCard.tsx:46-47` spreads `attributes`/`listeners` on the whole card, including the inputs, so selecting text in the edit fields by dragging can start a card drag. Disable sortable listeners while `isEditing` is true.
- **L6. Load failure has no retry.** If the initial `getBoard` fails, the user sees an error and must reload the page (`KanbanBoard.tsx:34`).
- **L7. Mutation errors stay visible until the next success.** `mutate` does not clear `error` when a new attempt starts.
- **L8. `NewCardForm` closes immediately after submit**, so a failed create loses the typed card (`NewCardForm.tsx:18-20`).
- **L9. `openrouter.py` duplicates configuration checks, the HTTP call, and error mapping** between `test_connection` and `chat_completion`. A `_post()` helper would remove it; each call also creates a new `httpx.AsyncClient`, so connections are not pooled.
- **L10. Read route uses `update_board`.** `routers/board.py:14` calls `board.update_board(username)` with no change for a GET; a `get_board` wrapper (or rename) would make the read path clearer.
- **L11. Card query ordering is implicit.** `services/board.py:39` orders by `position` across the board. It works because positions restart per column and are unique within a column, but `ORDER BY column_id, position` states the intent.
- **L12. `boards.updated_at` and `users.updated_at` are never updated** after seeding. Columns and cards update their timestamps; either update the parent board timestamp on changes or drop the unused columns.
- **L13. Docker hygiene.** The image runs as root; `.dockerignore` does not exclude `frontend/out`, `frontend/tsconfig.tsbuildinfo`, or `backend/.venv`/`backend/data`, so stale local output enters the build context; compose has no healthcheck; the start scripts print `http://localhost:8000` even when `PM_PORT` overrides the port.
- **L14. No backend lint or type-check configuration.** The frontend has ESLint; the Python side has neither Ruff nor a type checker configured.

## Repository hygiene and docs

- **D1. `frontend/test-results/.last-run.json` is still tracked.** Add `test-results/` and `playwright-report/` to `frontend/.gitignore` and remove the file from Git.
- **D2. `frontend/AGENTS.md` still describes the in-memory demo** ("no persistence, auth or API calls"). Update it to match the current app and remove the note in `CLAUDE.md` that says it is out of date.
- **D3. There is no root `README.md`**, and `frontend/README.md` is the leftover demo readme. Add a minimal root README (prerequisites, `.env` keys, start/stop scripts, test commands) and delete or trim the frontend one. There is also no `.env.example`.
- **D4. Playwright depends on the installed Chrome channel** (`playwright.config.ts:20`). Document this in the README or switch to Playwright's bundled Chromium for portability.
- **D5. Some PLAN test checkboxes overstate coverage.** Parts 8 and 10 list tests that do not exist (see M4); either add them or correct the plan.

## Suggested order

1. M1 and M2 (remove or gate `/api/ai/test`, bound and sanitize history, fix failed-turn UX).
2. M3 (prevent stale responses from overwriting newer board state).
3. M4 (fix weak tests, add chat/OpenRouter/missing-ID coverage).
4. Low items and docs/hygiene (L1-L14, D1-D5) in one cleanup pass.
