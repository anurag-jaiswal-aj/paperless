# M53 — Index Migration Architecture Options

| Option | Summary | Pros / Cons | Verdict |
|---|---|---|---|
| **Option A: Extend `migrationRunner.js`** | Support `requiresTransaction: false` index migrations with `createIndex` / `dropIndex` idempotency and pre-flight drift checks. | Reuses M51 `schema_migrations` history, SHA-256 checksums, `schema_migration_locks`, and M52 startup gate. | **RECOMMENDED** |
| **Option B: Dedicated index runner** | Separate runner sharing history/locks. | Unnecessary duplication of M51 CLI and runner logic. | Not needed |
| **Option C: Separate deployment stage** | Separate pre-rollout index stage. | Operational complexity for self-hosted Docker Compose users. | Not needed |
