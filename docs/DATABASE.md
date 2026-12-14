# SQLite database approach

## Storage

The application will create `backend/data/pm.db` automatically when the backend starts. SQLite foreign-key enforcement will be enabled for each database connection.

The database file and local data directory will remain outside source control. The MVP does not require migrations or an ORM.

## Tables

- `users` stores unique future-user identities.
- `boards` stores one board per user.
- `columns` stores the five fixed MVP column roles and their editable display titles.
- `cards` stores card content, column placement, and position within the column.

The detailed proposed structure is in [database-schema.json](./database-schema.json).

## MVP behavior

- The hardcoded `user` account maps to a seeded `users` row.
- The `user` row owns exactly one `boards` row.
- Columns keep stable `role` values but allow `title` updates.
- Card movement updates `column_id` and both source and target positions.
- Card and column positions are integer values starting at zero.
- Timestamps are UTC ISO-8601 strings.
- Column and card IDs are generated per board (`col-<uuid>`, `card-<uuid>`), so every user's seeded board has its own IDs. Code refers to fixed columns by `role`, never by a literal ID.
- Reordering (move, delete) rewrites a column's positions with `place_cards` in `backend/app/services/board.py`: cards first move to unique negative positions, then to 0..n-1, so `UNIQUE(column_id, position)` is never violated mid-update.

## Initialization

The backend creates the tables and seeds the demo user, board, five columns and demo cards when the database does not exist or those rows are missing (`seed_demo_board(connection, username)`).

Each API request runs in one SQLite transaction (`transaction()` in `backend/app/database.py`), and a batch of AI actions runs in a single transaction, so a failure rolls back the whole change.
