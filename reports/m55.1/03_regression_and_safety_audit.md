# M55.1 Regression & Safety Audit (Agent C)

## Files Inspected
- `server/src/server.js`
- `server/src/migrations/schemaCompatibilityGate.js`
- `server/src/migrations/schemaCompatibilityGate.test.js`
- `server/src/migrations/indexMigration.test.js`

## Findings
- **Legacy behavior**: Unchanged (`resolveIndexManagementMode` and `resolveCompatibilityMode` default to `'legacy'`; `autoIndex: false` is only set when `'managed'`).
- **Managed mode**: Forces `SCHEMA_COMPATIBILITY_MODE=enforce` and blocks startup if `schema_migrations` is absent or `000001_baseline_indexes` is pending.
- **Blocking states**: Locked (`MIGRATION_LOCKED`), interrupted (`MIGRATION_RUNNING`), failed (`MIGRATION_FAILED`), checksum mismatch (`CHECKSUM_MISMATCH`), unknown (`UNKNOWN_MIGRATION`), and pending (`MIGRATION_REQUIRED`) all block startup.
- **No startup migration/index creation**: `server.js` never imports or invokes `runMigrations` or `ensureCollectionIndex`.
