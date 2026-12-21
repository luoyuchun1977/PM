# SQLite database approach

## Storage

The backend creates `backend/data/pm.db` (or `PM_DATABASE_PATH`; in Docker the `pm-data` volume at `/app/data`) when it starts. Foreign-key enforcement is on for every request connection. There is no ORM.

## Tables

- `users`: accounts. `username` is unique (also checked case-insensitively on register and login); `password_hash` is `scrypt$<salt hex>$<hash hex>`.
- `sessions`: one row per signed-in browser. Only the SHA-256 of the bearer token is stored; rows expire after 30 days.
- `boards`: any number per user.
- `columns`: the five fixed column roles per board, with editable display titles.
- `cards`: card content, column placement and position within the column.

Deleting a user cascades to their sessions, boards, columns and cards. The generated structure is in [database-schema.json](./database-schema.json).

## Schema versions and migration

`PRAGMA user_version` holds the schema version (`SCHEMA_VERSION` in `backend/app/database.py`). On startup `migrate()` upgrades older databases in place, then creates any missing tables:

- v1 (the single-board MVP, `user_version` 0): adds `users.password_hash` and rebuilds `boards` without `UNIQUE(user_id)`. The rebuild runs with foreign keys off so dropping the old table does not cascade-delete columns and cards. `backend/tests/test_migration.py` covers it.

To change the schema: bump `SCHEMA_VERSION`, add a migration step for the previous version, update `SCHEMA` for new databases, and add a migration test.

## Behavior

- The demo account `user` / `password` is seeded with a "Kanban Studio" board of demo cards. A user migrated from v1 gets that password set.
- Registering creates the user plus a "My first board" with demo cards. New boards created later have the five columns and no cards.
- Columns keep stable `role` values but allow `title` updates.
- Card movement updates `column_id` and both source and target positions. Positions are integers from zero.
- Timestamps are UTC ISO-8601 strings.
- Board IDs are UUIDs. Column and card IDs are generated per board (`col-<uuid>`, `card-<uuid>`). Code refers to fixed columns by `role`, never by a literal ID.
- Every board route checks that the board belongs to the signed-in user and returns 404 otherwise, so other users' board IDs are not revealed.
- Reordering (move, delete) rewrites a column's positions with `place_cards` in `backend/app/services/board.py`: cards first move to unique negative positions, then to 0..n-1, so `UNIQUE(column_id, position)` is never violated mid-update.

Each API request runs in one SQLite transaction (`transaction()` in `backend/app/database.py`), and a batch of AI actions runs in a single transaction, so a failure rolls back the whole change.
