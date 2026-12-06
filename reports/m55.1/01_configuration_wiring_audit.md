# M55.1 Configuration Wiring Audit (Agent A)

## Files Inspected
- `server/src/server.js` (`connectDB` lines 122-147, `startServer` lines 908-1032)
- `server/src/migrations/schemaCompatibilityGate.js` (`resolveIndexManagementMode` lines 46-61, `checkSchemaCompatibility` lines 67-79)
- `server/src/server.test.js`
- `server/src/migrations/schemaCompatibilityGate.test.js`

## Findings
- **Startup wiring**: Already implemented correctly. `startServer` forwards `options.indexManagementMode ?? env.INDEX_MANAGEMENT_MODE` to `connectDB` and `checkSchemaCompatibility`. `connectDB` resolves `indexManagementMode` via `resolveIndexManagementMode` before `mongoose.connect` and sets `autoIndex: false` when `'managed'`.
- **Default & validation**: `resolveIndexManagementMode` defaults to `'legacy'` when unset/empty and throws `MigrationError` (`COMPATIBILITY_CONFIGURATION_INVALID`, `exitCode: 1`) on invalid values.
- **Confirmed gap**: `server/src/server.test.js` had 0 tests exercising `INDEX_MANAGEMENT_MODE` through `connectDB` / `process.env`. Closed in M55.1.
