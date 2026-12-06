# M63 — Database, Schema and Migration Readiness

- **Migrations:** `000001_baseline_indexes.mjs` and `000002_workspace_foundation.mjs` (`phase: 'expand'`, `backwardCompatible: true`, `resumable: true`).
- **CLI:** `node scripts/migrate.js migrate --db-uri="$MONGO_URI" --db-name=<name> --confirm-migrate` (from `server/`).
- **Managed Mode:** `INDEX_MANAGEMENT_MODE=managed` forces `SCHEMA_COMPATIBILITY_MODE=enforce`; both migrations must be applied before server startup.
