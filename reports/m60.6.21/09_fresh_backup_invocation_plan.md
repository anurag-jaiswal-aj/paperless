# M60.6.21 — Fresh Backup Invocation Plan

Blocked until `paperless-backup-1` is rebuilt and recreated with:
```sh
docker compose --env-file .env.staging up -d --no-deps --build backup
```
This affects only `backup`; `server`, `mongo`, `minio`, `client`, and all persistent volumes remain untouched.
