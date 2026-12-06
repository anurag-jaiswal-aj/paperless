# M55.1 Implementation & Changes

## Files Changed
1. **`server/migrations/README.md`**: Replaced non-existent `npm run migrate:up` with `node server/scripts/migrate.js migrate --db-name=<name> --confirm-migrate`.
2. **`docs/operations/self-hosting-runbook.md`**: Added Section 11 (`Managed Index & Schema Migration Operations (M55)`) covering `INDEX_MANAGEMENT_MODE`, `SCHEMA_COMPATIBILITY_MODE`, existing-installation (`legacy` -> `managed`) and fresh-installation procedures, rollback limitations, and read-only/no-auto-migration invariants.
3. **`server/src/server.test.js`**: Imported `connectDB` and added `describe('M55.1: INDEX_MANAGEMENT_MODE wiring in connectDB')` testing unset, `'legacy'`, `'managed'` (`autoIndex: false`), and invalid (`COMPATIBILITY_CONFIGURATION_INVALID` before `mongoose.connect`).

No production code changes were required because `startServer`, `connectDB`, and `checkSchemaCompatibility` wiring was already complete.
