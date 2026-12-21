# Project implementation plan

## Part 1: Plan

- [x] Review the existing frontend, project instructions, and repository structure.
- [x] Document the existing frontend architecture in `frontend/AGENTS.md`.
- [x] Break the remaining work into implementation, test, and success criteria checklists.
- [x] Review this plan with the user and obtain approval before implementation.

**Tests**
- No application changes in this part.
- Confirm the plan documents each remaining part and every user approval gate.

**Success criteria**
- `docs/PLAN.md` contains a detailed plan for Parts 1-10.
- `frontend/AGENTS.md` describes the current frontend.
- The user approves this plan before Part 2 starts.

---

## Part 2: Docker and backend scaffolding

- [x] Create a minimal FastAPI backend package.
- [x] Add a `/api/health` endpoint that returns a successful JSON response.
- [x] Configure the backend to serve static files from the built frontend directory.
- [x] Add a minimal Docker image using `uv` for Python dependencies.
- [x] Add Docker Compose configuration for local startup.
- [x] Add start and stop scripts for Windows/PowerShell, macOS/Linux shell, and Linux shell.
- [x] Keep secrets in the project-root `.env` and out of source control.

**Tests**
- [x] Add a FastAPI health-endpoint test.
- [x] Build the Docker image.
- [x] Start the local server and call both `/api/health` and `/`.
- [x] Stop the container using the platform script.

**Success criteria**
- The app starts locally through Docker.
- `/` serves a working HTML response.
- `/api/health` returns success.
- Start and stop scripts work on their targeted platforms.

---

## Part 3: Static frontend integration

- [x] Configure Next.js for static export.
- [x] Confirm static assets and routes are compatible with FastAPI serving.
- [x] Build the frontend and copy the exported site into the backend static-assets location.
- [x] Serve the exported demo Kanban board at `/`.
- [x] Preserve the existing five-column layout and color scheme.

**Tests**
- [x] Run frontend unit tests.
- [x] Run the existing Playwright board tests against the Docker-served app.
- [x] Build the Docker image and verify `/` from a browser and HTTP client.

**Success criteria**
- The demo board is visible at `/` in the container.
- Board rendering, card creation, deletion, renaming, and dragging continue to work.
- Unit and Playwright suites pass.

---

## Part 4: Sign-in experience

- [x] Add a sign-in page or sign-in gate for unauthenticated users.
- [x] Use the MVP credentials `user` / `password`.
- [x] Show the Kanban board only after successful sign-in.
- [x] Add sign-out behavior and clear the session.
- [x] Prepare the backend/session boundary for future multiple-user support without extra MVP features.

**Tests**
- [x] Test the unauthenticated redirect or board gate.
- [x] Test valid credentials.
- [x] Test invalid credentials.
- [x] Test logout and subsequent access protection.

**Success criteria**
- An anonymous request cannot view the board in the UI. Known MVP limit: sign-in is client-side only and the `/api` routes are unauthenticated (see docs/code_review.md, M1).
- `user` / `password` signs in successfully.
- Invalid credentials remain on the sign-in experience.
- Sign-out removes access and permits a clean re-login.

---

## Part 5: Database modeling

- [x] Define users, one board per user, fixed board columns, and cards.
- [x] Allow columns to be renamed while retaining fixed column roles for the MVP.
- [x] Save the proposed JSON schema in `docs/` and document the SQLite approach.
- [x] Include identifiers, titles, ordering, timestamps, and user relationships needed by the MVP.
- [x] Obtain explicit user approval before implementing the schema.

**Tests**
- Validate the JSON schema against representative board data.
- Review migration-free SQLite initialization behavior from a missing database file.

**Success criteria**
- The schema supports multiple future users and one board per user.
- The schema represents card placement and order unambiguously.
- The user approves the documented database model.

---

## Part 6: Backend Kanban APIs

- [x] Create SQLite tables and initialize a missing database automatically.
- [x] Implement API routes to read a user's board.
- [x] Implement routes or endpoints for column renames.
- [x] Implement routes or endpoints for card creation, editing, deletion, and movement.
- [x] Keep MVP authentication limited to the hardcoded user.

**Tests**
- [x] Test database creation when no database exists.
- [x] Test board reads for the demo user.
- [x] Test every board mutation and invalid identifiers.
- [x] Test column and card ordering.
- [x] Test API behavior independently of the frontend.

**Success criteria**
- A missing SQLite database is created safely.
- The demo user's board is readable and editable through FastAPI.
- Mutations reject invalid inputs and preserve board consistency.
- Backend unit tests pass.

---

## Part 7: Frontend and backend integration

- [x] Replace demo in-memory board state with API-loaded board state.
- [x] Persist renames and card operations through backend routes.
- [x] Add loading and error states only where required for reliable UX.
- [x] Refresh board state after successful mutations.
- [x] Keep drag/drop behavior and the existing visual design.

**Tests**
- [x] Unit test API state transitions and UI refresh behavior.
- [x] Integration test frontend calls against FastAPI.
- [x] End-to-end test sign-in, load, rename, add, edit, move, delete, logout, and reload.
- [x] Verify data persists after a browser reload and container restart.

**Success criteria**
- The board is fully persistent.
- Frontend interactions update SQLite.
- Reloading does not lose changes.
- Frontend, backend, unit, integration, and Playwright tests pass.

---

## Part 8: OpenRouter connectivity

- [x] Add OpenRouter configuration from the project-root `.env`.
- [x] Configure the model through `OPENROUTER_MODEL`.
- [x] Add a small backend AI endpoint or test-only helper for connectivity.
- [x] Test connectivity with a simple `2+2` prompt.
- [x] Surface configuration and upstream errors clearly.

**Tests**
- [x] Test missing API-key configuration.
- [x] Test a successful mocked OpenRouter response.
- [x] Test a live `2+2` call with the valid key.
- [x] Test invalid model and upstream failures.

**Success criteria**
- The backend can make an OpenRouter chat completion call.
- A live response to `2+2` is received when credentials are valid.
- Credential and upstream errors are visible and actionable.

---

## Part 9: Board-aware structured AI updates

- [x] Send the current board JSON, user question, and conversation history with every AI chat request.
- [x] Request a structured response containing a text reply and optional board updates.
- [x] Validate and apply only supported card and column operations.
- [x] Persist accepted updates through the same backend board mutations.
- [x] Keep conversation history scoped to the signed-in user and current MVP session.

**Tests**
- [x] Test structured-output parsing.
- [x] Test create, edit, move, and multi-card update actions.
- [x] Test ignored or invalid board operations.
- [x] Test conversation history and current board context.
- [x] Test AI responses that contain no board update.

**Success criteria**
- [x] The AI always receives the current board and conversation context.
- [x] The structured response is validated before database changes.
- [x] Board mutations are persisted and returned consistently.
- [x] Invalid or unsupported updates do not corrupt the board.

---

## Part 10: AI chat sidebar

- [x] Add a sidebar chat widget matching the existing color scheme.
- [x] Support user messages and assistant responses.
- [x] Display loading and error states.
- [x] Refresh or update the Kanban board automatically when the AI returns board changes.
- [x] Keep the sidebar usable alongside drag/drop and card editing.

**Tests**
- [x] Test message submission and response rendering.
- [x] Test sidebar errors and loading states.
- [x] Test an AI board update followed by a frontend board refresh.
- [x] Test multi-card updates from chat.
- [x] Run desktop Playwright flows for chat and board interaction.

**Success criteria**
- [x] The user can hold a full chat conversation in the sidebar.
- [x] The AI can create, edit, move, or delete cards only through validated structured actions.
- [x] The board refreshes automatically after accepted AI updates.
- [x] End-to-end tests pass in the Docker app.

---

## Part 11: Accounts and multiple boards

- [x] Real accounts: register, sign in/out, change password, delete account (scrypt hashes, server-side sessions).
- [x] All board and chat routes require a session and check board ownership.
- [x] Many boards per user: list, create, switch, rename, delete.
- [x] Migrate existing v1 databases in place (schema versioning with `PRAGMA user_version`).
- [x] Frontend: sign-in/registration, board menu in the header, account dialog.

**Tests**
- [x] Backend: auth flows, session expiry and logout, user isolation on every board route, board CRUD, migration from a v1 database.
- [x] Frontend unit: session store, API client, sign-in/registration, workspace and board menu, account dialog.
- [x] E2E: each test uses its own account; registration, password change, account deletion, board management, cross-user isolation.
