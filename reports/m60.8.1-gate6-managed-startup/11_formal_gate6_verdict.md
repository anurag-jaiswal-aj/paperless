# M60.8.1 — Formal Gate 6 Verdict

**M60.8.1 — BLOCKED** (Gate 6 NOT closed; Phase G recovery completed)

- **Root Cause of Gate 6 Failure**: Setting `INDEX_MANAGEMENT_MODE=managed` caused `connectDB()` (`server/src/server.js:147`) to pass `indexManagementMode` into `mongoose.connect(uri, options)`, failing with `MongoParseError: option indexmanagementmode is not supported`.
- **Recovery Executed**: Restored `.env.staging` (`0600`) to its pre-change state (unsetting `INDEX_MANAGEMENT_MODE` and `SCHEMA_COMPATIBILITY_MODE`) and recreated only `paperless-server-staging` with `docker compose -f docker-compose.staging.yml --env-file .env.staging up -d --no-deps server`.
- **Preservation**: `paperless-mongo-1`, `paperless-minio-1`, `paperless-backup-1`, `paperless_staging` (`000001_baseline_indexes` applied, `1/1/3/1`), Gate 4 backup, `PROJECT_CONTEXT_HANDOVER.md` (`38ede7a9...`), and `git diff --check` (`0`) are intact.
- **Next Recommended Milestone**: Fix `connectDB()` in `server/src/server.js` so `indexManagementMode` is not passed to `mongoose.connect()`, rebuild `server`, and re-run Gate 6.
