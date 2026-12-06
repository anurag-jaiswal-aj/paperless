# Staging Compose Effective Configuration (`docker-compose.staging.yml`)

- **Validation:** `docker compose -f docker-compose.staging.yml config --quiet` -> Exit Code `0`.
- **Effective `server` Settings:** Aligned with primary (`1024M`/`1024m` memory limit, `256M` reservation, `read_only: true`, `/tmp:mode=1777,size=768M`, `NODE_OPTIONS=--max-old-space-size=256`, `UPLOAD_ADMISSION_*` defaults `10`, `50`, `30000`).
- **Note:** `user`, `security_opt`, and `cap_drop` remain omitted on `server` in staging.
