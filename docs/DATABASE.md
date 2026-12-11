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

## Initialization

For the MVP, the backend will create tables and seed the demo user, board, five columns, and existing demo cards if the database does not exist or those rows are missing.

Data mutations should use SQLite transactions so card moves and API updates cannot leave partial state.
