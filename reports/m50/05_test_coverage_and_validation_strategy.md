# M50 — Test Coverage & Validation Strategy

- **Unit Tests (Mocked):** Migration runner ordering, checksum mismatch detection, `FAILED` state fail-closed behavior, and startup version-gate rejection.
- **Replica-Set Integration Tests (`MongoMemoryReplSet` via `replSetHelper.js`):** Atomic migration claiming, concurrent runner contention, interrupted `RUNNING` state detection, and old-schema-to-new-schema data preservation.
- **Backup/Restore + Migration Tests:** Restore synthetic pre-upgrade dump via `restore.mjs` and run forward migrations.
- **Explicit Distinction:** Mocked tests cannot prove MongoDB unique-index or transaction semantics; `MongoMemoryReplSet` integration tests are required.
