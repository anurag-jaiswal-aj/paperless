# Primary Compose Effective Configuration (`docker-compose.yml`)

- **Validation:** `docker compose -f docker-compose.yml config --quiet` -> Exit Code `0`.
- **Effective `server` Settings:** `1024M`/`1024m` memory limit, `256M` reservation, `read_only: true`, `/tmp:mode=1777,size=768M`, `NODE_OPTIONS=--max-old-space-size=256`, `UPLOAD_ADMISSION_MAX_CONCURRENT=10`, `UPLOAD_ADMISSION_MAX_QUEUE_SIZE=50`, `UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS=30000`.
