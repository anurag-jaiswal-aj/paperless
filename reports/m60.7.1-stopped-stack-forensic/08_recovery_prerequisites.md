# M60.7.1-STOPPED-STACK-FORENSIC — Recovery Prerequisites

- Staging recovery is **safe**: `mongo`, `minio`, and `backup` shut down cleanly (`ExitCode=0`) and all persistent volumes are intact.
- Next authorized operation: start `mongo`, `minio`, `client`, `backup` (`docker compose --env-file .env.staging up -d mongo minio client backup`), then rebuild/recreate `server` with `--no-deps`.
