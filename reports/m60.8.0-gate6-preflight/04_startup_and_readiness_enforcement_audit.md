# M60.8.0 — Startup and Readiness Enforcement Audit

- `checkSchemaCompatibility()` runs before HTTP listen; `/api/health/ready` returns `HTTP 200` once startup succeeds.
- In `enforce` mode, incompatible schema states abort startup before `/api/health/ready` becomes reachable.
