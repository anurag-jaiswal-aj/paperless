# M63 — Controlled Release Runbook

1. **Pre-Release:** Verify CI, set `WEBHOOK_ENCRYPTION_KEY` (>=32 chars) in production env, and take coordinated pre-migration backup (`backup.mjs`).
2. **Migration:** Run `node scripts/migrate.js migrate --db-uri="$MONGO_URI" --db-name=<prod_db> --confirm-migrate` from `server/`.
3. **Deploy & Verify:** Start `server` + `client`, verify `GET /api/ready` returns `200`, and run smoke tests (login, workspace switch, form create/publish, public submit, webhook test).
4. **Rollback:** Stop `server`, roll back binary (or restore pre-migration backup via `restore.mjs --confirm-restore=YES`), and verify `/api/ready`.
