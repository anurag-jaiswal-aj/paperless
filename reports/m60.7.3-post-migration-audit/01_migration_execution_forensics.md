# M60.7.3 — Migration Execution Forensics

- **Attempt 1** (`apply --target-db paperless_staging --confirm-migrate=YES`): Exited `1` at CLI argument parsing (`Usage: node scripts/migrate.js ...`). Did not connect to MongoDB or acquire a lock.
- **Attempt 2** (`migrate --db-name=paperless_staging --confirm-migrate`): Exited `1` at URI validation (`Explicit MIGRATION_MONGO_URI (or --db-uri) and --db-name=<name> are required`). Did not connect to MongoDB or acquire a lock.
- **Attempt 3** (`migrate --db-uri="$MONGO_URI" --db-name=paperless_staging --confirm-migrate`): Exited `0`, applied `000001_baseline_indexes` (`appliedCount: 1`).
