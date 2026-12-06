# M60.0 — Migration & Managed-Index Readiness (Agent B)

- **Required Env Vars**: `MIGRATION_MONGO_URI` (or `--db-uri`) for `migrate.js`; `MONGO_URI` and `INDEX_MANAGEMENT_MODE=managed` for `server`.
- **Exact Commands**:
  - `node server/scripts/migrate.js status --db-name=<name>`
  - `node server/scripts/migrate.js plan --db-name=<name>`
  - `node server/scripts/migrate.js migrate --db-name=<name> --confirm-migrate`
- **Quiescence**: `server` must be stopped before running `migrate.js migrate`.
- **Verification**: `migrate.js migrate` exits `0`, `status`/`plan` show `000001_baseline_indexes` `applied` (`blocked: false`), and `server` starts with `INDEX_MANAGEMENT_MODE=managed` passing `checkSchemaCompatibility` (`COMPATIBLE`, `enforce`).
