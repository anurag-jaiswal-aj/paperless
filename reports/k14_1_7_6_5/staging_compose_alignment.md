# Staging Compose Alignment (`docker-compose.staging.yml`)

- **File:** `docker-compose.staging.yml` (`services.server`)
- **Changes Applied:**
  - Added `resources.limits.memory: 1024M` and `resources.reservations.memory: 256M` under `deploy`
  - Added `mem_limit: 1024m`
  - Added `read_only: true` and `tmpfs: - /tmp:mode=1777,size=768M`
  - Added `NODE_OPTIONS=--max-old-space-size=256`
  - Added `UPLOAD_ADMISSION_MAX_CONCURRENT=${UPLOAD_ADMISSION_MAX_CONCURRENT:-10}`, `UPLOAD_ADMISSION_MAX_QUEUE_SIZE=${UPLOAD_ADMISSION_MAX_QUEUE_SIZE:-50}`, `UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS=${UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS:-30000}`
- **Preserved:** Service names, networks (`staging-frontend-network`, `staging-backend-network`), `depends_on`, `mongo` and `minio` settings.
