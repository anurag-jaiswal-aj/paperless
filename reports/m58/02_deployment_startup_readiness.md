# M58 — Deployment & Startup Readiness Audit (Agent B)

## Files Inspected
- `server/src/server.js` (lines 122–147, 960–1278)
- `server/src/migrations/schemaCompatibilityGate.js` (lines 32–213)
- `server/scripts/migrate.js`
- `docker-compose.yml` (lines 91–97)
- `docs/operations/self-hosting-runbook.md` (lines 285–354)

## Findings
1. **Startup Gate Ordering (`server.js:960-1278`)**: `checkSchemaCompatibility` runs at Step 2a-bis (`L1002-1032`) after `connectDB` and `acquireInstanceLease`, and **before** `initializeQuiescence`, `recoverAbandonedFormDeletions`, worker pools, `reconciliationScheduler`, and `app.listen`.
2. **Isolation**: Startup never executes or resumes migrations; `checkSchemaCompatibility` is strictly read-only.
3. **Single-Instance Model**: `docker-compose.yml:95-97` (`replicas: 1`) and `server.js:974-1000` (`acquireInstanceLease`) enforce single-instance execution; rolling deployments are unsupported by design.
4. **Managed Index Mode (`server.js:135-144`, `schemaCompatibilityGate.js:74-79`)**: `INDEX_MANAGEMENT_MODE=managed` sets `autoIndex: false` (leaving `autoCreate` unchanged) and forces `SCHEMA_COMPATIBILITY_MODE=enforce`.
5. **Config Fail-Closed**: Invalid `INDEX_MANAGEMENT_MODE` or `SCHEMA_COMPATIBILITY_MODE` throws `COMPATIBILITY_CONFIGURATION_INVALID` (`exitCode: 1`) before DB connection or HTTP listen.
