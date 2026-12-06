# Phase 2D.1K.14.1.7.5 — Agent C Audit Report: Retry, Multipart, and Ambiguous Outcome Safety

**Role:** Agent C (Retry, Multipart and Ambiguous Outcome Safety)
**Scope Inspected (Read-Only):**
- `server/src/services/StorageService.js`
- `server/src/services/S3StorageProvider.js`
- `server/src/models/storageJournal.js`
- `server/src/controllers/responseController.js`
- `server/src/routes/responseRoutes.js`
- `server/src/utils/fileCleanup.js`
- `server/src/utils/dbTransaction.js`
- `server/src/utils/submissionReservationManager.js`
- `server/src/models/submissionReservation.js`
- `server/src/models/response.js`
- `server/src/services/storageReconciliationService.js`
- `server/src/services/reconciliationScheduler.js`
- `server/src/services/prefixSweepService.js`
- `server/src/controllers/formController.js`
- `server/src/services/quiescenceService.js`
- `server/src/utils/recoveryVerifier.js`
- `server/src/server.js`
- `server/package.json`, `.env.example`, `.env.staging.example`, `server/src/testUtils/minioTestHelper.js`
- Installed SDK runtime: `server/node_modules/@aws-sdk/client-s3/dist-es/S3Client.js` and `server/node_modules/@smithy/core/dist-cjs/submodules/retry/index.js`

---

## Executive Summary

The storage and submission architecture implements strong **request-level key isolation** (`UUIDv4` `leaseId` + `fileId`), **write-ahead journaling** (`StorageJournal`), **dual-HEAD stability probing + two-tier reference reconciliation** (`StorageReconciliationService`), and **commit-ambiguity non-destructive quarantine** (`SubmissionReservationManager.armAmbiguousCommitQuarantine`).

However, static inspection reveals **critical fail-open and race defects** in retry, multipart, CAS enforcement, and reconciler wiring:

1. **No Storage Retry & Disabled SDK Retries (`maxAttempts = 1`) — but Unvalidated Env Override (`S3_MAX_ATTEMPTS`)**: Neither `StorageService` nor `S3StorageProvider` retries failed storage commands, and `S3_MAX_ATTEMPTS=1` disables `@smithy/core` SDK retries by default. Increasing `S3_MAX_ATTEMPTS > 1` silently enables SDK retries on transient faults while holding the same `PutObject`/`CopyObject` key and metadata without updating `StorageJournal`.
2. **Broken CAS Semantics & Stale Overwrite Race in `StorageService.js` (High Severity)**: `StorageJournal` exposes CAS methods (`confirmOperation`, `markAmbiguous`, `markDispatched`) with `status` + `epoch` preconditions and `$inc: { epoch: 1 }`. **`StorageService.js` never calls them.** It creates `DISPATCHED` records with `quarantinedUntil: null` and updates them via **unguarded** `StorageJournal.updateOne({ operationId }, { $set: ... })` without `status`/`epoch` checks, allowing a stalled `StorageService` call to overwrite `RECONCILING` or `COMPENSATED` back to `CONFIRMED` or `AMBIGUOUS`.
3. **Swallowed Journal Confirmation & Unjournaled Fallback (High Severity)**: `StorageService.uploadFile` (`L225-242`) and `deleteFile` (`L403-420`) swallow MongoDB errors during Step 5 confirmation (`CONFIRMED`), leaving objects in S3 while `StorageJournal` stays `DISPATCHED`. When `mongoose.connection.readyState !== 1` (`!isJournalingActive()`), `StorageService` skips `StorageJournal` completely and still mutates S3.
4. **Disconnected Multipart Upload Handling (High Severity)**: Production code uses single-request `PutObjectCommand` only (5 MB Multer default; no `@aws-sdk/lib-storage` dependency). Although `STORAGE_OPERATION_TYPE.MULTIPART_UPLOAD` exists in `StorageJournal` and `S3StorageProvider` implements `listMultipartUploads` + `abortMultipartUpload`, `StorageJournal` has **no `uploadId` field**, zero production callers invoke `abortMultipartUpload` or `listMultipartUploads`, and `StorageReconciliationService` routes `MULTIPART_UPLOAD` to `headObject` + `deleteFile` — leaking parts and allowing delayed `CompleteMultipartUpload` completion even after `COMPENSATED_404`.
5. **`PrefixSweepService` Unwired in Production + File Content Excluded from `idempotencyKey` Hash (Medium/High Severity)**: `PrefixSweepService` is never started in `server/src/server.js` (leaving late-arriving objects outside active `StorageJournal`/`SubmissionReservation` tombstones uncollected), `computePayloadHash` hashes file metadata (`originalName`, `size`, `mimeType`) rather than SHA-256 content bytes, `StorageService.copyFile` omits `'operation-id'`/`'payload-hash'` user metadata, and reconciler-confirmed `CopyObject` records remain in `CONFIRMED` rather than `COMMITTED`.

---

## Detailed Findings (Questions 1–12)

### 1. Does the current upload path support retry?

**Short Answer:** **No** at the S3/storage layer; **Yes (internal transient transaction retries only)** at the MongoDB commit layer; and **Yes (full-request client re-submission only, no partial upload resume)** at the HTTP layer.

- **Storage & S3 Layer (`StorageService.js`, `S3StorageProvider.js`)**:
  - `StorageService.uploadFile` (`server/src/services/StorageService.js:126-248`) and `StorageService.copyFile` (`L253-347`) contain zero retry loops. Any error thrown by `s3Provider.uploadFile` (`server/src/services/S3StorageProvider.js:124-159`) or `s3Provider.copyFile` (`L715-753`) immediately transitions the `StorageJournal` record to `AMBIGUOUS` (with `quarantineMs` defaulting to `40000` ms) and rethrows (`StorageService.js:168-192, 290-312`).
- **MongoDB Transaction Layer (`dbTransaction.js`, `responseController.js`)**:
  - `withRequiredTransaction` (`server/src/utils/dbTransaction.js:236-386`) executes the persistence callback inside `session.withTransaction(...)` (`L339-380`), which supports MongoDB driver retries on `TransientTransactionError`.
  - In `submitResponse` (`server/src/controllers/responseController.js:591, 629, 762-865`), `publicationAttemptId` and `responseId` are allocated *outside* `withRequiredTransaction` so driver-level transaction retries preserve the same response identity, while file staging/promotion runs strictly *prior* to the transaction (`L631-753`).
- **HTTP Request / Client Retry Layer (`responseController.js`, `responseRoutes.js`)**:
  - On `isUnknownTransactionCommitResult(uploadOrDbError)` (`server/src/utils/dbTransaction.js:31-86`, handled at `responseController.js:894-931`), the server returns HTTP `503` with `Retry-After: 2`, `code: 'TRANSACTION_COMMIT_AMBIGUOUS'`, and `retryable: true`, prompting client retry with the same `Idempotency-Key`.
  - Any HTTP retry re-enters `submitResponse` from the beginning: Multer (`server/src/routes/responseRoutes.js:279-304`) re-streams all uploaded files into fresh `os.tmpdir()/upload-<uuid>.tmp` files before controller logic executes.
  - Inside `submitResponse`, `Response.findOne({ formId, idempotencyKey })` (`responseController.js:542-570`) returns HTTP `200` if a committed response already exists and `verifyCommittedIdempotentResponse` (`L31-46`) confirms `commitStatus !== 'pending'` and any linked `SubmissionReservation` is `'finalized'`. If `payloadHash` differs, it returns `409` (`L548-553`); if `Response` is incomplete (`pending` or reservation unfinalized), it returns `409` (`L554-561`).
  - If the prior attempt failed before `Response` persistence (e.g., S3 upload/copy failure), no prior staging state is reused: the retry acquires a brand-new `leaseId`/`fenceToken` (`submissionReservationManager.js:71-74`), `publicationAttemptId`, `fileId`, `stagingKey`, `finalKey`, and `operationId`, and re-uploads all files from scratch.

---

### 2. Does the SDK retry internally (check `maxAttempts` in `S3StorageProvider.js`)?

**Short Answer:** **No under the configured default (`S3_MAX_ATTEMPTS=1`)**, because `@smithy/core` treats `maxAttempts` as total attempts (1 attempt = 0 retries). **Yes if `S3_MAX_ATTEMPTS > 1` is configured in the environment.**

- **Provider Configuration (`server/src/services/S3StorageProvider.js:78-88`)**:
  ```js
  const maxAttempts = parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1;
  this.client = new S3Client({
    region: this.region,
    credentials: { accessKeyId: this.accessKeyId, secretAccessKey: this.secretAccessKey },
    maxAttempts,
    ...(this.endpoint ? { endpoint: this.endpoint, forcePathStyle: true } : {})
  });
  ```
- **Default Environments**:
  - `.env.example:59`: `S3_MAX_ATTEMPTS=1`
  - `.env.staging.example:60`: `S3_MAX_ATTEMPTS=1`
  - `server/src/testUtils/minioTestHelper.js:146, 354`: `maxAttempts: 1` / `process.env.S3_MAX_ATTEMPTS = '1'`
- **AWS SDK v3 / Smithy Retry Mechanics (Directly Verified in `node_modules`)**:
  - `server/node_modules/@aws-sdk/client-s3/dist-es/S3Client.js:10, 27, 38` wires `resolveRetryConfig` and `getRetryPlugin(this.config)` from `@smithy/core/retry`.
  - In `server/node_modules/@smithy/core/dist-cjs/submodules/retry/index.js:750-773`, `resolveRetryConfig` instantiates `StandardRetryStrategy` (unless `RETRY_MODES.ADAPTIVE` is chosen) with `maxAttempts`.
  - In `StandardRetryStrategy.retryCode` (`retry/index.js:514-520`):
    ```js
    const attempts = tokenToRenew.getRetryCount() + 1;
    const attemptStatus = attempts < maxAttempts ? 0 : refusal.attempts;
    ```
    When `maxAttempts === 1`, after the first request fails (`getRetryCount() === 0`), `attempts = 1 < 1` evaluates `false` (`refusal.attempts`), so zero retries occur.
- **Caveats / Edge Cases**:
  1. **Silent SDK Retry Activation**: If an operator sets `S3_MAX_ATTEMPTS=3` (or omits `.env`? No — `parseInt(undefined, 10) || 1` evaluates to `1`, so omitting defaults safely to `1`; only setting `>= 2` activates retries), `@smithy/core` will internally retry non-`AbortError` transient faults (`TimeoutError`, `RequestTimeout`, HTTP `500/502/503/504`, `ECONNRESET`/`ECONNREFUSED`/`EPIPE`/`ETIMEDOUT`, `429`/`SlowDown` at `retry/index.js:19-70`) within `this.client.send()`, re-using the same `amz-sdk-invocation-id` (`L168`) and incrementing `amz-sdk-request: attempt=<n>; max=<maxAttempts>` (`L173`), bounded overall by `S3StorageProvider`'s single outer `createTimeoutSignal` / `createCancelableTimeoutSignal` (`S3StorageProvider.js:24-58, 139-152`, default 30,000 ms for uploads).
  2. **Unvalidated Negative Numbers**: `parseInt('-1', 10) || 1` evaluates to `-1` (truthy) rather than clamping to `>= 1`, though `1 < -1` still prevents retries.

---

### 3. Does an internal retry reuse a consumed stream?

**Short Answer:** **No** on the application's primary `StorageService.uploadFile` path (streams are eagerly buffered into a `Buffer` before S3 dispatch), and **No** inside `@smithy/core`'s retry middleware even on direct `S3StorageProvider` calls with a `Readable` stream (because `@smithy/core` refuses to retry streaming payloads).

- **Eager Stream Materialization in `StorageService.js`**:
  - `StorageService.uploadFile` invokes `normalizePayload(fileBuffer)` (`server/src/services/StorageService.js:20-52`, called at `L130`) *before* `StorageJournal.create` and *before* `s3Provider.uploadFile`.
  - When `filePayload && typeof filePayload.pipe === 'function'` (`L27-42`), `normalizePayload` consumes the entire stream via `for await (const chunk of filePayload)`, hashes it (`sha256`), constructs an in-memory `Buffer.concat(chunks)`, and passes `{ buffer }` (`Buffer`, replayable in memory) to `s3Provider.uploadFile(buffer, ...)` (`L160`).
  - Therefore, although `responseController.js:643-645` passes `fs.createReadStream(item.file.path)`, `S3StorageProvider` receives a replayable `Buffer`, never a Node `Readable` stream. (Memory footprint is currently bounded by Multer's default `MAX_FILE_SIZE = 5MB` in `responseRoutes.js:219-221`, unless `MAX_FILE_SIZE` is configured much higher.)
- **Direct `S3StorageProvider.uploadFile(stream, ...)` / `uploadBuffer(key, stream, ...)` Calls**:
  - `S3StorageProvider.uploadFile` (`S3StorageProvider.js:144-152`) passes `Body: fileBuffer` directly into `PutObjectCommand`. If a caller bypasses `StorageService` and supplies a `Readable` or Web `ReadableStream`:
    - In `server/node_modules/@smithy/core/dist-cjs/submodules/retry/index.js:7-8, 184-187, 803-804`, `retryMiddleware` binds `isStreamingPayload`:
      ```js
      const isStreamingPayload = (request) => request?.body instanceof Readable ||
          (typeof ReadableStream !== "undefined" && request?.body instanceof ReadableStream);
      ...
      if (isRequest && isStreamingPayload(request)) {
          (context.logger instanceof NoOpLogger ? console : context.logger)?.warn(
            "An error was encountered in a non-retryable streaming request."
          );
          throw lastError;
      }
      ```
    - Even if `S3_MAX_ATTEMPTS > 1`, `@smithy/core` blocks retrying once `request.body` is a `Readable`/`ReadableStream`, throwing `lastError` immediately instead of re-sending a consumed/half-drained stream.
    - Note: Under `isMock: true` in dev/test (`S3StorageProvider.js:128-129`), `S3StorageProvider.uploadFile` explicitly destroys any passed stream (`fileBuffer.destroy()`), making mock-mode stream reuse also impossible.

---

### 4. Can a retry upload different bytes under the same key?

**Short Answer:** **No** across separate HTTP `submitResponse` attempts (keys are fresh UUIDs), **Yes** at the `StorageService` / `S3StorageProvider` layer if invoked with a new `operationId` (or bypassing `StorageService`), and **Yes semantically** for HTTP `idempotencyKey` retries with identical file metadata (`originalName`/`size`/`mimeType`) due to an idempotency hashing gap.

- **HTTP `submitResponse` Path (`responseController.js`)**:
  - Every `submitResponse` execution allocates a new `fileId = crypto.randomUUID()` (`L513`) and a new `leaseId = crypto.randomUUID()` (`submissionReservationManager.js:73`), constructing globally unique keys:
    - Staging: `staging/forms/${form._id}/${leaseId}/${item.fileId}.${item.safeExt}` (`L638`)
    - Canonical: `forms/${form._id}/responses/${item.fileId}.${item.safeExt}` (`L639`)
  - Different HTTP attempts therefore never collide on the same S3 key.
  - **Idempotency Payload Hash Gap for Files (`responseController.js:94-118, 528-553`)**:
    - `candidateAnswersForHash` (`L528-538`) and `computePayloadHash` (`L102-108`) normalize file answers to `{ originalName, size, mimeType }`, **omitting the file's SHA-256 content hash** (`computeUploadedFileMeta` at `L641` is only called *after* the idempotency check at `L542-570`).
    - If a client retries an uncommitted/failed `idempotencyKey` with different bytes of identical `(originalname, size, mimetype)`, it passes idempotency validation and uploads the new bytes under a *new* key; if the prior attempt already committed, it falsely returns HTTP `200` pointing to the old file bytes instead of `409 Conflict`.
- **`StorageService` & `S3StorageProvider` Layer (`StorageService.js`, `S3StorageProvider.js`)**:
  - **No S3 Conditional Create (`IfNoneMatch`)**: `PutObjectCommand` (`S3StorageProvider.js:144-150`) and `CopyObjectCommand` (`L738-744`) do not set `IfNoneMatch: '*'`. S3/MinIO unconditionally overwrites any existing object at the target key.
  - **No `destinationKey` Uniqueness in `StorageJournal`**: `storageJournal.js:36-42, 75-79, 179-182` only enforces uniqueness on `{ operationId: 1 }` (`unique: true`). `{ destinationKey: 1, status: 1 }` is non-unique.
  - **Result**:
    - Retrying `StorageService.uploadFile(otherBytes, sameKey, mime, { operationId: sameOpId })` fails before reaching S3 with `E11000` on `StorageJournal.create`.
    - Retrying `StorageService.uploadFile(otherBytes, sameKey, mime)` *without* reusing the failed `operationId` generates a fresh `operationId = crypto.randomUUID()` (`StorageService.js:131`), creates a second `StorageJournal` row for `sameKey`, and **overwrites the S3 key with different bytes**.
    - Calling `S3StorageProvider.uploadFile` / `uploadBuffer` / `copyFile` directly bypasses `StorageJournal` and unconditionally overwrites bytes.
- **`copyFile` User-Metadata Provenance Gap (`StorageService.js:286-289`, `S3StorageProvider.js:743`)**:
  - `StorageService.copyFile` does **not** pass `metadata: { 'operation-id': operationId, 'payload-hash': payloadHash }` to `s3Provider.copyFile`. Because `S3StorageProvider.copyFile` only sets `Metadata` and `MetadataDirective: 'REPLACE'` when `options.metadata` is supplied (`L743`), the promoted canonical object retains the *staging `PutObject`'s* `operation-id`, not the `CopyObject`'s `operationId`.

---

### 5. How is metadata from a failed attempt discarded?

Metadata cleanup is split across four layers depending on when and how the attempt failed:

1. **Local Disk Multer Temp Files (`fileCleanup.js`, `responseRoutes.js`, `responseController.js`)**:
   - `responseRoutes.js:287-291` tracks every temp path in `req._trackedTempFiles`.
   - `createMultipartUploadHandler` (`L311-319`) and `submitResponse`'s `finally` block (`responseController.js:1051`) invoke `cleanupRequestTempFiles(req)` (`server/src/utils/fileCleanup.js:10-51`), synchronously unlinking all tracked and attached temp files.
2. **`SubmissionReservation`, `Form.activeSubmissions`, and Staged/Promoted S3 Keys (`responseController.js`, `submissionReservationManager.js`)**:
   - **Non-Ambiguous Pre-Commit Failure (`!persistenceCommitted && hasSubmissionReservation`)**: Both the `catch (uploadOrDbError)` block (`responseController.js:934-946`) and `finally` (`L1036-1049`) execute `SubmissionReservationManager.release(leaseId, fenceToken, uploadedKeys, targetFormId)` (`submissionReservationManager.js:569-783`):
     - **Staging-Only Failure (`uniquePromotedKeys.length === 0`)**: Deletes staging S3 keys immediately via `storageService.deleteFile(key)` (`L670-677`). If all deletions succeed (`failedStaging.length === 0`), **hard-deletes** the `SubmissionReservation` document (`SubmissionReservation.deleteOne` at `L723-727`) and decrements `Form.activeSubmissions` once (`L769-782`, protected by `counterReleased`). If any S3 delete fails, retains `status: 'abandoned'` with `stagedKeys: failedStaging` and `vacuumAt: null` (`L728-762`) for `sweepAbandonedReservations` (`L841-1245`, triggered via `recoverAbandonedFormDeletions` at `formController.js:2294`).
     - **Promoted Keys Present (`uniquePromotedKeys.length > 0`)**: Deletes **only** staging keys immediately ("source invalidation barrier", `L666-677`). Never immediately deletes canonical `finalKey`s; instead transitions the reservation to `status: 'abandoned'`, `promotionStatus: 'abandoned'`, `quarantinedUntil: now + PROMOTION_QUARANTINE_MS` (default `40,000` ms, `L15-16, 681-721`), `vacuumAt: null`. Post-quarantine, `sweepAbandonedReservations` checks `Response.exists({ commitStatus: 'committed' })` (`L938-946, 1054-1062`), deletes uncommitted promoted keys (`L1101-1116`), and keeps a TTL-immune (`vacuumAt: null`) `promotionStatus: 'tombstone'` record (`L1137-1174`, re-sweeping every `300,000` ms) to neutralize delayed remote writes.
   - **Ambiguous Transaction Commit Outcome (`isUnknownTransactionCommitResult` at `responseController.js:894-931`)**:
     - Disarms `release()` (`hasSubmissionReservation = false` at `L902`) and invokes `SubmissionReservationManager.armAmbiguousCommitQuarantine` (`submissionReservationManager.js:794-829`), preserving `status: 'committing'`, `quarantinedUntil` (+40s), `expiresAt` (+50s), `ambiguousCommitAt: now`, `vacuumAt: null`, and all S3 files until commit resolution or TTL expiry + sweep.
   - **MongoDB Transaction Abort (`responseController.js:762-865`)**: MongoDB rolls back `Form`, `SubmissionReservation` (`markCommitting`/`finalize`), `Response.create`, and `StorageJournal.commitInTransaction` atomically.
3. **`StorageJournal` Failure Metadata (`StorageService.js`, `storageReconciliationService.js`)**:
   - **Asymmetry**: `SubmissionReservationManager.release()` does **not** remove or settle failed `PUT_OBJECT`/`COPY_OBJECT` `StorageJournal` records; instead `release()` calls `storageService.deleteFile(stagingKey)` which writes an *additional* `DELETE_OBJECT` journal entry (`CONFIRMED`, `vacuumAt: +7d`).
   - Meanwhile, the failed `PUT_OBJECT`/`COPY_OBJECT` journal entry stays `AMBIGUOUS` (quarantined 40s) until `StorageReconciliationService` sweeps it and calls `markCompensated`:
     - If S3 returns 404 after quarantine (`COMPENSATED_404` at `storageReconciliationService.js:219-223`), `vacuumHours: null` is passed, leaving `vacuumAt: null` (record retained indefinitely).
     - If an orphan object was found and deleted (`COMPENSATED` at `L444-447`), `vacuumHours` defaults to `24` hours (`storageJournal.js:395, 411-414`), after which MongoDB's TTL index on `vacuumAt` (`L195-198`) discards the journal record.
     - On `uploadFile` Step 5 confirmation failure (`StorageService.js:236-241`), the DB error is swallowed, leaving `PUT_OBJECT` stuck in `DISPATCHED` until reconciled.

---

### 6. How are multipart upload failures handled?

**Short Answer:** **Production multipart upload execution is unimplemented, and failure/abort handling for `MULTIPART_UPLOAD` is broken/unwired across both S3 and reconciliation layers.**

- **Production Upload Path Uses Single `PutObjectCommand` Only**:
  - `server/package.json` contains `@aws-sdk/client-s3` (`^3.1146.0`) and `@aws-sdk/s3-request-presigner` (`^3.1146.0`) — **`@aws-sdk/lib-storage` is absent**.
  - Grep across `server/src` (excluding `*.test.js`) confirms zero production calls to `CreateMultipartUploadCommand`, `UploadPartCommand`, or `CompleteMultipartUploadCommand`. All production file uploads go through `S3StorageProvider.uploadFile` (`PutObjectCommand`) bounded by Multer's default `maxUploadFileSize = 5MB` (`responseRoutes.js:219-221`).
- **Existing Multipart Primitives Are Unwired & Missing Journal Linkage**:
  1. `STORAGE_OPERATION_TYPE.MULTIPART_UPLOAD` (`'MultipartUpload'`) is declared in `storageJournal.js:31` and referenced by `storageReconciliationService.js:124`, `quiescenceService.js:1262, 1270`, and `recoveryVerifier.js:950, 1179`.
  2. `S3StorageProvider.js:589-699` implements `listMultipartUploads` (`ListMultipartUploadsCommand`, including a MinIO prefix-workaround fallback at `L629-643`) and `abortMultipartUpload` (`AbortMultipartUploadCommand`, treating `NoSuchUpload`/`NotFound`/`404` as `true` at `L687-694`).
  3. **No production service invokes them**: `StorageService.js` does not expose `listMultipartUploads` or `abortMultipartUpload`, and neither `StorageReconciliationService`, `PrefixSweepService`, `SubmissionReservationManager`, nor `formController` calls them.
  4. **No `uploadId` in `StorageJournal`**: `storageJournalSchema` (`storageJournal.js:34-144`) has no `uploadId` (or `parts`) field to durably bind an S3 multipart upload session before parts are uploaded.
  5. **Broken Failure Path in `StorageReconciliationService`**: `reconcileRecord` (`storageReconciliationService.js:124-126`) routes `MULTIPART_UPLOAD` directly into `reconcileUploadOrCopy` (`L147-453`), which only calls `headObject(destinationKey)` and `deleteFile(destinationKey)` (`DeleteObjectCommand`). An aborted/failed multipart upload returns `404` to `headObject`, causes a no-op `DeleteObjectCommand`, and marks the journal `COMPENSATED_404` (`L219-227`) **without calling `AbortMultipartUploadCommand`**, leaking the open `UploadId` and uploaded part storage in S3/MinIO.

---

### 7. Can a multipart upload complete after the local operation reports failure?

**Short Answer:** **Yes.** Any multipart upload executed against S3/MinIO lacks abort fencing, so a delayed `CompleteMultipartUpload` can materialize the object even after local failure and journal compensation.

- **Mechanism**:
  1. Local failure handlers (`responseController.js:934-946, 1036-1049` -> `SubmissionReservationManager.release` at `submissionReservationManager.js:670-677`) only call `storageService.deleteFile(key)` (`DeleteObjectCommand`). In S3/MinIO, `DeleteObject` targets committed object versions/keys and **does not terminate active multipart upload `UploadId`s**.
  2. `StorageReconciliationService.reconcileUploadOrCopy` (`storageReconciliationService.js:214-227`) likewise issues only `deleteFile(destinationKey)` after the 40s quarantine when `headObject` returns `404`, and transitions `StorageJournal` (`MULTIPART_UPLOAD` or `PUT_OBJECT`) to terminal `COMPENSATED_404`.
  3. Because `AbortMultipartUploadCommand` is never called in production (and `uploadId` is absent from `StorageJournal`), a slow or delayed `CompleteMultipartUploadCommand` arriving at S3/MinIO after the Node request timed out/reported HTTP 409/500/503 — or even *after* `COMPENSATED_404` — **will succeed and create a live object in S3** while `StorageJournal` considers the operation terminated.
  4. Furthermore, `PrefixSweepService` (`prefixSweepService.js`) — the only service scanning S3 object prefixes for unreferenced orphans — **is never wired or started in `server/src/server.js`** (verified across all non-test files in `server/src`), so an object materialized after `COMPENSATED_404` (especially in `staging/`) is not automatically swept unless `PrefixSweepService` or a `SubmissionReservation` `tombstone` (canonical `/responses/` keys only, `formController.js:2294`) covers it.
  - *(Note: Even for single-request `PutObject`/`CopyObject`, S3 does not cancel server-side execution upon client TCP close / `AbortSignal` — the "Cancellation Fallacy" noted in `submissionReservationManager.js:682, 1138-1141` — which is why `StorageService` quarantines `AMBIGUOUS` operations for 40s and `release()` quarantines `promotedKeys` and retains `tombstone` records.)*

---

### 8. Can an ambiguous remote result create an object without confirmed journal metadata?

**Short Answer:** **Yes — verified across five distinct code paths.**

1. **Remote Timeout or Abort During `PutObject` / `CopyObject` (`StorageService.js:159-192, 285-312`)**:
   - `S3StorageProvider` cancels awaiting the response via `timeoutMs` (30s default) or `abortSignal` (`S3StorageProvider.js:139-152, 726-746`). S3/MinIO may complete writing the object before/after client socket closure, while `StorageService` marks `StorageJournal` **`AMBIGUOUS`** (never `CONFIRMED` or `COMMITTED`) and throws.
2. **`verifyObject` Probe Failure or Size Mismatch (`StorageService.js:199-222`)**:
   - After `s3Provider.uploadFile` succeeds (object already created in S3), if `options.verifyObject` is enabled and `headObject` mismatches `payloadSize` (`L204-220`), `StorageJournal` is marked **`AMBIGUOUS`** and throws. Worse, `s3Provider.headObject` (`L200`) sits *outside* the `try/catch` block (`L158-192`): if `headObject` itself throws a transient error, `StorageJournal` is never updated to `AMBIGUOUS` and stays **`DISPATCHED`** while the S3 object exists.
3. **Swallowed Step-5 Journal Confirmation Error (`StorageService.js:225-242`, `403-420`)**:
   - In `StorageService.uploadFile` (`L236-241`), if `StorageJournal.updateOne(..., CONFIRMED)` fails (e.g., Mongo transient disconnect/timeout), `uploadFile` **catches and swallows the error** (`logger.warn`) and returns `returnKey` normally. The S3 object exists while `StorageJournal` remains **`DISPATCHED`** (`vacuumAt: null`). (Contrast `StorageService.copyFile` at `L331-340`, which checks `matchedCount === 0` and rethrows `journalErr` — though the copied S3 object still exists without `CONFIRMED` journal status.)
4. **DB Disconnect / `journal: false` Fallback (`StorageService.js:54-56, 132, 258`)**:
   - `shouldJournal = options.journal !== false && isJournalingActive()`, where `isJournalingActive()` only checks `mongoose.connection.readyState === 1`. If MongoDB drops mid-request after `SubmissionReservation.acquire`, `StorageService.uploadFile` and `copyFile` create S3 objects **with zero `StorageJournal` entries**. (`responseController.js:850-861` later aborts the Mongo transaction via `StorageJournal commit mismatch`, leaving S3 objects unjournaled.)
5. **Delayed `CompleteMultipartUpload` Completion After `COMPENSATED_404`**: See Question 7.

---

### 9. Can the existing reconciliation process safely resolve an ambiguous upload?

**Short Answer:** **Mostly yes for `PutObject` and `CopyObject` when initiated through normal submission flows, but six verified design/wiring gaps prevent complete safety across crash, concurrency, and multipart scenarios.**

#### What Is Verified Safe (`StorageReconciliationService` + `ReconciliationScheduler`)
- **Leader Election & Monotonic Watchdog (`server.js:1059-1086`, `reconciliationScheduler.js:86-94, 179-266, 333-375`)**: Single active instance via `AppWorker` CAS lease (`storage_reconciliation`), 10s heartbeats, synchronous `localMonotonicDeadlineMs` checks, causal barrier acquisition (`causalBarrierService.establishCausalBarrier`), and backup quiescence pause/drain integration.
- **Atomic CAS Claim (`storageJournal.js:344-390`)**: `StorageJournal.claimForReconciliation` checks `status` in `[AMBIGUOUS, CREATED, PENDING, DISPATCHED, RECONCILING]`, enforces `quarantinedUntil <= now` and expired/null `lockedUntil`, and increments `epoch` + `reconciliationPasses`.
- **Dual-HEAD Stability Probe (`storageReconciliationService.js:162-305`)**: Issues `head1` and `head2` separated by `probeDelayMs` (`100` ms):
  - `404` before quarantine expiry -> releases lock back to `AMBIGUOUS` (`SKIPPED_IN_QUARANTINE`).
  - `404` after quarantine expiry -> verifies worker lease (>= 2000 ms monotonic headroom, `L64`) + `StorageJournal.exists` ownership (`L204-212`, with `readQueryOptions`), executes prophylactic `deleteFile`, and calls `markCompensated` (`COMPENSATED_404`).
  - Object disappears or mutates (`ContentLength`/`ETag` drift) between probes -> extends quarantine by +30s (`QUARANTINE_EXTENDED_UNSTABLE` / `QUARANTINE_EXTENDED_DRIFT`).
- **Collision & Two-Tier DB Reference Checks (`L152-160, 307-393`)**:
  - Preserves colliding foreign objects (`ABANDONED_COLLISION`) when `remoteOpId !== op.operationId && remoteHash !== op.payloadHash`.
  - Reads with `readPreference: 'primary'`, `readConcern: { level: 'majority' }`, and `barrierContext.session`.
  - Tier 1 (`L331-346`): Confirmed `Response` (`answers.value.key: destinationKey, commitStatus: 'committed'`) -> transitions journal to `CONFIRMED` (`confirmOperation`).
  - Tier 2 (`L350-393`): Active/committing or quarantined `SubmissionReservation` -> extends quarantine to `expiresAt + 10s`.
- **Pre-Delete Fencing & Fail-Closed Delete (`L396-452`)**: Re-checks worker lease, `StorageJournal.exists`, `assertStorageMutationAllowed`, `trackStorageOperation`, and requires `deleteSucceeded === true` before `markCompensated` (otherwise re-quarantines +30s as `DELETE_FAILED_REQUARANTINED`).

#### Verified Gaps Limiting Safety
1. **No `DISPATCHED` Grace Window + Unguarded `StorageService` Overwrites**: `StorageService` creates `DISPATCHED` rows with `quarantinedUntil: null` (`StorageService.js:150`). `claimForReconciliation` can immediately claim an in-flight `DISPATCHED` upload that exceeds a reconciler poll boundary; when the original `StorageService` completes or errors, its unguarded `updateOne({ operationId })` overwrites `RECONCILING` or `COMPENSATED` (details in Questions 11–12).
2. **Missing Payload Size/Hash Check Before `CONFIRMED` (`storageReconciliationService.js:330-346`)**: `reconcileUploadOrCopy` confirms a `Response`-referenced key without verifying `head2.contentLength === op.payloadSize` or `remoteHash === op.payloadHash` (contrast `recoveryVerifier.js:1190-1212`, which rejects mismatched sizes/hashes), and `CopyObject` lacks its own `'operation-id'` metadata (`StorageService.js:286-289`).
3. **Confirmed Operations Never Transition to `COMMITTED` (`storageReconciliationService.js:338-345`, `quiescenceService.js:1261-1264`, `recoveryVerifier.js:953-958`)**: When Tier 1 confirms a `COPY_OBJECT` operation for an already-committed `Response` (e.g., after crash/ambiguous step), `confirmOperation` sets status to `CONFIRMED` (`vacuumAt: null`), leaving no mechanism to advance it to `COMMITTED`. Both `quiescenceService.js` (`confirmedUncommittedQuery`) and `recoveryVerifier.js` (`VALID_ADDITION_TERMINAL_STATUSES`) treat `CONFIRMED` additions (`PutObject`, `CopyObject`, `MultipartUpload`) with `vacuumAt: null` as **blocking / non-terminal**, stalling backup quiescence drains and failing backup verification! (Additionally, `PUT_OBJECT` staging keys never match `Response['answers.value.key']`, so a `DISPATCHED` staging `PUT_OBJECT` whose promotion + `Response` succeeded is either purged by Tier 3 — benign if post-copy, unless `CopyObject` hasn't finished yet! Wait: if `finalize` cleared `quarantinedUntil: null` and moved staging into `stagingKeysToPurge`, Tier 2's filter `status: ['active', 'committing']` or `quarantinedUntil > now` doesn't match `'finalized'`, which is fine *post*-commit because staging *should* be deleted.)
4. **No `MULTIPART_UPLOAD` Part/Session Cleanup**: Fails to list/abort open multipart uploads (Question 6).
5. **`PrefixSweepService` Not Wired in Production (`server.js`)**: `PrefixSweepService` (`server/src/services/prefixSweepService.js`) handles unjournaled objects and post-`COMPENSATED` late writes with a 5-tier ladder and causal barrier (`L316-320`), **but is never imported or started in `server.js` or any other production module**. Only `SubmissionReservationManager.sweepAbandonedReservations` (via `recoverAbandonedFormDeletions`, `formController.js:2294`) sweeps known `tombstone` keys periodically.
6. **Transient `headObject` Errors Leave Lock Until Expiry (`storageReconciliationService.js:138-144, 166-171, 239-244`)**: Non-404 errors during Dual-HEAD probes bubble to `reconcileRecord`'s outer `catch`, returning `ERROR` without resetting `status: RECONCILING` back to `AMBIGUOUS` (record stays locked up to `lockedUntil` = 15s).

---

### 10. How is a new attempt distinguished from a prior attempt?

Multiple orthogonal identifiers isolate attempts across layers:

| Layer | Identifiers Generated / Checked | Where |
|---|---|---|
| **Client / HTTP Deduplication** | `idempotencyKey` (header/body, unique partial index on `{ formId, idempotencyKey }`) + `payloadHash` | `responseController.js:191-198, 539-569`, `response.js:37-43, 65-68` |
| **Submission Lease & Fencing** | Fresh `leaseId` (`UUIDv4`), `fenceToken` (`UUIDv4`), `publicationAttemptId` (`UUIDv4`), `responseId` (`ObjectId`), `fileId` (`UUIDv4`); monotonic `barrierGeneration`, `promotionEpoch`, `stagingEpoch` | `responseController.js:513, 591, 629`, `submissionReservationManager.js:73-74`, `submissionReservation.js:35-57, 118-121, 155-158` |
| **S3 Key Namespace** | `staging/forms/<formId>/<leaseId>/<fileId>.<ext>` and `forms/<formId>/responses/<fileId>.<ext>` | `responseController.js:638-639` |
| **Storage Operation Journal** | Unique `operationId` (`UUIDv4`, immutable unique index) + monotonic `epoch`; S3 user metadata `'operation-id'` and `'payload-hash'` (on `PutObject` only, omitted on `CopyObject`) | `StorageService.js:131, 162-165, 257, 286-289`, `storageJournal.js:36-42, 108-112` |
| **AWS SDK Transport** | `amz-sdk-invocation-id` (per `client.send`), `amz-sdk-request: attempt=<n>; max=<maxAttempts>` | `@smithy/core/.../retry/index.js:168, 173` |
| **Background Reconciliation** | `workerId` (`<instanceId>:reconciler:<uuid>`), `incarnationId`, `AppWorker.epoch`, `StorageJournal.lockedBy` + `lockedUntil` | `reconciliationScheduler.js:52-53, 123`, `storageJournal.js:118-126` |

---

### 11. Verify immutable storage keys and journal CAS semantics remain intact.

- **Immutable Storage Keys**:
  - **Intact at HTTP Controller Boundary**: `responseController.js:513, 638-639` constructs `stagingKey` and `finalKey` from fresh `UUIDv4` (`leaseId`, `fileId`). Neither failed submissions nor retried submissions reuse prior S3 keys.
  - **Not Enforced at Storage Primitives (`S3StorageProvider.js`, `StorageService.js`, `storageJournal.js`)**: `PutObjectCommand` (`S3StorageProvider.js:144-150`) and `CopyObjectCommand` (`L738-744`) lack `IfNoneMatch: '*'`, and `StorageJournal` permits multiple rows per `destinationKey` (`L75-79, 179-182`). Key immutability relies entirely on controller UUID discipline, not storage-enforced write-once semantics.
- **Journal CAS Semantics**:
  - **Intact in Model & Reconciler (`storageJournal.js`, `storageReconciliationService.js`)**: All static transitions in `StorageJournal` (`markDispatched`, `confirmOperation`, `markAmbiguous`, `commitInTransaction`, `claimForReconciliation`, `markCompensated`, `markAbandoned` at `storageJournal.js:222-458`) filter by `{ operationId, status, epoch, lockedBy }` and atomically execute `$inc: { epoch: 1 }`. `StorageReconciliationService` uses these CAS methods and guarded `{ operationId, status: RECONCILING, epoch, lockedBy }` updates everywhere except one minor omission in the delete-failure fallback (`storageReconciliationService.js:428-440`, which still checks `{ operationId, epoch, lockedBy }` — `epoch` + `lockedBy` preserve safety since only `RECONCILING` carries `lockedBy`).
  - **BROKEN in `StorageService.js`**: `StorageService` completely bypasses `StorageJournal.markDispatched`, `confirmOperation`, and `markAmbiguous`:
    - Records are inserted directly at `DISPATCHED` (`epoch: 0`, `quarantinedUntil: null` at `L137-154, 264-281, 361-374`).
    - All subsequent updates — `uploadFile` error (`L174-183`), `verifyObject` failure (`L209-218`), `uploadFile` confirm (`L227-235`), `copyFile` error (`L294-303`), `copyFile` confirm (`L322-330`), `deleteFile` error (`L383-392`), `deleteFile` confirm (`L405-413`), and `deleteFiles` confirm/partial-failure (`L504-512, 525-534`) — call unguarded `StorageJournal.updateOne({ operationId }, { $set: ... })` / `updateMany({ operationId: { $in: ... } }, ...)` with **no `status` check, no `epoch` check, and no `$inc: { epoch: 1 }`**.

---

### 12. Verify stale attempts cannot overwrite newer metadata.

- **Submission Reservation & Response Metadata — PROTECTED**:
  - `SubmissionReservation` transitions require `{ leaseId, fenceToken }` plus status/generation/expiry preconditions (`recordStagedKey` at `submissionReservationManager.js:225-237`; `recordPromotedKey` at `L269-317`; `markCommitting` with `barrierGeneration` at `L453-474`; `finalize` with `status: ['active', 'committing'], expiresAt > now` at `L503-541`).
  - `release()` (`L596-610, 699-727`) filters `status: { $ne: 'finalized' }`, preventing stale failure cleanup from clobbering a committed/finalized reservation.
  - `withRequiredTransaction` (`dbTransaction.js:239-380`) enforces 3-point `InstanceFencedError` checks + 16-slot OCC fencing, and `Response` writes check `Form` `lifecycleVersion` & `deletionProgress.leaseExpiresAt` (`responseController.js:766-816`).
- **`StorageJournal` Metadata — VULNERABLE TO STALE `StorageService` OVERWRITE**:
  - **Concrete Race Scenario**:
    1. Worker A calls `StorageService.uploadFile` (or `copyFile`), inserting `StorageJournal` with `{ operationId: X, status: DISPATCHED, epoch: 0, quarantinedUntil: null }`.
    2. Worker A pauses (GC stall, event-loop starvation, slow S3 response where custom `timeoutMs` > reconciler interval, or stalled Mongo response).
    3. `ReconciliationScheduler` triggers `StorageReconciliationService.claimForReconciliation(X)` (`storageJournal.js:352-387`). Because `DISPATCHED` has `quarantinedUntil: null`, the claim succeeds immediately (`status: RECONCILING, epoch: 1`). Finding no committed `Response` or active reservation (if reservation expired/released), reconciler deletes the S3 object and calls `markCompensated` (`status: COMPENSATED, epoch: 2`).
    4. Worker A resumes and runs `StorageJournal.updateOne({ operationId: X }, { $set: { status: CONFIRMED, etag } })` (`StorageService.js:227-235` / `L322-330`) or `{ $set: { status: AMBIGUOUS, ... } }` (`L174-183` / `L294-303`).
    5. Because neither `status` nor `epoch` is checked, **Worker A's stale update succeeds**, overwriting terminal `COMPENSATED` (at `epoch: 2`) back to `CONFIRMED` or `AMBIGUOUS` while leaving `epoch: 2` unchanged — producing a `CONFIRMED` journal entry for a deleted S3 object!
- **S3 Object & Metadata**: Safe across HTTP attempts due to unique UUID keys, but vulnerable to overwrite on direct `StorageService`/`S3StorageProvider` calls due to missing `IfNoneMatch: '*'`.

---

## Summary of Identified Safety Gaps

| ID | Component & Lines | Severity | Finding |
|---|---|---|---|
| **G1** | `StorageService.js:150,174,209,227,277,294,322,383,405,504,525` | **Critical** | Bypasses `StorageJournal` CAS (`epoch`/`status`) and creates `DISPATCHED` with `quarantinedUntil: null`, allowing reconciler race + stale overwrite of `COMPENSATED`/`RECONCILING` back to `CONFIRMED`/`AMBIGUOUS`. |
| **G2** | `StorageService.js:236-241, 414-419, 513-540` | **High** | Swallows DB errors during Step 5 `CONFIRMED` journal updates (`uploadFile`, `deleteFile`, `deleteFiles`), leaving S3 objects mutated while journal stays `DISPATCHED`. |
| **G3** | `StorageJournal.js:34-144`, `S3StorageProvider.js:589-699`, `storageReconciliationService.js:124-126,215` | **High** | `MULTIPART_UPLOAD` lacks `uploadId` in schema, `abortMultipartUpload`/`listMultipartUploads` have zero production callers, and reconciler treats `404` on incomplete multipart uploads as `COMPENSATED_404` without aborting `UploadId` — permitting post-failure `CompleteMultipartUpload`. |
| **G4** | `server.js:1057-1086`, `prefixSweepService.js` | **High** | `PrefixSweepService` has zero production callers; unjournaled writes (`journal: false`/DB blip) and post-`COMPENSATED_404` late objects outside `tombstone` canonical keys are never autonomously purged. |
| **G5** | `StorageService.js:54-56, 132, 258` | **High** | `!isJournalingActive()` skips `StorageJournal` completely on DB disconnect while still creating/mutating objects in S3. |
| **G6** | `S3StorageProvider.js:79,144,738`, `StorageService.js:160,286` | **Medium** | `PutObject`/`CopyObject` omit `IfNoneMatch: '*'`; `copyFile` omits `'operation-id'`/`'payload-hash'` metadata; `S3_MAX_ATTEMPTS > 1` enables uncoordinated SDK retries on transient faults. |
| **G7** | `responseController.js:102-108, 528-553` | **Medium** | `computePayloadHash` excludes file SHA-256 content digest (`originalName`/`size`/`mimeType` only), risking false `200` replay or conflicting file acceptance on `idempotencyKey` retries. |
| **G8** | `storageReconciliationService.js:330-346`, `quiescenceService.js:1261`, `recoveryVerifier.js:954` | **Medium** | Reconciler Tier 1 confirms `Response`-backed `COPY_OBJECT` without checking `ContentLength`/`payloadHash`, and leaves status at `CONFIRMED` (`vacuumAt: null`), which blocks quiescence drain and backup verification (`COMMITTED` required). |
| **G9** | `StorageService.js:199-222` | **Low/Medium** | `options.verifyObject` `headObject` sits outside `try/catch`; transient `headObject` failure leaves journal in `DISPATCHED` instead of `AMBIGUOUS`. |

---

## Replayable Retry Strategies

To support safe, deterministic retries without risking byte corruption, duplicate orphans, OOM heap exhaustion, or stale overwrites, implement the following layered retry architecture:

### 1. Client / HTTP-Layer Replay & Upload Resumability
- **Content-Addressed Idempotency (`responseController.js`)**:
  - Compute `fileMeta.payloadHash` (SHA-256 of streamed/temp file) *before* checking `idempotencyKey` (`responseController.js:542`), and include `sha256: fileMeta.payloadHash` inside `candidateAnswersForHash` (`L528-538`) / `computePayloadHash` (`L102-108`).
  - Reject any `idempotencyKey` retry whose file bytes differ (`409 Conflict`).
- **Deterministic Attempt-Scoped Storage Keys or Upload Session Manifest**:
  - **Pattern A (Current Full-Retry Model, Hardened)**: Continue generating fresh UUIDv4 `leaseId` + `fileId` per HTTP submission (`staging/forms/${formId}/${leaseId}/${fileId}.${ext}` and `forms/${formId}/responses/${fileId}.${ext}`), ensuring retries never collide on S3 keys, and rely on `SubmissionReservationManager.release` + `StorageReconciliationService` to reclaim failed attempts.
  - **Pattern B (Resumable Multipart / Multi-File Submission Session — Recommended if Large Files Enabled)**: Introduce a durable `UploadSession` keyed by `(formId, idempotencyKey, payloadHash)` storing `(leaseId, fileMappings: [{ questionId, sha256, stagingKey, finalKey, uploadId, parts: [{ partNumber, etag }] }])`. A client retrying after a network drop resumes only missing parts/files using the recorded `uploadId` and `stagingKey`, validating `sha256` before `CompleteMultipartUpload` + `CopyObject`. On `idempotencyKey` + mismatched `payloadHash`, abort the prior session and fail closed with `409`.

### 2. Storage-Layer Retry Isolation & Replayable Payloads
- **Keep SDK Internal Retries Disabled (`S3_MAX_ATTEMPTS = 1`)**:
  - Enforce `S3_MAX_ATTEMPTS === 1` at startup (`validateStartupConfig` in `server.js`) so `@smithy/core` never executes hidden retries outside `StorageJournal` visibility and timeout accounting.
  - Fix `parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1` (`S3StorageProvider.js:79`) with strict bounds validation (`>= 1`, failing closed or rejecting `> 1` unless explicit opt-in).
- **Controlled Application-Level Bounded Retries (Optional for Idempotent Staging Keys)**:
  - **Never retry using a consumed `Readable` stream.** If streaming directly to S3 for large files (>5 MB) without full-buffer heap materialization (`normalizePayload` currently buffers into RAM), construct a **payload factory** `() => fs.createReadStream(tempFilePath)` alongside precomputed `{ payloadSize, payloadHash }` (`computeUploadedFileMeta` via streaming hash) and pass `ContentLength` + `ChecksumSHA256` to `PutObjectCommand`. Each retry invokes the factory for a fresh stream descriptor from byte 0.
  - **Only retry `PutObject` on a deterministic `operationId` + `IfNoneMatch: '*'`** (`S3StorageProvider.js:144-150`):
    - If attempt 1 times out or returns `5xx`, the object may already exist with identical bytes (`ContentSHA256` + `operation-id`).
    - On application retry *before* giving up on the lease, either probe `headObject` first (`if (head?.metadata?.['operation-id'] === operationId && head.contentLength === payloadSize) confirm()`), OR issue `PutObjectCommand` with `IfNoneMatch: '*'` (reconciling `412 PreconditionFailed` via `headObject` + metadata equality check).
    - **Never generate a new `operationId` against the same `destinationKey`** without first confirming via `StorageJournal` that no conflicting non-terminal/committed operation owns that key, and never allow retries past `SubmissionReservation.expiresAt` headroom (e.g., require `>= 3000 ms` lease remaining + active `abortSignal`).

### 3. Explicit Multipart Retry Strategy (When Multipart Is Introduced)
- Persist `type: 'MultipartUpload'`, `uploadId`, `partSize`, and `parts` on `StorageJournal` *immediately* upon `CreateMultipartUploadCommand` return (transitioning `PENDING -> DISPATCHED`).
- Make individual `UploadPartCommand` calls replayable from `(tempFilePath, startOffset, endOffset)` using `fs.createReadStream(path, { start, end })` (zero full-file RAM buffering) + part-level `ChecksumSHA256` verification.
- On `CompleteMultipartUploadCommand` timeout/ambiguity, transition `StorageJournal` to `AMBIGUOUS` (quarantine 40s) and **never** reuse the same `uploadId` on a competing worker; either resolve via `headObject` (completed) or explicitly execute `abortMultipartUpload` (`AbortMultipartUploadCommand`) once fenced.

---

## Fail-Closed Policies for Ambiguous Outcomes

Implement the following fail-closed invariants across storage, journaling, reservations, and background reconciliation:

### Policy 1: Enforce Write-Ahead Journaling as a Hard Precondition
- **Remove Silent Non-Journaled S3 Writes (`StorageService.js:54-56, 132, 258`)**: Unless a unit test explicitly opts out in non-production (`options.journal === false && NODE_ENV === 'test'`), **fail closed (`503 SERVICE_UNAVAILABLE`)** if `!isJournalingActive()` (`mongoose.connection.readyState !== 1`) instead of writing unjournaled objects to S3.
- **Fail Closed on Journal Confirmation Errors (`StorageService.js:225-242, 403-420`)**: Remove `try/catch` swallowing in `uploadFile` Step 5 and `deleteFile`. If `confirmOperation` fails or returns `null` (CAS mismatch), throw a `StorageJournalConflictError` (or mark `AMBIGUOUS` if DB reachable and error was local) so the caller never treats an unconfirmed journal write as committed.
- **Wrap `verifyObject` Inside `try/catch` (`StorageService.js:199-222`)**: Any exception or mismatch in `headObject` verification must attempt CAS transition to `AMBIGUOUS` (quarantine 40s) and rethrow.

### Policy 2: Strict Monotonic CAS & `DISPATCHED` Lease Window in `StorageService.js`
- **Allocate `epoch` and Grace Window on Creation**: Create `StorageJournal` records via `StorageJournal.recordIntent` (`PENDING`, `epoch: 0`) -> `StorageJournal.markDispatched(opId, 0)` (`epoch: 1`), **or** create `DISPATCHED` with `quarantinedUntil = new Date(Date.now() + timeoutMs + 5000)` (`~35s`) so `StorageReconciliationService.claimForReconciliation` **cannot hijack an actively running upload**.
- **Replace All Unguarded `StorageJournal.updateOne({ operationId })` Calls**: Every transition in `StorageService.js` (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`) must use `StorageJournal.confirmOperation(operationId, expectedEpoch, { etag })` or `StorageJournal.markAmbiguous(operationId, expectedEpoch, { errorDetails, quarantineMs })`. If CAS returns `null` (`matchedCount === 0`, meaning reconciler claimed or compensated the record while stalled), **fail closed immediately** by throwing `StaleOperationFencedError` (409/503) so the stalled caller aborts before touching reservations or transactions.

### Policy 3: Immutable Write-Once Keys & Full Provenance on Promotion
- **Conditional `PutObject` & `CopyObject`**: Pass `IfNoneMatch: '*'` on `PutObjectCommand` and `CopyObjectCommand` in `S3StorageProvider.js` for all immutable staging/response keys (`staging/...`, `forms/.../responses/...`). On `412 PreconditionFailed`, inspect `headObject`: confirm only if `'operation-id'` and `'payload-hash'` match (`StorageJournal`), otherwise fail closed (`ABANDONED_COLLISION` / 409).
- **Propagate Metadata in `StorageService.copyFile` (`StorageService.js:286-289`)**: Always pass `metadata: { 'operation-id': operationId, 'payload-hash': payloadHash || '' }` (triggering `MetadataDirective: 'REPLACE'`) to `s3Provider.copyFile`, ensuring canonical objects carry the `CopyObject`'s exact `operationId` and SHA-256 digest.

### Policy 4: Fail-Closed Ambiguous Resolution in `StorageReconciliationService` & Backup Gates
- **Strict Integrity Verification Before Tier-1 Confirm (`storageReconciliationService.js:330-346`)**: Before calling `confirmOperation` when a committed `Response` exists, require:
  1. `head2.contentLength === op.payloadSize` (when `op.payloadSize != null`), and
  2. `remoteHash === op.payloadHash` (when `remoteHash && op.payloadHash`).
  On mismatch, quarantine/escalate (`ABANDONED_CORRUPT_OBJECT` / alert) rather than confirming a corrupted/truncated object!
- **Close the `CONFIRMED -> COMMITTED` Gap for Reconciler-Confirmed Copies**: When Tier 1 confirms a `COPY_OBJECT` whose `Response` already has `commitStatus: 'committed'`, resolve `response._id` in Tier 1 (`Response.findOne(...).select('_id').lean()`) and transition the journal cleanly to `COMMITTED` (guarded by `SubmissionReservation` + `Response` match) — or safely advance stale `CONFIRMED` `PUT_OBJECT` staging ops whose `CopyObject` + `Response` committed to `COMPENSATED` after deleting the staging key. This prevents reconciler-healed journals from remaining permanently stuck in `CONFIRMED` (`vacuumAt: null`) and blocking `quiescenceService.checkDurableDatastoreDrain` / `recoveryVerifier`.
- **Release `RECONCILING` Lock on Transient `headObject` Errors (`storageReconciliationService.js:166-171, 239-244`)**: On non-404 errors during Dual-HEAD probes, CAS-reset `RECONCILING -> AMBIGUOUS` (with `epoch + 1`, short backoff quarantine) instead of leaving the record pinned in `RECONCILING` until `lockedUntil` expires.

### Policy 5: Complete Multipart Abort & Production Prefix-Sweep Enforcement
- **Durable `uploadId` + Abort Reconciliation**:
  - Add `uploadId: { type: String, default: null, index: true }` to `storageJournalSchema` (`storageJournal.js`).
  - Expose `abortMultipartUpload` and `listMultipartUploads` on `StorageService` (enforcing `assertStorageMutationAllowed` and `trackStorageOperation`).
  - Handle `MULTIPART_UPLOAD` distinctly in `StorageReconciliationService`: probe both `headObject(destinationKey)` *and* `listMultipartUploads(prefix: destinationKey)`. Inside quarantine, wait; past quarantine without a committed `Response` or active reservation, call **`abortMultipartUpload(destinationKey, op.uploadId)`** *and* prophylactic `deleteFile(destinationKey)` before `markCompensated`.
- **Wire `PrefixSweepService` into Production Lifecycle (`server.js`)**:
  - Coordinate `PrefixSweepService` with an `AppWorker` role (`prefix_sweep`, matching `DEFAULT_PREFIX_SWEEP_CONFIG.ROLE` at `prefixSweepService.js:24`) inside `server.js` startup/shutdown and `quiescenceService` drain/restart hooks, and extend `PrefixSweepService` to also sweep stale incomplete multipart uploads (`listMultipartUploads` -> `Initiated` age > `minOrphanAgeMs` -> Tier 1–4 checks -> `abortMultipartUpload`) so post-failure delayed parts/uploads and unjournaled S3 artifacts cannot persist indefinitely.
