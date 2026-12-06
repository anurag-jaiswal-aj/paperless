# Effective Compose Validation

- **Commands:**
  - `docker compose -f docker-compose.yml config --quiet` -> Exit Code `0`
  - `docker compose -f docker-compose.staging.yml config --quiet` -> Exit Code `0`
- **Effective Values Verified:** Both primary and staging `server` services resolve `mem_limit: 1024m`, `1024M` limit, `256M` reservation, `/tmp:mode=1777,size=768M`, `read_only: true`, `NODE_OPTIONS=--max-old-space-size=256`, and `UPLOAD_ADMISSION_*` defaults (`10`, `50`, `30000`).
