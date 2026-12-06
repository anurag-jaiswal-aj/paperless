# Upload Entrypoint Integration

## Phase 2D.1K.14.1.7.6.3 — Deliverable 08

### 1. Executive Summary
This document details the concrete integration of upload admission control into the single production HTTP upload entrypoint of Paperless: `POST /api/responses/:formId`.
The implementation enforces a two-tier defense:
1. **Tier 1 (Route Middleware)**: Intercepts requests before Multer multipart ingestion.
2. **Tier 2 (Controller Execution)**: Manages permit lifecycle, reservation coupling, and deferred source stream opening.

---

### 2. Tier 1: Ingress Route Gate (`responseRoutes.js`)

In `server/src/routes/responseRoutes.js:420-490`, `uploadAdmissionGate` is positioned immediately before `handleMultipartUpload`:

```javascript
// Public route - submit response
router.post(
  '/:formId',
  validateObjectId('formId'),
  submissionLimiter,
  preValidateSubmissionForm,
  uploadAdmissionGate,      // <--- ENFORCED BEFORE MULTER
  handleMultipartUpload,    // <--- Spools to /tmp ONLY if admitted
  withMutationScope(submitResponse)
);
```

#### Operational Mechanics of `uploadAdmissionGate`:
1. **Content-Type Inspection**:
   - Inspects `req.headers['content-type']`. If not `multipart/form-data`, calls `next()` immediately without acquiring an upload permit.
2. **Permit Acquisition**:
   - Acquires permit: `await uploadAdmissionService.acquire({ signal: req.signal, timeoutMs: 30000, metadata: { formId, ip } })`.
   - Attaches permit to `req.uploadPermit`.
3. **Connection Lifecycle Hooks**:
   - Registers `res.on('finish', releaseOnce)` and `res.on('close', releaseOnce)`.
   - If client disconnects or Multer returns an HTTP 400 error (e.g., file too large), the permit is automatically released.
4. **Deterministic Overload Responses**:
   - Queue Full $\to$ HTTP 429 `Retry-After: 5` (`ERR_UPLOAD_ADMISSION_QUEUE_FULL`).
   - Timeout $\to$ HTTP 504 `Retry-After: 5` (`ERR_UPLOAD_ADMISSION_TIMEOUT`).
   - Draining $\to$ HTTP 503 `Retry-After: 15` (`ERR_UPLOAD_ADMISSION_DRAINING`).
   - Aborted $\to$ HTTP 499 (`ERR_UPLOAD_ADMISSION_ABORTED`).

---

### 3. Tier 2: Controller Integration (`responseController.js`)

In `server/src/controllers/responseController.js:188, 580, 681, 1020, 1116`:
1. **Scope Declaration**:
   - `let localUploadPermit = null;` declared at outer function scope of `submitResponse`.
2. **Early Release for Non-File Multipart Submissions**:
   - If `filesToUpload.length === 0`, `req.uploadPermit?.release()` is called immediately so text-only submissions do not hold upload capacity during database transactions.
3. **Adoption or Fallback Acquisition**:
   - If files exist, adopts `localUploadPermit = req.uploadPermit`.
   - If `req.uploadPermit` is absent (e.g., unit test calling controller directly), acquires fallback permit from `uploadAdmissionService`.
4. **Ordering Invariant (Rule R1 & R2)**:
   - Admission is held **before** `SubmissionReservationManager.acquire()`.
   - Source stream `fs.createReadStream()` is created **only** inside the upload loop after admission.
5. **Permit Forwarding (Rule R3)**:
   - Passes `admissionPermit: localUploadPermit` to `storageService.uploadFile`.
6. **Settlement in `finally`**:
   - `localUploadPermit?.release()` executed unconditionally in `finally`.
