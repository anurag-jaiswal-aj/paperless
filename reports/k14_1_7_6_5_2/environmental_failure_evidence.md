# Environmental Failure Evidence

- `server/src/services/securityAuditIntegration.test.js` (5 failures): Failed with `Error: expected 201 "Created", got 503 "Service Unavailable"` due to `ReplicaSetRequiredError: observed topology: "Single"` (requires replica-set MongoDB / `MongoMemoryReplSet`).
