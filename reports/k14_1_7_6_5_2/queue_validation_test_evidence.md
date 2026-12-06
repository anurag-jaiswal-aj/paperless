# Queue Validation Test Evidence

- **File:** `server/src/services/uploadAdmissionService.test.js`
- **Coverage:** Default `50`, explicit `50`, `0`, rejection of `51`, `500`, `999999999999999999999`, `-1`, `5.5`, `'10abc'`, `'abc'`, `''`, `'   '`, `null` across both `UPLOAD_ADMISSION_MAX_QUEUE_SIZE` and `options.maxQueue`.
- **Result:** Passed (included in 434/435 parallel run).
