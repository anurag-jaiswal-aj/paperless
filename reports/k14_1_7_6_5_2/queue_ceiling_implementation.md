# Queue Ceiling Implementation

- **Source:** `server/src/services/uploadAdmissionService.js:127-129, 209-218`
- **Change:** Set `UPLOAD_ADMISSION_BOUNDS.MAX_QUEUE = 50` (matching `DEFAULT_QUEUE = 50`) and switched `UPLOAD_ADMISSION_MAX_QUEUE_SIZE` and `options.maxQueue` to `parseStrictBoundedInt`.
- **Behavior:** Values `> 50`, `< 0`, `null`, empty, whitespace, fractional, or non-integer fail fast at initialization.
