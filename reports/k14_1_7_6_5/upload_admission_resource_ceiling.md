# Upload Admission Resource Ceiling

- **Source File:** `server/src/services/uploadAdmissionService.js`
- **Lines:** 123–199
- **Enforced Policy:** `MIN_ACTIVE = 1`, `MAX_ACTIVE = 10`, `DEFAULT_ACTIVE = 10`.
- **Tmpfs Alignment:** $10\text{ active} \times 10\text{ files} \times 5\text{ MiB} = 500\text{ MiB} \le 768\text{ MiB}$ tmpfs ($268\text{ MiB}$ headroom).
- **Override Behavior:** Any `UPLOAD_ADMISSION_MAX_CONCURRENT` outside `[1, 10]` or non-integer throws an Error at startup, preventing silent clamping or budget invalidation.
