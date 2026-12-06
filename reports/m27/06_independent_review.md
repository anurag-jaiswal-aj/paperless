# M27 Independent Review

Conducted by **Agent D** (read-only):
- **Backup/Restore Safety & Invariants:** Confirmed `backup.mjs` checks `/api/health/ready`, acquires quiescence, runs `mongodump` + `mc mirror`, writes secret-free SHA-256 `manifest.json`, refuses overwrite, and releases quiescence in `finally`. Confirmed `restore.mjs` requires `--confirm-restore=YES`, verifies SHA-256 checksums, and redacts credentials.
- **Secret Hardening:** Confirmed `docker-compose.yml` and `.env.example` contain no predictable default fallbacks and `docker-compose.yml` enforces `:?` required interpolation.
- **Documentation & Tests:** Confirmed `README.md` and `docs/operations/self-hosting-runbook.md` are accurate, and `backupTooling.test.js` (9/9) + `configHardening.test.js` (3/3) use mocked adapters/static checks only.
- **Verdict:** **PASS**.
