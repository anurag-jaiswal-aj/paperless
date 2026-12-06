# M52 — Startup Integration & Failure Handling

- Integrated `checkSchemaCompatibility` into [server.js](file:///Users/anurag/Developer/paperless/server/src/server.js) (`2a-bis`, lines 991–1019) after `connectDB` and `acquireInstanceLease`, and **before** `initializeQuiescence`, background workers, and `app.listen`.
- On failure, logs `FATAL: Schema compatibility gate failed` and exits (`exitFn(1)` / `throw compatErr`) before HTTP listening or background work begins.
- **Startup/Migration Race:** The gate is read-only and does not hold a deployment-wide lock; operators must stop/isolate `server` instances before running `migrate.js migrate`.
