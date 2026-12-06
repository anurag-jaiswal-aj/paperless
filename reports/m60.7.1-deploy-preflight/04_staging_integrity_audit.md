# M60.7.1-DEPLOY-PREFLIGHT — Staging Integrity Audit

## Container States (All Stopped at `2026-12-05T18:35:16Z–19Z`)
- `/paperless-server` (`49411d31...`): `Status=exited`, `ExitCode=137`
- `/paperless-mongo-1` (`5a24e6c7...`): `Status=exited`, `ExitCode=0`
- `/paperless-minio-1` (`199c4da4...`): `Status=exited`, `ExitCode=0`
- `/paperless-backup-1` (`abd3f943...`): `Status=exited`, `ExitCode=0`

## Unavailable Checks (Containers Stopped)
- Live `mongosh` counts, `schema_migrations`/`locks`/`checkpoints`, `/api/health/ready`, and `docker exec paperless-backup-1` Gate 4 / M60.6.16 spool inspection are **unavailable** without starting containers.
