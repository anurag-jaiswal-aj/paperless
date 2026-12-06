# M55 `INDEX_MANAGEMENT_MODE` Contract

## Configuration Values
- `INDEX_MANAGEMENT_MODE=legacy` (default when unset, `null`, empty, or whitespace):
  - `autoIndex` uses Mongoose default (`true`).
  - `SCHEMA_COMPATIBILITY_MODE` behaves as configured (`legacy` or `enforce`).
- `INDEX_MANAGEMENT_MODE=managed`:
  - `connectDB` sets `autoIndex: false`.
  - `checkSchemaCompatibility` forces `mode = 'enforce'` regardless of `SCHEMA_COMPATIBILITY_MODE`.
  - Requires `000001_baseline_indexes` (and all discovered migrations) to be applied and checksum-valid in `schema_migrations`.
- Any other value:
  - `resolveIndexManagementMode` throws `MigrationError` with `code: 'COMPATIBILITY_CONFIGURATION_INVALID'` and `exitCode: 1`.
