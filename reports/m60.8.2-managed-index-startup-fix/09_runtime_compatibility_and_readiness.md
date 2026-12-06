# M60.8.2 — Runtime Compatibility and Readiness

- Effective env: `INDEX_MANAGEMENT_MODE=managed`, `SCHEMA_COMPATIBILITY_MODE=enforce`.
- Startup logs:
  - `✅ MongoDB Connected: mongo (topology=ReplicaSetWithPrimary, replicaSet=rs0)`
  - `Schema compatibility gate: COMPATIBLE` (`status: COMPATIBLE`, `mode: enforce`, `appliedCount: 1`)
  - `Server running in production mode on port 5000`
- Readiness: `200 {"success":true,"status":"ready","database":"connected","storage":"connected","timestamp":"2026-12-06T05:14:01.924Z"}`.
