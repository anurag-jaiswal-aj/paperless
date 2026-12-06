# Queue Configuration Trace

- **Env Var:** `UPLOAD_ADMISSION_MAX_QUEUE_SIZE` (`docker-compose.yml:147`, `docker-compose.staging.yml:130`, default `50`).
- **Parser:** `parseStrictBoundedInt` (`uploadAdmissionService.js:158-189`).
- **Constructor:** `this.maxQueue` (`lines 209-218`).
- **Runtime:** `acquire()` enforces `this.queuedWaiters >= this.maxQueue` (`lines 286-289`), rejecting excess with `AdmissionQueueFullError` (HTTP 429).
