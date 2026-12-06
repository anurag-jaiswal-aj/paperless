# M50 — Phased Implementation Roadmap

1. **Phase 1 (M51): Migration Framework Foundation & History (`schema_migrations`)** — Implement migration runner CLI, `schema_migrations` model, SHA-256 checksum verification, and unit + `MongoMemoryReplSet` tests (local/isolated, no infra auth required).
2. **Phase 2 (M52): Concurrency, Failure Recovery & Startup Gate** — Add atomic migration claiming, `RUNNING`/`FAILED` fail-closed detection, and `server.js` startup compatibility gate.
3. **Phase 3 (M53): Index Management & Schema Compatibility** — Gate index builds through migrations, evaluate `autoIndex: false`, and document expand-and-contract guidelines.
4. **Phase 4 (M54): Deployment & Backup/Restore Integration** — Integrate migration CLI into Compose/upgrade runbook and test restore-then-migrate workflow.
