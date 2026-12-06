# Agent A — Admission Configuration and Resource-Bound Audit

**Agent ID:** `b25244ce-5119-4e3c-b062-2772e6906889`
**Mode:** Strictly Read-Only Inspection

## Answers to 14 Audit Questions
1. **Where is `UPLOAD_ADMISSION_MAX_CONCURRENT` read?** `server/src/services/uploadAdmissionService.js:160-169` (constructor) and `docker-compose.yml:146`.
2. **Current default:** `10` (`UPLOAD_ADMISSION_BOUNDS.DEFAULT_ACTIVE = 10` at `uploadAdmissionService.js:126`).
3. **Current permitted range (pre-remediation):** `[1, 50]` (`MIN_ACTIVE = 1`, `MAX_ACTIVE = 50`).
4. **Can it exceed 10 (pre-remediation)?** Yes, up to 50.
5. **Can queue size be configured independently?** Yes, `UPLOAD_ADMISSION_MAX_QUEUE_SIZE` (`[0, 500]`, default `50`).
6. **Can overrides invalidate tmpfs budget?** Yes, `P=50` would require `2500 MB` vs `768M` tmpfs.
7. **Other upload admission entry points:** `uploadAdmissionGate` (`responseRoutes.js:430-503`), controller fallback (`responseController.js:587-594`), `StorageService.uploadFile` (`StorageService.js:469-480`).
8. **Direct StorageService caller bypass:** Protected via `uploadAdmissionService.withPermit(...)`.
9. **Enforced before Multer:** Yes (`responseRoutes.js:511` before `512`).
10. **Permit held for complete temp-file lifetime:** Yes.
11. **Validation timing:** Once at startup/module load (`uploadAdmissionService.js:528`).
12. **Runtime change without restart:** No.
13. **Consistent with S3 socket pool:** Yes (`P_safe = 10` well within `maxSockets: 50`).
14. **Safest enforcement point:** Two-layer: fail-fast startup validation in `UploadAdmissionService` + `uploadAdmissionGate` middleware.
