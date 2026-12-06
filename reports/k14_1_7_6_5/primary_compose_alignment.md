# Primary Compose Alignment (`docker-compose.yml`)

- **File:** `docker-compose.yml` (`services.server`)
- **Memory Limit:** `deploy.resources.limits.memory: 1024M` and `mem_limit: 1024m`
- **Memory Reservation:** `deploy.resources.reservations.memory: 256M`
- **Tmpfs:** `/tmp:mode=1777,size=768M` with `read_only: true`
- **Node.js Old-Space:** `NODE_OPTIONS=--max-old-space-size=256`
- **Upload Admission Env:** `UPLOAD_ADMISSION_MAX_CONCURRENT=${UPLOAD_ADMISSION_MAX_CONCURRENT:-10}`, `UPLOAD_ADMISSION_MAX_QUEUE_SIZE=${UPLOAD_ADMISSION_MAX_QUEUE_SIZE:-50}`, `UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS=${UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS:-30000}`
- **Status:** Verified aligned; no changes required.
