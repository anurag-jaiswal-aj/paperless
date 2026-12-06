# M57 — Verification Hook (`verify()`)

- `migrationRegistry.js` validates `typeof def.verify === 'function'` when provided.
- `runMigrations` and `resumeMigration` in `migrationRunner.js` await `m.verify({ db: connection.db, mongoose, session: null })` after `m.up(...)` and **before** `SchemaMigration.updateOne(..., { status: 'applied' })`.
- If `verify()` throws, the migration is marked `status: 'failed'` with `error: err?.message`, the singleton lock is released in `finally`, and `EXECUTION_FAILED` is thrown.
- `status` and `plan` remain strictly read-only.
