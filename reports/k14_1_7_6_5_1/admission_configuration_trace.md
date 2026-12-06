# Admission Configuration Trace

- **Env Var:** `UPLOAD_ADMISSION_MAX_CONCURRENT` (`docker-compose.yml:146`, `docker-compose.staging.yml:129`, default `10`).
- **Loader & Parser:** `server/src/services/uploadAdmissionService.js:158-207` (`parseStrictBoundedInt`).
- **Bounds:** `MIN_ACTIVE = 1`, `MAX_ACTIVE = 10`, `DEFAULT_ACTIVE = 10` (`lines 124-126`).
- **Runtime:** Singleton instantiated once at module load (`line 566`); `acquire()` enforces `activePermits < maxActive` (`line 275`). No runtime mutation API exists.
