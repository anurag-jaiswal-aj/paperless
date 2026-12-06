# M33 Compose Runtime Contract Audit

## Scope
- `docker-compose.yml` (`backup` service)
- `docs/operations/self-hosting-runbook.md`

## Findings
1. **Read-only root filesystem & UID/GID:**
   - `docker-compose.yml` already configures `backup` with `user: "10001:10001"`, `read_only: true`, `cap_drop: [ALL]`, and `security_opt: [no-new-privileges:true]`.
2. **Temporary & persistent storage:**
   - `tmpfs` is mounted at `/tmp:mode=1777,size=128M`.
   - `backup_spool` volume is mounted at `/backup/spool` with `BACKUP_DIR=/backup/spool`.
3. **Missing `MC_CONFIG_DIR`:**
   - `MC_CONFIG_DIR` was not set in `backup.environment` in `docker-compose.yml` and was not documented in `docs/operations/self-hosting-runbook.md`.
   - Without `MC_CONFIG_DIR` pointing to a writable `tmpfs`-backed path (e.g., `/tmp/mc-config`), `mc` defaults to `$HOME/.mc` on the read-only root filesystem.
4. **Documentation gap:**
   - `docs/operations/self-hosting-runbook.md` lacked an explicit breakdown separating persistent backup artifact storage (`backup_spool`), temporary working storage (`/tmp` `tmpfs`), `MC_CONFIG_DIR`, and restore target data (`mongo_data` and `minio_data`).
