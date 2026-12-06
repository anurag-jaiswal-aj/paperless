# M60.6.15 — Secret Configuration Audit

- `docker-compose.staging.yml` forwards `BACKUP_INTERNAL_TOKEN=${BACKUP_INTERNAL_TOKEN:-}` only to `server` and `backup`.
- `.env.staging` (`0600`) did not previously contain `BACKUP_INTERNAL_TOKEN`.
- No Compose or source-code edits were required.
