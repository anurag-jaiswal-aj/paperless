# M55 Startup Gate & `connectDB` Integration

- `connectDB` (`server/src/server.js`) resolves `indexManagementMode` via `resolveIndexManagementMode` and sets `connectionOptions.autoIndex = false` only when `indexManagementMode === 'managed'`.
- `startServer` (`server/src/server.js`) forwards `options.indexManagementMode ?? process.env.INDEX_MANAGEMENT_MODE` to `connectDB` and `checkSchemaCompatibility`.
- `checkSchemaCompatibility` (`server/src/migrations/schemaCompatibilityGate.js`) overrides `mode` to `COMPATIBILITY_MODES.ENFORCE` when `indexManagementMode === 'managed'`, ensuring fail-closed startup if `schema_migrations` is absent or `000001_baseline_indexes` is pending.
- `autoCreate` is not modified.
