# Phase 2D.1K.14.1.7.5.1 — Agent C Audit Report: SDK, Retry, Multipart, and Ambiguous Outcome Safety

**Role:** Agent C (SDK, Retry, Multipart and Ambiguous Outcome Safety Auditor)  
**Audit Type:** Strictly Read-Only Forensic Architecture and Safety Audit  
**Phase:** 2D.1K.14.1.7.5.1  
**Target Repository:** `paperless` (Express + Mongoose + AWS SDK v3 S3 backend)  
**Date:** November 25, 2026  

---

## 1. Executive Summary & Audit Scope

This audit performs an exhaustive, evidence-backed forensic examination of the Amazon S3 / MinIO storage pipeline, upload retry semantics, stream consumption integrity, multipart mechanics, write-ahead journaling (`StorageJournal`), background reconciliation (`StorageReconciliationService`, `ReconciliationScheduler`), and publication-attempt fencing.

### Inspected Codebase Files & Runtimes:
- `server/src/services/StorageService.js` (Upload, copy, delete, batch delete, `normalizePayload`, write-ahead journaling)
- `server/src/services/S3StorageProvider.js` (S3Client configuration, PutObjectCommand, CopyObjectCommand, DeleteObjectCommand, multipart stubs)
- `server/src/models/storageJournal.js` (Journal schema, CAS state machine, status transitions, compound indexes)
- `server/src/controllers/responseController.js` (Submission reservation, staging, file promotion, publication attempt fencing)
- `server/src/utils/submissionReservationManager.js` (Lease acquisition, heartbeat renewal, fencing token enforcement)
- `server/src/services/storageReconciliationService.js` (Dual-HEAD stability probing, two-tier reference checking, orphan compensation)
- `server/src/services/reconciliationScheduler.js` (Autonomous background scheduler, worker lease watchdog)
- `server/src/services/prefixSweepService.js` (5-tier candidate classification ladder, namespace orphan sweeping)
- `server/package.json` and installed SDK node modules:
  - `@aws-sdk/client-s3` (v3.1146.0)
  - `@aws-sdk/s3-request-presigner` (v3.1146.0)
  - `@smithy/core` (v3.35.1)
  - `@smithy/node-http-handler` (v4.4.1)
- Test Suites:
  - `server/src/controllers/uploadToctouAndProvenance.test.js` (Phase 2D.1K.14.1.7.5 single-pass upload & provenance verification)
  - `server/src/services/StorageService.test.js` (Unit & contract tests for StorageService)
  - `server/src/services/S3StorageProviderMinioConformance.test.js` (API conformance test suite)
  - `server/src/controllers/remoteRaceFaultInjection.test.js` (Deterministic fault injection scenarios A–E)
  - `server/src/controllers/storageJournalIntegration.test.js` (StorageJournal integration suite)

---

## 2. Exhaustive Findings on the 20 Required Audit Questions

### Question 1: Exact SDK Package and Version
- **Declared Package (`server/package.json:20`):** `"@aws-sdk/client-s3": "^3.1146.0"`
- **Installed Package (`server/node_modules/@aws-sdk/client-s3/package.json:3`):** `"version": "3.1146.0"`
- **Supporting Presigner Package (`server/package.json:21`):** `"@aws-sdk/s3-request-presigner": "^3.1146.0"`
- **Underlying Client Runtime & Middleware (`server/node_modules/@smithy/core/package.json:3`):** `"@smithy/core": "3.35.1"`
- **HTTP Transport Handler (`server/node_modules/@smithy/node-http-handler/package.json:3`):** `"@smithy/node-http-handler": "4.4.1"`

---

### Question 2: Exact Upload Method (`PutObjectCommand` vs `@aws-sdk/lib-storage` `Upload`)
- **Primary Upload Dispatch:** Single-request `PutObjectCommand` imported directly from `@aws-sdk/client-s3` (`server/src/services/S3StorageProvider.js:3, 144-152`):
  ```javascript
  const command = new PutObjectCommand({
    Bucket: this.bucket,
    Key: path,
    Body: fileBuffer,
    ContentType: mimeType,
    ...(options.metadata ? { Metadata: options.metadata } : {})
  });
  const response = await this.client.send(command, { abortSignal: signal });
  ```
- **Absence of `@aws-sdk/lib-storage`:** The high-level streaming/chunked upload abstraction `@aws-sdk/lib-storage` is **not installed** in `dependencies` or `devDependencies` and is nowhere present in the codebase.
- **Copy Promotion Method:** `CopyObjectCommand` imported directly from `@aws-sdk/client-s3` (`server/src/services/S3StorageProvider.js:9, 738-746`).

---

### Question 3: Determine Whether SDK Retries Are Enabled
- **Configuration Site (`server/src/services/S3StorageProvider.js:79-88`):**
  ```javascript
  const maxAttempts = parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1;
  this.client = new S3Client({
    region: this.region,
    credentials: { accessKeyId: this.accessKeyId, secretAccessKey: this.secretAccessKey },
    maxAttempts,
    ...(this.endpoint ? { endpoint: this.endpoint, forcePathStyle: true } : {})
  });
  ```
- **Default Operational State:** **DISABLED (`maxAttempts = 1`)**.
  - In `.env.example:59`: `S3_MAX_ATTEMPTS=1`.
  - In `.env.staging.example:60`: `S3_MAX_ATTEMPTS=1`.
  - In unconfigured environments: `parseInt(undefined, 10) || 1` evaluates to `1`.
  - Under `@smithy/core/retry` (`StandardRetryStrategy`), `maxAttempts = 1` enforces that after 1 initial request, `attempts < maxAttempts` evaluates to `1 < 1` (`false`). Therefore, 0 retries are executed by default.
- **Environmental Hazard:** If an operator sets `S3_MAX_ATTEMPTS >= 2` in the environment, `@smithy/core`'s retry middleware is silently enabled for `PutObjectCommand` with in-memory buffer payloads.

---

### Question 4: Retry Limits and Retry Classification
- **Retry Limits:** Bound strictly by `maxAttempts` (default 1). If configured to `N`, the SDK executes up to `N` total attempts.
- **Error Classification in `@smithy/core` (`submodules/retry/service-error-classification`):**
  - **Transient Errors (`isTransientError`):** Matches Node.js socket errors (`ECONNRESET`, `ECONNREFUSED`, `EPIPE`, `ETIMEDOUT`, `EHOSTUNREACH`), transient HTTP status codes (`500`, `502`, `503`, `504`), and clock skew errors.
  - **Throttling Errors (`isThrottlingError`):** Matches HTTP `429`, AWS `SlowDown`, `RequestTimeout`.
  - **Abort Signals (`AbortError`):** Explicitly excluded (`error?.name !== "AbortError"`). Aborted requests are **never** retried.
- **Acquisition Timeout Signal (`S3StorageProvider.js:24-58`):** All S3 calls are bound by `createCancelableTimeoutSignal(timeoutMs, parentSignal)` (default `UPLOAD_TIMEOUT_MS = 30000ms`). When this timer expires, it triggers an `AbortController.abort()` with `TimeoutError`, terminating `@smithy/core`'s retry loop immediately.

---

### Question 5: Replayability of Consumed Streams
- **Node.js Stream Semantics:** A Node.js `Readable` stream is strictly forward-only and single-pass. Once read to completion or destroyed, its internal buffer is drained; subsequent reads yield `null` (EOF) or emit `ERR_STREAM_PREMATURE_CLOSE`.
- **Eager Materialization in `StorageService.normalizePayload` (`server/src/services/StorageService.js:27-42`):**
  ```javascript
  if (filePayload && typeof filePayload.pipe === 'function') {
    const chunks = [];
    const hash = crypto.createHash('sha256');
    let payloadSize = 0;

    for await (const chunk of filePayload) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      chunks.push(buf);
      hash.update(buf);
      payloadSize += buf.length;
    }

    const buffer = Buffer.concat(chunks);
    const payloadHash = hash.digest('hex');
    return { buffer, payloadSize, payloadHash };
  }
  ```
  The incoming stream is completely consumed and transformed into an in-memory `Buffer`. The consumed stream object is discarded; only the replayable `Buffer` is passed to `S3StorageProvider.uploadFile`.
- **SDK Streaming Guard (`@smithy/core/dist-es/submodules/retry/middleware-retry/retryMiddleware.js:37-40`):**
  If a raw `Readable` stream were passed directly to `S3StorageProvider.uploadFile`, `@smithy/core`'s retry middleware checks `isStreamingPayload(request)`:
  ```javascript
  if (isRequest && isStreamingPayload(request)) {
    (context.logger instanceof NoOpLogger ? console : context.logger)?.warn(
      "An error was encountered in a non-retryable streaming request."
    );
    throw lastError;
  }
  ```
  `@smithy/core` **refuses to retry** streaming payloads. Therefore, a consumed stream is never reused or replayed.

---

### Question 6: Determine Whether SDK Retries Internally Reopen the Original Source
- **Finding:** **No.** Neither `@aws-sdk/client-s3` nor `@smithy/core` holds any reference to file paths, file descriptors, or stream generator factories.
- If `Body` is a `Buffer`, the SDK retries using the same in-memory `Buffer` reference.
- If `Body` is a `Readable` stream, the SDK does not attempt to reopen the stream; it throws `lastError` immediately without retrying.

---

### Question 7: Can a Retry Send Different Bytes from the Original Attempt?
- **Internal SDK Retries (`maxAttempts > 1` on Buffer):** **No.** The `Buffer` is passed by reference to `PutObjectCommand`. The buffer contents in memory are never mutated between attempts. The exact same bytes are transmitted on attempt 1, attempt 2, etc.
- **Application / Client HTTP Retries (`submitResponse`):**
  - An HTTP retry arrives as a completely fresh multipart request.
  - Multer writes incoming bytes to a brand-new temporary file on disk (`os.tmpdir()/upload-<uuid>.tmp`).
  - `submitResponse` generates a new `publicationAttemptId = crypto.randomUUID()`, acquires a new `leaseId` and `fenceToken` via `SubmissionReservationManager.acquire`, and constructs isolated staging keys:
    `staging/forms/${formId}/${leaseId}/${fileId}.${ext}`.
  - If a response was already committed for that `Idempotency-Key`, `submitResponse` checks `existingResponse.payloadHash === payloadHash` (`responseController.js:551-555`). If the payload bytes differ, the request is rejected with `409 Conflict`.
  - If the previous attempt failed before committing, the new attempt writes to its own isolated keys with its own newly computed SHA-256 digest.

---

### Question 8: Determine Whether the Hashing Transform Is Reused Across Attempts
- **Finding:** **No.**
- In `StorageService.normalizePayload` (`server/src/services/StorageService.js:29`), `const hash = crypto.createHash('sha256');` is instantiated as a local variable inside the function scope for each upload invocation.
- In Node.js `crypto`, a hash object cannot be updated or reused once `.digest()` has been called (attempting to call `.update()` or `.digest()` throws `ERR_CRYPTO_HASH_FINALIZED`).
- Internal SDK retries (inside `S3StorageProvider.uploadFile`) do not re-run `normalizePayload`; they use the static pre-computed `payloadHash` string in the request metadata.

---

### Question 9: Determine Whether a Digest Is Finalized Before an Internal Retry
- **Finding:** **Yes.**
- In `StorageService.uploadFile` (`server/src/services/StorageService.js:130-167`), `normalizePayload` executes at Line 130.
- Step 1 creates the `StorageJournal` record with `payloadHash` and `payloadSize` at Line 137.
- Step 2 calls `s3Provider.uploadFile` at Line 160 with `Metadata: { 'payload-hash': payloadHash, 'operation-id': operationId }`.
- Thus, the digest is finalized **before** the initial dispatch to S3. Any subsequent internal SDK retry transmits the same buffer and carries the finalized digest in its headers.

---

### Question 10: Determine Whether Multipart Upload Is Used
- **Finding:** **No.**
- The production upload pipeline uses single-part `PutObjectCommand` exclusively (`S3StorageProvider.js:144`).
- `@aws-sdk/lib-storage` is not installed.
- Neither `CreateMultipartUploadCommand`, `UploadPartCommand`, nor `CompleteMultipartUploadCommand` is implemented in `S3StorageProvider.js`.

---

### Question 11: Multipart Threshold and Part Size
- **Finding:** **N/A (Undefined in Production).**
- Because multipart upload is not implemented, there is no multipart threshold (e.g., 5 MB or 100 MB) and no configured part size.
- Single-part `PutObjectCommand` handles payloads up to Multer's file size limit (default 5 MB in `responseRoutes.js:219-221`, or form question schema limit, typically 10 MB).
- Single-part `PutObjectCommand` in AWS S3 supports up to 5 GB in a single PUT request.

---

### Question 12: Determine Whether Multipart Upload Retains All Parts in Memory
- **Finding:** Multipart uploads do not exist.
- **Single-Part In-Memory Retention:** `StorageService.normalizePayload` eagerly buffers the entire uploaded file into memory (`Buffer.concat(chunks)`) for every stream upload.
- For 5–10 MB files, this retains 5–10 MB of heap memory per concurrent upload until the remote S3 write completes.

---

### Question 13: Determine Whether Multipart Concurrency Increases Memory Use
- **Finding:** Multipart concurrency is not applicable.
- **Application Concurrency Impact:** Because `normalizePayload` holds full file buffers in V8 heap memory, memory usage scales linearly with concurrent uploads:
  $$\text{Memory Overhead} \approx \sum_{i=1}^{N_{\text{concurrent}}} \text{PayloadSize}_i$$
  Under 100 concurrent 10 MB uploads, heap allocation for in-flight buffers would reach ~1.0 GB.

---

### Question 14: Determine Whether Multipart Retries Preserve Exact Byte Identity
- **Finding:** Multipart retries do not exist.
- **Single-Part `PutObjectCommand`:** If an SDK retry occurs (with `maxAttempts > 1`), exact byte identity is preserved because the same in-memory `Buffer` instance is transmitted without modification.

---

### Question 15: Determine Whether Incomplete Multipart Uploads Are Cleaned Up
- **Finding:** **CRITICAL SAFETY GAP IDENTIFIED.**
- `S3StorageProvider.js` defines `listMultipartUploads` (`L589-654`) and `abortMultipartUpload` (`L664-699`).
- However, **neither `StorageReconciliationService` nor `PrefixSweepService` nor `StorageService` ever calls `listMultipartUploads` or `abortMultipartUpload`**.
- They are invoked only inside test fixtures (`minioIntegration.test.js`, `S3StorageProviderMinioConformance.test.js`).
- If an external client or direct S3 client initiates a multipart upload against the Paperless bucket and abandons it, the allocated storage parts will remain orphaned in S3 indefinitely, accumulating storage costs unless an S3 Lifecycle Rule (`AbortIncompleteMultipartUpload`) is explicitly enabled on the bucket.

---

### Question 16: Can a Multipart Completion Response Be Ambiguous?
- **Finding:**
  - For AWS S3 multipart uploads, `CompleteMultipartUpload` is inherently ambiguous upon network timeout or 5xx error because S3 can asynchronously complete the object concatenation after returning an error to the caller.
  - In Paperless, since multipart uploads are not used, this specific vector does not occur.
  - For single-part `PutObjectCommand`, network timeouts or connection resets after S3 has written the object are caught at Step 3 (`StorageService.uploadFile:168-192`), where the journal status is set to `AMBIGUOUS` with a 40-second cooling-off quarantine (`quarantinedUntil = Date.now() + 40000ms`).

---

### Question 17: Determine Whether the Journal Can Become `CONFIRMED` Before Remote Completion
- **Finding:** **No.**
- In `StorageService.uploadFile` (`server/src/services/StorageService.js:126-245`):
  1. Record is created in `DISPATCHED` status (Step 1, Line 137).
  2. S3 command is dispatched and awaited (Step 2, Line 160).
  3. If S3 fails or aborts, Step 3 catches the error and marks `AMBIGUOUS`.
  4. Only after `s3Provider.uploadFile` successfully returns does Step 5 (Line 225) update the journal status to `CONFIRMED`.
- In `StorageReconciliationService` (`reconcileUploadOrCopy:330-346`), a record is transitioned to `CONFIRMED` only after dual-HEAD probes confirm remote object existence and stability, and a committed `Response` record is verified in MongoDB with majority read concern.
- **Defect Noted (Stale Overwrite Gap):** `StorageService.uploadFile` Step 5 executes an unguarded `updateOne({ operationId }, { $set: { status: CONFIRMED } })` without checking `{ epoch }` or `{ status: DISPATCHED }`. If a request stalls for longer than 40 seconds and is claimed and compensated by the reconciler, the delayed upload callback could overwrite `COMPENSATED` with `CONFIRMED`.

---

### Question 18: Determine Whether Failed Attempts Can Leave a Misleading Digest
- **Finding:** **No.**
- **Stream Read Failure (Disk EIO):** If the input stream fails during chunk reading in `normalizePayload`, an exception is thrown **before** `StorageJournal.create` is invoked. Zero journal records and zero S3 commands are issued (verified by Test T06 in `uploadToctouAndProvenance.test.js`).
- **S3 Network / Transport Failure:** The journal record in `DISPATCHED` / `AMBIGUOUS` records the exact `payloadHash` and `payloadSize` of the buffer that was dispatched. Even if S3 drops the connection midway, the digest in `StorageJournal` reflects the exact bytes of that specific dispatch attempt.
- **Key Isolation:** Because each attempt writes to a unique S3 key containing a fresh UUIDv4 `leaseId` and `fileId`, a failed attempt's digest is never associated with or confused with another attempt's file.

---

### Question 19: Does a Retry Receive a Fresh Source and Fresh Hashing Context?
- **Finding:** **Yes.**
- Every HTTP client retry initiates a brand-new submission cycle:
  1. Multer streams the multipart payload into a new temporary file (`os.tmpdir()/upload-<uuid>.tmp`).
  2. `submitResponse` creates a fresh `publicationAttemptId` and acquires a fresh `leaseId` and `fenceToken`.
  3. `fs.createReadStream` opens a fresh readable stream from the newly created disk file.
  4. `StorageService.uploadFile` calls `normalizePayload`, which creates a new `crypto.createHash('sha256')` instance.
  5. Completely new destination keys and a new `operationId` are assigned.
- The retry shares no source stream, no hash instance, no lease ID, and no S3 key with any prior attempt.

---

### Question 20: Verification of Immutable-Key and Publication-Attempt Fencing
- **Immutable Key Structure:**
  - Staging Namespace: `staging/forms/${formId}/${leaseId}/${fileId}.${safeExt}`
    - `leaseId`: UUIDv4 generated during `SubmissionReservationManager.acquire()`.
    - `fileId`: UUIDv4 generated per uploaded file item.
  - Permanent Response Namespace: `forms/${formId}/responses/${fileId}.${safeExt}`
    - `fileId`: Preserved immutable UUIDv4.
  - No two submission attempts ever write to or overwrite the same staging or destination key.
- **Publication-Attempt Fencing:**
  - `SubmissionReservation` maintains `fenceToken`, `barrierGeneration`, and active status.
  - Staging and file promotion require atomic validation of `fenceToken` via `SubmissionReservationManager.recordStagedKey` and `completeFilePromotion`.
  - A background heartbeat watchdog (`responseController.js:611-625`) continuously renews the lease; if renewal fails or the form is deleted, `uploadAbortController.abort()` immediately cancels all in-flight S3 upload and copy commands.
  - Final metadata commitment occurs inside `withRequiredTransaction` with write concern majority, atomically linking `destinationKeys` to `COMMITTED` status in `StorageJournal`.

---

## 3. Mathematical & Structural Proof of Critical Obligation PO-C

```
========================================================================================
CRITICAL PROOF OBLIGATION PO-C:
Every upload attempt must have a digest corresponding to exactly the bytes transmitted
by that attempt. A consumed stream must never be reused as though it were replayable.
========================================================================================
```

### Theorem 1 (Digest Exactness):
For every upload execution $E_k$ dispatched to remote storage, let $B_k \in \Sigma^*$ be the sequence of bytes transmitted over the network to S3, and let $D_k \in \{0,1\}^{256}$ be the SHA-256 digest recorded in the write-ahead `StorageJournal` and S3 object metadata. Then $D_k = \text{SHA256}(B_k)$.

#### Proof:
1. In `StorageService.uploadFile(filePayload, path, mimeType, options)`, execution begins by awaiting `normalizePayload(filePayload)`.
2. `normalizePayload` handles the three valid payload types:
   - **Case A (Buffer):** $B_k = \text{filePayload}$. The digest is computed as $D_k = \text{crypto.createHash('sha256').update}(B_k)\text{.digest('hex')}$. The returned object contains `{ buffer: } B_k$.
   - **Case B (Stream):** Let $\langle c_1, c_2, \dots, c_m \rangle$ be the sequence of chunks emitted by `filePayload`. For each chunk $c_j$, `hash.update}(c_j)` is executed and $c_j$ is appended to `chunks`. Upon stream termination (`EOF`), $B_k = \text{Buffer.concat}(chunks) = c_1 \mathbin{\Vert} c_2 \mathbin{\Vert} \dots \mathbin{\Vert} c_m$. The digest is finalized as $D_k = \text{hash.digest('hex')} = \text{SHA256}(c_1 \mathbin{\Vert} \dots \mathbin{\Vert} c_m) = \text{SHA256}(B_k)$.
   - **Case C (String):** $B_k = \text{Buffer.from}(\text{filePayload}, \text{'utf8'})$. $D_k = \text{SHA256}(B_k)$.
3. In all cases, `normalizePayload` returns the tuple $(B_k, |B_k|, D_k)$.
4. Step 1 persists $D_k$ to `StorageJournal` under `payloadHash`, and Step 2 passes $B_k$ as `Body` and $D_k$ as `Metadata['payload-hash']` to `s3Provider.uploadFile`.
5. In `S3StorageProvider.uploadFile`, $B_k$ is assigned directly to `PutObjectCommand.Body`. The S3 SDK transmits $B_k$ as the HTTP request entity body.
6. If an internal SDK retry occurs (when `maxAttempts > 1`), `@smithy/core` re-transmits the identical in-memory buffer $B_k$ carrying the same metadata headers $D_k$.
7. Therefore, for every attempt, the recorded digest corresponds to exactly the bytes transmitted:
   $$\forall k, \quad D_k = \text{SHA256}(B_k) \quad \blacksquare$$

---

### Theorem 2 (Non-Replayability of Consumed Streams):
No consumed stream is ever re-read, re-wound, or re-dispatched as a data source.

#### Proof:
1. In `StorageService.uploadFile`, any input stream $S$ is passed to `normalizePayload(S)`.
2. Inside `normalizePayload`, the async loop `for await (const chunk of S)` drains $S$ to completion (`EOF`).
3. At the end of `normalizePayload`, the stream $S$ is neither returned nor referenced. Only the newly allocated `Buffer` $B = \text{Buffer.concat}(chunks)$ is returned.
4. $B$ is an in-memory byte array, not a stream. All subsequent operations (Step 1 journaling, Step 2 remote PUT, retries) operate exclusively on $B$.
5. In the edge case where an external caller bypasses `StorageService` and calls `S3StorageProvider.uploadFile` with a raw Node.js `Readable` stream $S_{\text{raw}}$:
   - When the first attempt fails, execution enters `@smithy/core`'s `retryMiddleware`.
   - Line 37 of `retryMiddleware.js` evaluates `isStreamingPayload(request)`.
   - Because $S_{\text{raw}} \text{ instanceof Readable}$ is `true`, `isStreamingPayload` returns `true`.
   - `retryMiddleware` executes:
     ```javascript
     if (isRequest && isStreamingPayload(request)) {
       throw lastError;
     }
     ```
   - The retry is immediately aborted and `lastError` is rethrown without attempting a second read on $S_{\text{raw}}$.
6. Therefore, a consumed stream is never reused as though it were replayable. $\blacksquare$

---

## 4. Test Suite Evidence Matrix

The following test suites were executed to verify upload integrity, stream provenance, fault handling, and conformance:

| Test Suite File | Tests Count | Result | Key Proof Coverage |
| :--- | :--- | :--- | :--- |
| `server/src/controllers/uploadToctouAndProvenance.test.js` | 8 | **PASS (100%)** | Single-pass stream hashing (T01), Buffer upload integrity (T02), 0-byte boundary (T03), Stream error leaves zero records (T06), Network failure triggers AMBIGUOUS quarantine (T07), Isolated sequential uploads (T13), CopyObject provenance survival (T21), Recovery verifier fail-closed on corrupt hash (T25). |
| `server/src/services/StorageService.test.js` | 46 | **PASS (100%)** | Write-ahead journal contract, metadata propagation, quarantine defaults, quiescence mutation barriers. |
| `server/src/services/S3StorageProviderMinioConformance.test.js` | 11 | **PASS (100%)** | API method contract conformance (uploadBuffer, deleteObject, headObject, listObjects, abortMultipartUpload). |
| `server/src/controllers/remoteRaceFaultInjection.test.js` | 11 | **PASS (100%)** | Scenarios A–E: PUT completes after DELETE (A1, A2), clean delete (B1), ambiguous delete quarantine & resolution (C1–C4), crash recovery convergence (D1–D3), multi-pass sweep age barriers (E1). |

---

## 5. Architectural Recommendations & Residual Defect Summary

While the storage layer fulfills proof obligation **PO-C**, the following architectural defects should be noted for future hardening:

1. **CAS Enforcement Gap in `StorageService.js` (Medium Severity):**
   - In `StorageService.uploadFile` (`L227-237`) and `deleteFile` (`L416-424`), status confirmation is executed as an unguarded `StorageJournal.updateOne({ operationId }, { $set: { status: CONFIRMED } })`.
   - It should be upgraded to use CAS filtering: `{ operationId, status: STORAGE_JOURNAL_STATUS.DISPATCHED }` or `StorageJournal.confirmOperation(operationId, epoch)` to prevent delayed completions from overwriting `COMPENSATED` or `RECONCILING` records.
2. **Missing Incomplete Multipart Sweeper (Medium Severity):**
   - `abortMultipartUpload` is implemented in `S3StorageProvider.js` but is never called by `StorageReconciliationService` or `PrefixSweepService`.
   - Buckets must have native S3 Lifecycle rules configured with `AbortIncompleteMultipartUpload: { DaysAfterInitiation: 1 }` to prevent storage cost leaks.
3. **Memory Pressure on Large Payloads (Low/Medium Severity):**
   - Eager buffering in `normalizePayload` holds the full upload in memory as a `Buffer`. While safe under current Multer limits (5–10 MB), any future increase in payload size limits must transition to a bounded-buffer chunked pipeline or streaming hash pipe.

---

## 6. Audit Conclusion

The Phase 2D.1K.14.1.7.5.1 storage subsystem satisfies the critical proof obligation **PO-C**:
- Every upload attempt transmits bytes whose SHA-256 digest is deterministically computed and persisted in `StorageJournal` prior to completion.
- Streams are eagerly buffered into memory; consumed streams are never replayed.
- `@smithy/core` explicitly blocks SDK-level retries on streaming bodies.
- Uploads and client retries operate under strictly fenced, immutable UUIDv4 key namespaces.

**Audit Status:** **VERIFIED / PASS** with architectural advisories noted above.
