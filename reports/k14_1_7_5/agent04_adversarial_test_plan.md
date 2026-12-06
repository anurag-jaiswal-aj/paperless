# Phase 2D.1K.14.1.7.5 — Agent D: Adversarial Tests and Regression Coverage Plan

**Document Path:** `reports/k14_1_7_5/agent04_adversarial_test_plan.md`  
**Phase:** Phase 2D.1K.14.1.7.5 (Streaming Byte Provenance, Single-Read Upload Integrity & Publication Correlation)  
**Role:** Agent D — Adversarial Tests and Regression Coverage  
**Execution Mode:** Strictly Read-Only (zero `git` commands executed; zero edits to production code, configs, or existing test files)  
**Test Framework:** Vitest (`vitest.config.js`, `server/vitest.config.js` — `environment: 'node'`, `globals: true`, 30s timeout)

---

## 1. Executive Summary & Architectural Gap Baseline

Phase 2D.1K.14.1.7.4 addressed Finding F-05 by computing `{ payloadSize, payloadHash }` in `computeUploadedFileMeta()` ([responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L127-L174)) and forwarding those fields to `storageService.copyFile()` ([responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L711-L719)). However, forensic inspection of the current codebase reveals **six structural defects** that Phase 2D.1K.14.1.7.5 must remediate and that this adversarial test plan is designed to falsify and lock down permanently:

| Gap ID | Observed Pre-Fix Behavior & Location | Security / Correctness Failure | Covered By Tests |
| :--- | :--- | :--- | :--- |
| **GAP-01 (Double-Read TOCTOU)** | [responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L641-L664) calls `computeUploadedFileMeta(item.file)` (`fs.promises.readFile`), discards `fileData`, then opens a *second* `fs.createReadStream(item.file.path)` for `storageService.uploadFile()`. | Disk file mutation, replacement, or truncation between Read 1 and Read 2 causes S3 staging object bytes to diverge from `StorageJournal.payloadSize` / `payloadHash`. | #1, #11, #12, #13, #14, #15, #16 |
| **GAP-02 (Whole-File Stream Buffering)** | [normalizePayload()](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L20-L52) loops over every `Readable` with `chunks.push(buf)` and `Buffer.concat(chunks)` *before* invoking `s3Provider.uploadFile()`, and pre-writes `StorageJournal` before S3 consumes bytes. | Unbounded heap allocation for large uploads; digest is finalized before consumer actually reads/completes upload; premature close or consumer abort does not prevent stale hash/confirmation. | #4, #5, #6, #7, #8, #9, #10, #11, #12 |
| **GAP-03 (Silent Stream Error Swallow & `file.size` Fallback)** | [responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L155-L157) prefers `file.size > 0 ? file.size : size` in fallback catch; [responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L646-L648) installs `fileStream.on('error', () => {})`. | Truncated or failing `fs.createReadStream` can silently lose/suppress stream errors or propagate Multer's stale `file.size` rather than failing closed on actual read byte count. | #6, #8, #11, #13, #15 |
| **GAP-04 (0-Byte Validation Boundary)** | [responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L455-L463) rejects 0-byte uploads at HTTP ingress via `fileTypeFromFile(file.path)` returning `undefined` (`HTTP 400`). Meanwhile [StorageJournal schema](file:///Users/anurag/Developer/paperless/server/src/models/storageJournal.js#L84-L92) uses `payloadSize: { default: null, min: 0 }`. | 0-byte edge case (`e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`) must work cleanly at storage/hash-stream layer (`payloadSize === 0`, NOT falsy-skipped to `null`), while HTTP magic-byte gate remains deterministic and fail-closed. | #3, #11, #25 |
| **GAP-05 (`publicationAttemptId` Missing From `StorageJournal`)** | [responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L591) mints `publicationAttemptId` and saves it on [Response](file:///Users/anurag/Developer/paperless/server/src/models/response.js#L48-L52), but **never passes it** to `copyFile()` ([responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L711-L719)) or `StorageJournal.commitInTransaction()` ([responseController.js](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L850-L854)); [storageJournalSchema](file:///Users/anurag/Developer/paperless/server/src/models/storageJournal.js#L34-L144) has no `publicationAttemptId` field. | Cross-attempt or retried promotions cannot be cryptographically bound to a specific `publicationAttemptId` in the storage ledger or offline recovery verification. | #16, #22, #23 |
| **GAP-06 (Verifier False-PASS & Staging `PutObject CONFIRMED` Interaction)** | 1) [recoveryVerifier.js](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.js#L1190-L1215) silently skips missing `payloadSize`/`payloadHash` on `PutObject` and skips hash check if `invEntry.sha256` or `mongoData.responses` is omitted; `responseId`/`publicationAttemptId` on journal vs `Response` are never compared.<br>2) [performStagingCleanup()](file:///Users/anurag/Developer/paperless/server/src/utils/submissionReservationManager.js#L1378-L1392) leaves staging `PutObject` in `status: 'CONFIRMED'` with 7-day `vacuumAt`, while [recoveryVerifier.js](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.js#L954) rejects any `PutObject` in `CONFIRMED` with `UNRESOLVED_JOURNAL_OPERATIONS` unless transitioned/filtered. | Missing metadata fails open on some paths; response-to-journal binding is untested/unverified; staging cleanup interacts unexpectedly with raw Mongo backup captures. | #24, #25 |

Additionally, on retry semantics (**GAP-07 / Honest SDK Representation**): `server/package.json` contains `@aws-sdk/client-s3` (`^3.1146.0`) and **no** `@aws-sdk/lib-storage`. [S3StorageProvider.init()](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L79-L88) sets `maxAttempts = parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1`. Attempting SDK retries (`S3_MAX_ATTEMPTS > 1`) or multipart part retries with a one-shot Node `Readable` causes stream reuse hazards unless `maxAttempts` is capped at `1` or higher-level retry creates a fresh byte source and marks consumed streams non-reusable.

---

## 2. Inspection of Existing Test Suites & Regression Coverage Audit

Five primary test suites/directories (plus four storage/lifecycle suites) were inspected line-by-line:

| Existing Suite | Scope Verified in Code | What Is Already Tested | Blind Spots Relative to K.14.1.7.5 (Tests #1–#25) |
| :--- | :--- | :--- | :--- |
| [f05F06RemediationVerification.test.js](file:///Users/anurag/Developer/paperless/server/src/controllers/f05F06RemediationVerification.test.js) | 802 lines, Replica Set (`startReplSet`) + `StorageJournal` + `StorageReconciliationService` + `ReconciliationScheduler` + `quiescenceService`. | Pre-delete worker lease checks (`LEASE_EXPIRED_PRE_DELETE`), monotonic deadline headroom, `StorageJournal` CAS claims, `AMBIGUOUS` blocking drain barrier (`checkDurableDatastoreDrain`), `vacuumAt` retention rules. | Zero real `uploadFile`/`copyFile` byte streaming; all S3 calls mocked via `vi.fn()`; never verifies `payloadHash`, `payloadSize`, stream errors, or `publicationAttemptId`. |
| [fencingVerification.test.js](file:///Users/anurag/Developer/paperless/server/src/controllers/fencingVerification.test.js) | 644 lines, 16-slot lease allocation + `withRequiredTransaction` (`TS-K-A-01..12`). | Concurrent `acquire()` slot conflicts, stale `fenceToken` rejection, `withRequiredTransaction` callback retry on `TransientTransactionError` without re-minting IDs. | Transaction-only boundary; zero multipart upload / Multer / `StorageService` stream handling or `CopyObject` journal verification. |
| [coldStorageBarrierVerification.test.js](file:///Users/anurag/Developer/paperless/server/src/controllers/coldStorageBarrierVerification.test.js) | 508 lines, `MongoMemoryServer`, drain barrier, `PrefixSweepService`, `StorageReconciliationService`. | `StorageJournal` `DISPATCHED`/`AMBIGUOUS` drain blocking, sweep 5-tier retention ladder, TTL monitor suppression. | Uses standalone `MongoMemoryServer` (no replica-set transactions); storage adapter entirely stubbed. |
| [recoveryVerifier.test.js](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.test.js) | 1819 lines, 72 offline tests via `verifyRecoverySet`. | 7-pillar FD security, manifest schema, lease generation checks, Case 50 (`CopyObject` valid metadata -> `PASS`), Case 51 (`CopyObject` missing metadata + missing `sourceKey` -> `FAIL`), Case 52/64/65 (size/hash mismatches -> `FAIL`), Case 57 (`PutObject CONFIRMED` -> `FAIL`), Case 68–70 (`Response` attachment checks). | Uses hand-crafted synthetic JSON rather than outputs from live `submitResponse()` + `performStagingCleanup()`; lacks tests for `PutObject` missing metadata fail-closed (#25), missing `invEntry.sha256` (#25), missing `responses` array (#25), `responseId`/`publicationAttemptId` mismatch on journal vs `Response` (#22, #23, #25). |
| [server/src/tests/causalFence/](file:///Users/anurag/Developer/paperless/server/src/tests/causalFence) | 7 suites (`slotCollision`, `fenceConflict`, `causalBarrier`, `ambiguousCommit`, `publicationIdentity`, `ledgerAtomicity`, `workerSafety`). | Pre-generated `responseId` and `publicationAttemptId` preserved on `Response` across txn retries (`publicationIdentity.test.js`); `StorageJournal.commitInTransaction` sets `COMMITTED` + `vacuumAt: null`, `performStagingCleanup` arms 7d `vacuumAt` on `PutObject` (`ledgerAtomicity.test.js`). | `publicationIdentity.test.js` only asserts `publicationAttemptId` on `Response`, **not** on `CopyObject` `StorageJournal`; zero file upload / Multer / stream error / `CopyObject` metadata tests. |
| Supporting Suites ([StorageService.test.js](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.test.js), [S3StorageProviderMinioConformance.test.js](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProviderMinioConformance.test.js), [storageJournalIntegration.test.js](file:///Users/anurag/Developer/paperless/server/src/controllers/storageJournalIntegration.test.js), [durableSubmissionReplicaSet.test.js](file:///Users/anurag/Developer/paperless/server/src/controllers/durableSubmissionReplicaSet.test.js)) | S3 unit mocks, MinIO SDK conformance, fault-injected journal integration, Express+Multer+ReplSet `submitResponse`. | Basic `StorageService` delegation; `StorageJournal` crash points `U01–U18`, `D01–D08` (using in-file mock adapter); `submitResponse` transaction rollback (`durableSubmissionReplicaSet.test.js` mocks `storageService.uploadFile` & `copyFile` to bypass real streaming!). | Because `durableSubmissionReplicaSet.test.js` mocks `storageService.uploadFile` (`lines 142-168`), Multer -> `responseController` -> `StorageService` streaming/hashing/TOCTOU/copy propagation has **zero** end-to-end test coverage. `StorageService.test.js` has zero stream fault, memory/buffering, retry, or multipart failure tests. |

---

## 3. Adversarial Test Suite Design & Engineering Rules

### 3.1 Proposed New Test Files & Placement
Following the repository's existing layout (`server/src/services/*.test.js`, `server/src/controllers/*.test.js`, `server/src/utils/*.test.js`), add **four focused Vitest suites** (zero modifications to existing suites unless updating regression assertions):

1. **`server/src/services/storageStreamingProvenance.test.js`** *(Unit & Deterministic Transport Fault Suite — No DB/Docker required)*
   - **Covers:** Tests #1 (storage layer), #2, #3 (storage/hashing layer), #4, #5, #6, #7, #8, #9, #10, #11, #12, #17, #18, #19, #20.
   - **Harness:** Injects custom `mockClient = { send: vi.fn(...) }` into `S3StorageProvider` / `s3Provider` (pattern matching [StorageService.test.js:122-139](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.test.js#L122-L139)), using real `fs.createReadStream`, real `crypto.createHash('sha256')` independent oracle, controlled slow/throttled `Readable` + backpressure consumer mocks, and real AWS SDK middleware/retry configuration inspection.
2. **`server/src/controllers/uploadToctouAndProvenance.test.js`** *(Disk/Multer TOCTOU, Express Upload & Replica-Set Journal Integration)*
   - **Covers:** Tests #1 (end-to-end disk Multer), #3 (HTTP `fileTypeFromFile` boundary documentation/check), #13, #14, #15, #16, #19 (controller/journal integration), #20 (controller + `StorageService` ambiguity handling), #21, #22, #23, #24 (runtime cleanup side).
   - **Harness:** Uses `startReplSet` / `stopReplSet` from [replSetHelper.js](file:///Users/anurag/Developer/paperless/server/src/testUtils/replSetHelper.js), Express + `multer.diskStorage` (real `/tmp` files), `supertest`, real `StorageService` (with mocked `s3Provider.client.send` tracking exact bytes received from `PutObjectCommand.input.Body` and `CopyObjectCommand`), and real `StorageJournal`, `Response`, `SubmissionReservation`.
3. **`server/src/utils/recoveryVerifierAdversarial.test.js`** *(Offline Cross-Store Verification & Staging-Cleanup Integrity)*
   - **Covers:** Tests #22/#23 (verifier correlation extension if implemented), #24 (cleaned staging set + real journal shapes), #25 (all fail-closed metadata invariants + documented pre-hardening checks).
   - **Harness:** Pure offline tempdir + `verifyRecoverySet()`, `DECISION_OUTCOMES`, `DIAGNOSTIC_CODES` (matching [recoveryVerifier.test.js](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.test.js)).
4. **`server/src/controllers/storageStreamingMinioE2E.test.js`** *(Optional Live MinIO Conformance Extension — Docker/MinIO on port 9010)*
   - **Covers:** Live S3/MinIO wire confirmation for #1, #3, #4 (streaming multi-MB upload), #6/#9 (Mid-upload socket/stream abort -> `GetObject`/`HeadObject` 404 or `AMBIGUOUS` reconciliation), #19 (multipart upload abort leaving zero committed metadata), #21–#24 (real MinIO `CopyObject` + `GetObject` SHA-256 verification + `performStagingCleanup` + generated recovery manifest verified by `verifyRecoverySet`).
   - **Harness:** [minioTestHelper.js](file:///Users/anurag/Developer/paperless/server/src/testUtils/minioTestHelper.js) + `replSetHelper.js`.

### 3.2 Mandatory Anti-Flakiness & Anti-Cheat Invariants
1. **No whole-file buffering cheat in Test #4:** Never rely solely on `process.memoryUsage().heapUsed` (which fluctuates with V8 GC). Instead, Test #4 MUST verify **three orthogonal invariants**:
   - **Causal interleaving:** The `s3Client.send` transport mock receives and hashes initial chunks from `command.input.Body` *before* the source `Readable` is allowed to emit its final chunk / `'end'` event (a buffering implementation like current `normalizePayload()` blocks waiting for `'end'` before ever calling `s3Client.send`, so the test deterministically catches it without timing flakiness!).
   - **Stream identity & backpressure:** `command.input.Body` is a `Readable` stream (not a whole-file `Buffer`), and pausing consumption pauses source generation (bounded outstanding chunks).
   - **Peak memory bound:** Stream a large payload (e.g., 64 MB synthesized lazily in 64 KB chunks—never pre-allocated as one 64 MB fixture buffer) and assert delta in `Buffer.poolSize` / `ArrayBuffers` / `external` / `rss` remains far below payload size (e.g., `< 16 MB` across a `64 MB` stream).
2. **Independent SHA-256 oracle:** Always compute expected digests independently from the *source fixture generator* or *exact bytes consumed by the mock S3 transport*, never by reusing production hashing helpers.
3. **Zero silent error suppression:** Tests asserting failure (#6–#10, #13–#15, #19–#20) must register `unhandledRejection` / stream `'error'` counters and assert explicit promise rejection + `StorageJournal` non-confirmed / non-committed status (`AMBIGUOUS` / `ABORTED` / `COMPENSATED` / absence of `CONFIRMED` & `COMMITTED` metadata).
4. **Honest AWS SDK retry modeling (#17–#18):** Never mock an imaginary retry loop inside `S3StorageProvider` if `S3StorageProvider` delegates retries to `@aws-sdk/client-s3` (`maxAttempts`). Either test actual `S3Client` behavior (against a local mock HTTP server or custom SDK `requestHandler`!) OR explicitly configure `S3_MAX_ATTEMPTS=1` vs `S3_MAX_ATTEMPTS=2` using `@aws-sdk/client-s3`'s real retry middleware so tests prove what SDK v3 actually does with a `Readable` body.

---

## 4. Detailed Specifications for All 25 Adversarial & Regression Tests

### Test 1: Disk-backed file upload hashes the exact uploaded chunks
- **Target Suite:** `uploadToctouAndProvenance.test.js` + `storageStreamingProvenance.test.js`
- **Baseline Gap Status:** **EXPOSES GAP-01 & GAP-02** (currently `responseController.js` reads disk file *twice* and `normalizePayload` buffers via `Buffer.concat`).
- **Setup & Mechanics:**
  - Create a real temporary PDF on disk (`%PDF-1.4\n...`) of non-trivial multi-chunk size (e.g., `256 KB + 777 bytes` so it spans multiple `64 KB` `fs.createReadStream` chunks).
  - Compute ground-truth SHA-256 independently chunk-by-chunk from the disk file (`oracleHash`, `oracleSize`).
  - Mock `s3Client.send` for `PutObjectCommand` to consume `cmd.input.Body` chunk-by-chunk, hash the *actually received* bytes inside the S3 transport spy, and record chunk boundaries.
  - Execute via `storageService.uploadFile(fs.createReadStream(tmpPath), ...)` **and** end-to-end via Express `POST /api/responses/:formId` with `multer.diskStorage`.
- **Assertions:**
  - Exact byte-for-byte identity between S3 transport-received bytes and `oracleHash`/`oracleSize`.
  - Returned/journaled `payloadHash === transportHash === oracleHash` and `payloadSize === transportSize === oracleSize`.
  - In `submitResponse()`, `fs.promises.readFile` / `fs.createReadStream` does **not** perform a second full payload read after validation header inspection (magic bytes read only header/single pass; staging upload hashes the exact stream sent to S3).

### Test 2: Buffer-backed upload hashes the exact uploaded buffer
- **Target Suite:** `storageStreamingProvenance.test.js` + `uploadToctouAndProvenance.test.js`
- **Baseline Gap Status:** Partially works via `normalizePayload(Buffer)` (`StorageService.js:21-25`) and `computeUploadedFileMeta` (`responseController.js:130-135`), but `uploadFile()` does not return `{ payloadSize, payloadHash }` to callers.
- **Setup & Mechanics:**
  - Construct a `Buffer` containing binary high-entropy bytes (`crypto.randomBytes(131072 + 19)` or PDF header + random body for controller path).
  - Run `storageService.uploadFile(buf, key, mime)` and verify `s3Client.send` receives the exact byte sequence.
- **Assertions:**
  - Transport-received bytes equal `buf` (`Buffer.compare(received, buf) === 0`).
  - Both returned metadata (under K.14.1.7.5 contract) and `StorageJournal` (`PutObject`) record exact `payloadSize === buf.length` and `payloadHash === sha256(buf)`.
  - Zero mutation of the input `buf`.

### Test 3: Empty file (0 bytes, `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`)
- **Target Suite:** `storageStreamingProvenance.test.js` + `uploadToctouAndProvenance.test.js`
- **Baseline Gap Status:** **CRITICAL BOUNDARY / GAP-04**:
  - `StorageService.uploadFile(Buffer.alloc(0))` and `StorageService.uploadFile(Readable.from([]))` produce `payloadSize: 0`, `payloadHash: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'`.
  - `StorageJournal` must store `payloadSize: 0` (number zero, **not** `null` coerced by `payloadSize || null`!).
  - At the HTTP boundary ([responseController.js:455-463](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L455-L463)), `fileTypeFromFile` rejects 0-byte uploads with HTTP `400` (`unrecognized file signature`).
- **Assertions:**
  - Part A (Storage layer, both `Buffer.alloc(0)` and empty `Readable.from([])`): transport receives `0` bytes; journal & returned metadata have strict `payloadSize === 0` (`typeof === 'number'`) and `payloadHash === 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'`.
  - Check downstream `CopyObject` (`storageService.copyFile(..., { payloadSize: 0, payloadHash: EMPTY_SHA256 })`): `options.payloadSize === 0` is stored as `0`, not coerced to `null` (verifies `typeof options.payloadSize === 'number'` guard).
  - Part B (HTTP controller boundary): 0-byte multipart file triggers HTTP `400`, zero S3 uploads, zero committed `StorageJournal` records.

### Test 4: Large file processed without whole-file buffering
- **Target Suite:** `storageStreamingProvenance.test.js` (and `storageStreamingMinioE2E.test.js`)
- **Baseline Gap Status:** **FAILS TODAY (GAP-02)** because `normalizePayload()` executes `Buffer.concat(chunks)` across the entire stream before calling `s3Provider.uploadFile()`.
- **Setup & Mechanics:**
  - Create a lazy generator `Readable` yielding `1024` chunks of `64 KB` each (`64 MB` total) with a small `highWaterMark: 65536`. Hold a gate (`chunkGate`) before emitting chunk `1024` so the stream cannot finish until released.
  - Inject a streaming mock `s3Client.send` handler that:
    1. Asserts `cmd.input.Body` is a `Readable` stream (`typeof body.pipe === 'function' && !Buffer.isBuffer(body)`).
    2. Begins reading chunks from `cmd.input.Body` immediately.
    3. Records `chunksConsumedBeforeSourceEnd` and releases `chunkGate` **only after** S3 transport has consumed the first `512` chunks (`32 MB`) while source has not ended!
    4. Tracks memory delta (`process.memoryUsage().arrayBuffers` / `heapUsed`).
- **Assertions:**
  - **Causal streaming proof:** S3 transport receives chunks (`>= 512` chunks) **before** source stream emits `'end'` (deadlocks/fails if `Buffer.concat` or `fs.promises.readFile` tries to buffer EOF first).
  - `Buffer.isBuffer(cmd.input.Body)` is `false`.
  - Peak in-flight buffered bytes / `arrayBuffers` delta during transfer stays `< 16 MB` for a `64 MB` file.
  - Final `payloadSize === 64 * 1024 * 1024` and `payloadHash === independentlyHashedStreamOracle`.

### Test 5: Multiple stream chunks (irregular boundaries, async delays, multi-type chunks)
- **Target Suite:** `storageStreamingProvenance.test.js`
- **Setup & Mechanics:**
  - Emit a `Readable` producing heterogeneously sized chunks (`1 byte`, `17 bytes`, `65537 bytes`, `3 bytes`, `4095 bytes`, `Uint8Array` slices, async `setImmediate`/`setTimeout(2ms)` pauses between pulls, non-zero byteOffset `Buffer.subarray` slices).
- **Assertions:**
  - Exact concatenation of transport-received chunks matches independent concatenation of emitted chunks.
  - `payloadSize` equals exact sum of byte lengths (not chunk count or UTF-8 string length).
  - `payloadHash` matches SHA-256 of the reassembled byte buffer (catches accidental UTF-8 decoding or `byteOffset` slice bugs!).

### Test 6: Source stream emits an error
- **Target Suite:** `storageStreamingProvenance.test.js` + `uploadToctouAndProvenance.test.js`
- **Baseline Gap Status:** **EXPOSES GAP-03** (`responseController.js:647` currently attaches `fileStream.on('error', () => {})`).
- **Setup & Mechanics:**
  - Case A (Storage layer): Source `Readable` emits 3 valid chunks (`192 KB`), then calls `stream.destroy(new Error('EIO: underlying disk read fault'))`.
  - Case B (Controller layer): Unlink or corrupt readability (`EACCES`/`EIO`) / inject read error on the active upload stream during `submitResponse()`.
- **Assertions:**
  - `storageService.uploadFile()` **rejects** with an error preserving root cause (never hangs, never resolves as success, never silently swallows).
  - Downstream S3 consumer receives abort/error signal and does not acknowledge completion (`PutObject` does not succeed silently).
  - `StorageJournal` does **NOT** reach `CONFIRMED` or `COMMITTED`; any created journal record is marked `AMBIGUOUS` (or aborted cleanly if pre-dispatch) with `errorDetails` populated.
  - `Response` document count is `0`; `SubmissionReservation` is released/rolled back.

### Test 7: Upload consumer fails before completion
- **Target Suite:** `storageStreamingProvenance.test.js`
- **Setup & Mechanics:**
  - Inject a `s3Client.send` implementation that pulls the first `2` chunks (`128 KB`) from `cmd.input.Body`, then rejects with `500 InternalError` / `ECONNRESET` while source `Readable` still has `8` unread chunks queued.
- **Assertions:**
  - `uploadFile()` rejects with the consumer error.
  - Source stream is cleaned up / destroyed (verify `'close'` event fires on source `Readable`, preventing leaked file descriptors!).
  - Journal never transitions to `CONFIRMED`; transitions to `AMBIGUOUS` with quarantine set.
  - Digest is **not** marked confirmed or emitted as valid provenance (links to Test #10).

### Test 8: Premature stream close (half-closed / destroyed without `'end'` and without prior error)
- **Target Suite:** `storageStreamingProvenance.test.js`
- **Baseline Gap Status:** **CRITICAL STREAMING TRAP**: In Node.js streams, `stream.destroy()` with *no error argument* emits `'close'` (`readableEnded === false`) WITHOUT emitting `'error'` or `'end'`. Naïve `for await` or `'end'`-only listeners can either treat `'close'` as EOF (returning a truncated partial hash!) or hang forever!
- **Setup & Mechanics:**
  - Emit 2 chunks (`100 KB` out of expected `500 KB`), then call `sourceStream.destroy()` (no `err` arg, so `'end'` never fires and `sourceStream.readableEnded === false`).
- **Assertions:**
  - Upload **MUST FAIL CLOSED** (reject with premature close / incomplete stream error).
  - It MUST NOT compute a truncated hash over the `100 KB` and mark `PutObject` `CONFIRMED`!
  - `StorageJournal` is never `CONFIRMED` or `COMMITTED`.

### Test 9: Upload promise rejects after consuming some bytes
- **Target Suite:** `storageStreamingProvenance.test.js` + `uploadToctouAndProvenance.test.js`
- **Setup & Mechanics:**
  - Consumer consumes `N` bytes (e.g., 3 out of 5 chunks, or all 5 chunks and then server closes TCP socket before returning HTTP 200 OK / `ETag`—such as `TimeoutError` or `RequestTimeout` after partial/full body transmission).
  - Also test **partial consumption followed by controller catch**: no subsequent `copyFile()` is attempted.
- **Assertions:**
  - `uploadFile()` rejects cleanly.
  - `StorageJournal` `PutObject` exists in `AMBIGUOUS` status (not `CONFIRMED`, not `COMMITTED`), reflecting potential partial/unacknowledged server state.
  - `copyFile()` is invoked `0` times.
  - No `Response` document is persisted.

### Test 10: Digest is not finalized on failed upload
- **Target Suite:** `storageStreamingProvenance.test.js`
- **Setup & Mechanics:**
  - Instrument hashing wrapper / Spy on `crypto.Hash.prototype.digest` (or a test-wrapped Hash transform whose `digest()` / finalized provenance publication hook records invocations) across failure scenarios #6 (source error), #7 (consumer reject), #8 (premature close), and #9 (post-consumption reject).
  - Verify both API return value and persisted `StorageJournal` state.
- **Assertions:**
  - Upload call throws/rejects so **no** finalized `{ payloadSize, payloadHash }` provenance object is returned to the caller.
  - `StorageJournal` either remains `AMBIGUOUS` without confirmed provenance OR explicitly clears/avoids committing finalized digest metadata; crucially, **zero** `CONFIRMED` or `COMMITTED` journal records hold a partial-stream hash, and no `CopyObject` journal receives a pre-failure digest.
  - Calling `hash.digest()` twice on a failed Node `crypto.Hash` is not leaked or falsely persisted as verified hash. *(Implementation design check: if `StorageService` transitions to streaming-during-upload, `payloadHash`/`payloadSize` must only be stamped/confirmed once the stream reaches verified `'end'` AND S3 acknowledges upload completion!)*

### Test 11: Byte count matches actual uploaded bytes (Never Trust Declared `file.size` or Multer Estimate)
- **Target Suite:** `uploadToctouAndProvenance.test.js` + `storageStreamingProvenance.test.js`
- **Baseline Gap Status:** **EXPOSES GAP-03**: [responseController.js:156](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L156) previously prioritized `file.size > 0 ? file.size : size`! And [responseController.js:738](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L738) writes `size: staged.item.file.size` into `Response.answers[].value.size`.
- **Setup & Mechanics:**
  - Case A: Inject a Multer-shaped `file` where `file.size` is spoofed/stale (e.g. `999999`), while the actual stream / file on disk contains `4096` bytes.
  - Case B: Stream emits multi-byte UTF-8 characters / binary sequences where `string.length !== Buffer.byteLength`.
- **Assertions:**
  - `StorageJournal` (`PutObject` and `CopyObject`) `payloadSize` equals **actual transmitted bytes (`4096`)**, NOT stale `file.size` (`999999`) or UTF-16 character length.
  - Under K.14.1.7.5, `Response.answers[].value.size` (or journal `payloadSize`) matches the true S3-uploaded byte count (and if `file.size` conflicts irreconcilably after disk write, mismatch is handled deterministically without recording corrupt `payloadSize`).

### Test 12: SHA-256 matches independently computed test fixture bytes
- **Target Suite:** `storageStreamingProvenance.test.js` + `uploadToctouAndProvenance.test.js`
- **Setup & Mechanics:**
  - Use known NIST/binary test vectors + pseudo-random seeded binary fixtures (including `\x00` null bytes, high-bit `0xFF`, CRLF/LF sequences, and valid PDF/PNG/JPEG binaries).
  - Precompute SHA-256 via an independent Python/Node `fs.readFileSync` one-liner/oracle in the test harness (never calling production `computeUploadedFileMeta` or `normalizePayload`).
- **Assertions:**
  - `StorageJournal.payloadHash` (64-char lowercase hex), S3 metadata `x-amz-meta-payload-hash` (when single-pass or post-header known, or verified checksum), and `CopyObject` `StorageJournal.payloadHash` match the independent SHA-256 oracle (`exact lowercase regex /^[0-9a-f]{64}$/`).

### Test 13: Source file is modified after stream has been opened (TOCTOU test)
- **Target Suite:** `uploadToctouAndProvenance.test.js`
- **Baseline Gap Status:** **CRITICAL EXPLOIT AGAINST CURRENT CODE (GAP-01)**: In current code, `computeUploadedFileMeta()` hashes content `A`, closes FD, and later `fs.createReadStream()` reads modified content `B`—producing `CopyObject.payloadHash = sha256(A)` while S3 actually contains `B`!
- **Setup & Mechanics:**
  - Write temporary valid PDF file `A` (`%PDF-1.4\n...ORIGINAL_PAYLOAD...`) to disk.
  - Pass magic-byte validation (`fileTypeFromFile`).
  - Use a deterministic trigger right **after** upload stream opens (or between validation/meta computation and S3 read, e.g., inside `recordStagedKey` hook or via paused/slow stream after `open` event) to overwrite bytes in-place (`fs.writeFileSync` / `fs.openSync` `O_WRONLY` write at offset `20` changing `ORIGINAL` -> `TAMPERED`).
- **Assertions (Invariant Required by K.14.1.7.5):**
  - **Either:** (Option A — Single-read pinned FD / stream-computed provenance): The bytes read, hashed, uploaded to S3 staging, and propagated to `CopyObject` are **mutually consistent** (`journal.payloadHash === sha256(actualUploadedBytes)` AND `journal.payloadSize === actualUploadedBytes.length`, so `CopyObject` NEVER commits `sha256(A)` alongside S3 bytes `B`!); **AND** if a validation-time digest was taken (or `O_RDWR` modification detected mid-stream against initial stat/hash), fail closed or propagate the exact uploaded hash without silent divergence.
  - Explicitly prove the pre-fix failure mode (`sha256(A)` paired with S3 payload `B`) **cannot occur**!

### Test 14: Source file is replaced (`unlink` + `rename`/`writeFile` new inode) before stream opens
- **Target Suite:** `uploadToctouAndProvenance.test.js`
- **Baseline Gap Status:** **EXPOSES GAP-01**: Currently `fileTypeFromFile(file.path)` + `computeUploadedFileMeta(file)` operate by path, then `submitResponse()` opens a brand-new path-based stream! Swapping the path via `fs.unlinkSync(path); fs.writeFileSync(path, maliciousBytes)` (or swapping in a smaller/executable file) bypasses Read 1 completely!
- **Setup & Mechanics:**
  - File `A` (valid PDF) is placed at `item.file.path` (`upload-<id>.tmp`).
  - Between ingress validation (`fileTypeFromFile` / `recordStagedKey`) and upload stream open (`fs.createReadStream` / `open`), replace `item.file.path` with a completely different file `B` (different inode, different bytes, different length; also test `unlink` without replacement -> `ENOENT`).
- **Assertions:**
  - **Inode pinning / single-FD invariant:** If K.14.1.7.5 pins an open file descriptor / compares `(dev, ino)` or hashes in a single opened FD from validation/read onward: either it continues reading the original pinned inode `A` (uploading & hashing `A`), OR it detects inode replacement (`dev`/`ino` mismatch) / `ENOENT` and **fails closed** (rejects upload, zero `CONFIRMED`/`COMMITTED` journal entries).
  - Under NO circumstance may `StorageJournal` claim `hash(A)` when S3 received `B`!
  - Unlink without replacement fails closed with `ENOENT` (does **not** return `payloadHash: null` and proceed, nor treat silent error as `0` bytes!).

### Test 15: Source file is truncated during reading
- **Target Suite:** `uploadToctouAndProvenance.test.js`
- **Baseline Gap Status:** **EXPOSES GAP-01 & GAP-03**: Currently `computeUploadedFileMeta()` reads `fileSize_A` (e.g. `256 KB`), then `fs.createReadStream()` reads a truncated `32 KB` file and uploads `32 KB` to S3 while `CopyObject` claims `fileSize_A` (`256 KB`)!
- **Setup & Mechanics:**
  - Create `256 KB` valid PDF on disk (`stat.size === 262144`).
  - Once first chunk (`64 KB`) is read from the stream, call `fs.truncateSync(file.path, 32768)` while the rest of the stream is still reading.
- **Assertions:**
  - Either fails closed due to byte-count mismatch against expected/statted file length (`65536` or `32768 !== 262144`), **OR** never propagates `262144` / `sha256(256KB)` into `CopyObject` when only `65536` bytes reached S3!
  - Verify `StorageJournal` does NOT contain `COMMITTED` `CopyObject` with `payloadSize: 262144` when S3 holds `<= 65536` bytes.
  - Also test controller boundary when file is truncated to `0` bytes after validation: fails closed with no committed `Response`.

### Test 16: Two upload attempts use different source bytes (No Cross-Attempt / Cross-File State Leakage)
- **Target Suite:** `uploadToctouAndProvenance.test.js` + `storageStreamingProvenance.test.js`
- **Setup & Mechanics:**
  - Submit (or call `uploadFile`) **Attempt 1** with Payload `X` (e.g. `PDF-X`, 2048 bytes) — let it either fail mid-flight (invalid lease / S3 failure) OR succeed cleanly.
  - Immediately execute **Attempt 2** (under same `formId`, or same `idempotencyKey` after failure, or second file in a multi-file upload, or concurrent Promise.all uploads) with Payload `Y` (different content and size, `PDF-Y`, 4096 bytes).
- **Assertions:**
  - Attempt 1 and Attempt 2 derive strictly isolated `operationId`, `stagingKey`, `finalKey`, `publicationAttemptId`, `payloadSize`, and `payloadHash`.
  - Attempt 2's `PutObject` and `CopyObject` journals carry `sha256(Y)` and `4096`, NEVER contaminated by `X`'s cached hash/buffer/stream or Attempt 1's `publicationAttemptId`.
  - Under same `idempotencyKey` when Attempt 1 **committed** Payload `X` and Attempt 2 submits Payload `Y`: returns `409 Conflict` (`Idempotency key was previously used with a different submission payload`).

### Test 17: Retry does not reuse a consumed stream
- **Target Suite:** `storageStreamingProvenance.test.js`
- **Baseline Gap Status:** **CRITICAL NODE STREAM INVARIANT**: A Node `Readable` is single-use. If retry re-passes the same `Readable` instance into `PutObjectCommand` after bytes were already drained on Attempt 1, Attempt 2 either sends `0` bytes (silent data loss!) or hangs/errors.
- **Setup & Mechanics:**
  - Pass a `Readable` source stream into `storageService.uploadFile(stream, ...)`.
  - Consumer consumes `128 KB` (`2` chunks) and throws a transient error (`503 SlowDown` or `ECONNRESET`).
  - Attempt a retry:
    - Case A (Same consumed `Readable` passed again by caller / naive retry wrapper): Assert either immediate explicit error (refusing already-consumed/errored stream — **never** silently sending `0` bytes and finalizing `e3b0c442...`!)
    - Case B (Proper factory/re-opened fresh stream / file path retry): Caller provides fresh `Readable` / path-backed reopen on Attempt 2 with **fresh `operationId`**. Consumer receives **all** bytes from offset `0` (`hash(Attempt 2) === oracleHash`, `size === oracleSize`).
- **Assertions:**
  - Attempt 2 never sends `0` bytes for a non-empty file when handed an already-consumed stream.
  - If caller retries safely by supplying a fresh stream/file-backed factory, Attempt 2 receives 100% of bytes and gets a distinct `operationId` (Attempt 1 remains `AMBIGUOUS` for reconciliation compensation; Attempt 2 becomes `CONFIRMED`).

### Test 18: Internal SDK retry behavior is represented honestly
- **Target Suite:** `storageStreamingProvenance.test.js`
- **Baseline Gap Status:** **HONESTY & TOPOLOGY FIDELITY CHECK**: [S3StorageProvider.js:79-88](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L79-L88) instantiates `@aws-sdk/client-s3` `S3Client` with `maxAttempts = parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1`.
- **Setup & Mechanics:**
  - Test against a **real `S3Client`** configured with a custom deterministic `requestHandler` (in `@aws-sdk/client-s3`'s real middleware/Smithy pipeline — *not* by faking `mockClient.send = vi.fn()` which completely bypasses AWS SDK's retry middleware!):
    - Subcase 18a (Default/Hardened `S3_MAX_ATTEMPTS=1` — streaming safety): `requestHandler.handle()` consumes stream chunks and throws `503 ServiceUnavailable` (`$retryable`). Assert `requestHandler.handle` is called **exactly 1 time** (`attempts === 1`) — proving AWS SDK does **not** silently retry a consumed stream when `maxAttempts === 1`!
    - Subcase 18b (Misconfigured/Adversarial `S3_MAX_ATTEMPTS=3` with `Readable` vs `Buffer`):
      - With a non-seekable `Readable` stream, demonstrate honestly what AWS SDK v3 `retryMiddleware` actually does (`Non-retryable` / `NotRetryable` because stream body cannot be rewound, OR fails rather than corrupting/truncating on attempt 2), whereas with a `Buffer` `requestHandler` is invoked multiple times before succeeding/failing.
- **Assertions:**
  - `S3StorageProvider` defaults to `maxAttempts === 1` (verify `s3Provider.client.config.maxAttempts()` resolves to `1`).
  - Streaming uploads must enforce `maxAttempts === 1` (or pass explicit non-retried per-request config) so SDK internal retry never conflicts with `StorageJournal` 1-to-1 `operationId` state machine!
  - Zero fabricated "fake retry loop" mocks inside unit tests that misrepresent `@aws-sdk/client-s3`.

### Test 19: Multipart failure does not produce committed metadata
- **Target Suite:** `storageStreamingProvenance.test.js` + `uploadToctouAndProvenance.test.js` (+ `storageStreamingMinioE2E.test.js`)
- **Setup & Mechanics:**
  - Model both **multipart layers** honestly present in this architecture:
    - **19a (HTTP `multipart/form-data` failure in `handleMultipartUpload` / `submitResponse`)**: Client sends malformed/aborted multipart HTTP stream, exceeds part limits (`MAX_UPLOAD_FILE_SIZE`), fails validation on File 2 after File 1 was staged to S3, or aborts during promotion `copyFile`.
    - **19b (S3 MultipartUpload / chunked stream failure, if/when `@aws-sdk/lib-storage` or `UploadPart`/`CompleteMultipartUpload` / `MULTIPART_UPLOAD` journal type is used)**: Simulate failure of `UploadPart` #2 or `CompleteMultipartUpload` rejection after `CreateMultipartUpload` + `UploadPart` #1 succeeded, and assert `abortMultipartUpload` cleanup.
- **Assertions:**
  - Zero `Response` documents with `commitStatus: 'committed'` exist in MongoDB.
  - Zero `StorageJournal` records (`PutObject`, `MultipartUpload`, or `CopyObject`) reach `status: 'COMMITTED'`.
  - Any already-staged S3 keys (`staging/...`) are scheduled/triggered for release/reconciliation compensation, leaving no orphaned `COMMITTED` metadata pointing to missing/partial parts.

### Test 20: Ambiguous upload outcome is not incorrectly marked successful
- **Target Suite:** `storageStreamingProvenance.test.js` + `uploadToctouAndProvenance.test.js`
- **Setup & Mechanics:**
  - Trigger transport errors that make remote state uncertain after payload transmission:
    - `TimeoutError` from `createCancelableTimeoutSignal` (`S3_UPLOAD_TIMEOUT_MS` elapsed after sending body),
    - `AbortError` from client disconnect (`uploadAbortController.abort()`),
    - `ECONNRESET` / `socket hang up` after body flushed,
    - Post-upload `headObject` verification mismatch when `options.verifyObject: true` (`contentLength !== payloadSize`),
    - HTTP 500/503 returned after PUT.
- **Assertions:**
  - `storageService.uploadFile()` **rejects** (never treats abort/timeout as clean no-op).
  - `StorageJournal` (`PutObject`) is **NOT** `CONFIRMED` and **NOT** `COMMITTED`; it MUST be `status: 'AMBIGUOUS'` with `quarantinedUntil > now` and `errorDetails` populated.
  - Calling `checkDurableDatastoreDrain()` while this `AMBIGUOUS` journal exists returns `isDrained: false`.
  - `submitResponse()` aborts before entering `CopyObject` or MongoDB `withRequiredTransaction()`, does **NOT** trigger premature staging deletion while quarantined (`quarantinedUntil > now`), and does **NOT** mark `Response` committed.

### Test 21: Successful staging upload propagates exact size and hash into CopyObject
- **Target Suite:** `uploadToctouAndProvenance.test.js` (+ `storageStreamingMinioE2E.test.js`)
- **Setup & Mechanics:**
  - Submit multi-attachment HTTP `POST /api/responses/:formId` containing two valid files (e.g. a `.pdf` of `37,111` bytes and a `.png` of `9,421` bytes) via `multer.diskStorage`.
  - Capture the actual bytes received on S3 `PutObjectCommand` for each `staging/...` key, verify `CopyObjectCommand` copies `CopySource: <bucket>/staging/...` -> `forms/<formId>/responses/...`, and inspect MongoDB `StorageJournal` records.
- **Assertions:**
  - For each attachment:
    - `PutObject` journal (`destinationKey: staging/...`) has `payloadSize === actualS3Bytes.length`, `payloadHash === sha256(actualS3Bytes)`.
    - `CopyObject` journal (`sourceKey: staging/...`, `destinationKey: forms/.../responses/...`) has **identical** `payloadSize` and `payloadHash` propagated from the staging upload's actual uploaded byte provenance (NOT hardcoded, NOT `null`, NOT stale `file.size`).
    - `CopyObject` journal ends in `status: 'COMMITTED'` with `vacuumAt: null`.

### Test 22: CopyObject destination journal retains correct response ID
- **Target Suite:** `uploadToctouAndProvenance.test.js`
- **Setup & Mechanics:**
  - Execute full `submitResponse()` including:
    1. Multi-attachment upload (`2` files promoted via `CopyObject`), AND
    2. `withRequiredTransaction` transient write-conflict (`TransientTransactionError`) triggering callback retry (combining real file promotion with [fencingVerification.test.js](file:///Users/anurag/Developer/paperless/server/src/controllers/fencingVerification.test.js) / [publicationIdentity.test.js](file:///Users/anurag/Developer/paperless/server/src/tests/causalFence/publicationIdentity.test.js) retry behavior!).
  - Query all `StorageJournal` documents for `destinationKey` matching each canonical `forms/.../responses/...` key.
- **Assertions:**
  - Every `CopyObject` journal created (already set at `DISPATCHED` via `options.responseId` AND re-verified at `COMMITTED` via `StorageJournal.commitInTransaction`) has `journal.responseId.toString() === createdResponse._id.toString()`.
  - Even across `withRequiredTransaction` callback retries (`attemptCount === 2`), `createdResponse._id` matches the pre-generated `responseId` on the `CopyObject` journal (`journal.responseId === createdResponse._id`), never `null` and never belonging to another `Response` on the same `Form`.

### Test 23: CopyObject destination journal retains correct publication attempt ID
- **Target Suite:** `uploadToctouAndProvenance.test.js` (+ `recoveryVerifierAdversarial.test.js`)
- **Baseline Gap Status:** **WILL FAIL UNTIL K.14.1.7.5 IMPLEMENTS GAP-05**:
  - Currently [responseController.js:591](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L591) creates `publicationAttemptId = crypto.randomUUID()`, saves it to `Response.publicationAttemptId` ([response.js:48](file:///Users/anurag/Developer/paperless/server/src/models/response.js#L48)), yet:
    - [storageJournal.js](file:///Users/anurag/Developer/paperless/server/src/models/storageJournal.js#L34-L144) lacks a `publicationAttemptId` schema path;
    - [responseController.js:711-719](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L711-L719) omits `publicationAttemptId` when calling `storageService.copyFile(...)`;
    - [StorageService.copyFile()](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L264-L280) and [StorageJournal.commitInTransaction()](file:///Users/anurag/Developer/paperless/server/src/models/storageJournal.js#L316-L342) do not persist/verify `publicationAttemptId`.
- **Setup & Mechanics:**
  - Submit an attachment upload via `submitResponse()`, and also test direct `storageService.copyFile(..., { responseId, publicationAttemptId })` + `StorageJournal.commitInTransaction(...)`, plus sequential failed-attempt -> fresh-attempt scenario (`Attempt A` fails prior to commit; `Attempt B` succeeds).
- **Assertions (Required Target Behavior):**
  - `CopyObject` `StorageJournal` persists `publicationAttemptId` (non-empty UUID string).
  - `copyJournal.publicationAttemptId === committedResponse.publicationAttemptId`.
  - If Attempt A failed/rolled back after `CopyObject` `CONFIRMED` with `attemptA_Id`, and Attempt B succeeded with `attemptB_Id`, Attempt B's `COMMITTED` `CopyObject` journal holds `attemptB_Id`, NEVER `attemptA_Id` (`commitInTransaction` scoped by `responseId`/`publicationAttemptId` prevents cross-attempt hijacking!).

### Test 24: Staging cleanup after successful promotion does not invalidate recovery verification
- **Target Suite:** `uploadToctouAndProvenance.test.js` + `recoveryVerifierAdversarial.test.js`
- **Baseline Nuance Documented:**
  - Promotion creates: (1) `PutObject` on `stagingKey`, (2) `CopyObject` on `finalKey` (`sourceKey: stagingKey`, `payloadSize`, `payloadHash`, `responseId`, `publicationAttemptId`).
  - Transaction transitions `CopyObject` -> `COMMITTED` (`vacuumAt: null`) and Reservation -> `finalized`.
  - `SubmissionReservationManager.performStagingCleanup()` deletes `stagingKey` from S3 (`storageService.deleteFile(stagingKey)`) and arms 7-day `vacuumAt` on the staging `PutObject` ([submissionReservationManager.js:1374-1396](file:///Users/anurag/Developer/paperless/server/src/utils/submissionReservationManager.js#L1374-L1396)).
  - **Key Verification Point:** In [recoveryVerifier.js:1215](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.js#L1215), because `CopyObject` carries matching `payloadSize` & `payloadHash`, `hasVerifiedSize && hasVerifiedHash` is `true`, so deleting `stagingKey` from S3 inventory does **not** trigger `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`.
  - **CRITICAL TRAP TO TEST (#24b):** Right now `performStagingCleanup` updates `PutObject` (`vacuumAt: +7d`) while leaving `PutObject.status === 'CONFIRMED'`. However, [recoveryVerifier.js:950-959](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.js#L950-L959) rejects ANY `PutObject` in `mongoData.storageJournals` whose status is `'CONFIRMED'` (`UNRESOLVED_JOURNAL_OPERATIONS`, Case 57!). Test #24 MUST verify BOTH:
    - **24a (Promotion + Staging Deletion):** `performStagingCleanup()` deletes `staging/...` from S3/MinIO, preserves `forms/.../responses/...` with unchanged bytes/SHA-256, keeps `CopyObject` `COMMITTED` (`vacuumAt: null`), passes `checkDurableDatastoreDrain()`, and passes `verifyRecoverySet()` when `storageJournals` contains the `COMMITTED` `CopyObject` + terminal/cleaned staging records (`COMPENSATED`/`DeleteObject CONFIRMED`) with `stagingKey` absent from `inventory.json`.
    - **24b (Real Backup Serialization Bridge Check):** Build the `mongo/backup.json` + `minio/inventory.json` directly from the live DB state post-`performStagingCleanup()`! This proves whether staging `PutObject` (`status: 'CONFIRMED', vacuumAt != null`) was properly transitioned/exported (e.g. `COMPENSATED` on cleanup or filtered/terminalized during backup capture) so real post-cleanup backups actually `PASS` `verifyRecoverySet()`! *(Flagged as a K.14.1.7.5 integration check!)*

### Test 25: Missing or incorrect metadata continues to fail closed
- **Target Suite:** `recoveryVerifierAdversarial.test.js` + `uploadToctouAndProvenance.test.js`
- **Setup & Mechanics (Matrix covering every fail-closed condition):**
  - **25a:** `CopyObject` (`COMMITTED`) missing `payloadSize` or `payloadHash` when staging `sourceKey` was deleted (absent from `inventory.json`) -> `FAIL` (`JOURNAL_REFERENCE_MISSING_FROM_INVENTORY`). *(Regression against K.14.1.7.4 Case 51)*
  - **25b:** `CopyObject` (`COMMITTED`) with wrong `payloadSize` (including `0` vs `1024`, or `1024` vs `0`) -> `FAIL` (`JOURNAL_PAYLOAD_SIZE_MISMATCH`).
  - **25c:** `CopyObject` (`COMMITTED`) with wrong `payloadHash` (1-hex-char bitflip from inventory `sha256`) -> `FAIL` (`JOURNAL_PAYLOAD_HASH_MISMATCH`).
  - **25d:** `PutObject` (`COMMITTED`) with missing `payloadSize: null` or `payloadHash: null` -> **MUST `FAIL` closed** (currently **GAP-06 False-PASS** in `recoveryVerifier.js:1190-1212`—test must assert fail-closed under K.14.1.7.5!).
  - **25e:** Inventory entry missing `sha256` (`sha256: undefined` / `""` / invalid non-64-hex string) when verifying `COMMITTED` `PutObject`/`CopyObject` -> **MUST `FAIL` closed** (currently **GAP-06 False-PASS** at `recoveryVerifier.js:1203`!).
  - **25f:** `Response` attachment cross-check where committed `StorageJournal` has mismatched `responseId` (`journal.responseId !== resp._id`) or mismatched `publicationAttemptId` -> **MUST `FAIL` closed** (currently **GAP-06 False-PASS** at `recoveryVerifier.js:1309-1317`!).
  - **25g:** Missing `mongoData.responses` array in `backup.json` -> **MUST `FAIL` closed** (`MALFORMED_MONGO_BACKUP`, currently **GAP-06 False-PASS** at `recoveryVerifier.js:1287`!).
  - **25h:** Malformed `payloadSize` (negative `-1`, float `12.5`, string `"1024"`) or `payloadHash` (non-string `12345`, wrong length `"deadbeef"`) in `StorageJournal` or `inventory.json` -> `FAIL` closed at schema/verifier boundary (`StorageJournal` `validateSync()` + `verifyRecoverySet()`).

---

## 5. Concrete Vitest Test Code Skeletons

> **Contract Marker Convention:** Code skeletons follow exact imports, Mongoose models, `startReplSet`/`stopReplSet`, `S3StorageProvider`, `StorageService`, and `verifyRecoverySet` helpers observed in the repository. Comments marked `// K.14.1.7.5 contract:` indicate assertions/fields that K.14.1.7.5 remediation must satisfy (and which intentionally expose pre-fix defects #4, #6–#10, #13–#15, #21, #23, #25d–g if executed against unpatched baseline).

### 5.1 Suite 1: `server/src/services/storageStreamingProvenance.test.js` (Covers Tests #1b, #2, #3a, #4, #5, #6, #7, #8, #9, #10, #11a, #12, #17, #18, #19b, #20a)

```javascript
/**
 * Phase 2D.1K.14.1.7.5 — Streaming Byte Provenance & Consumer Fault-Injection Suite
 * Target file: server/src/services/storageStreamingProvenance.test.js
 * Covers specs: #2, #3 (storage), #4, #5, #6, #7, #8, #9, #10, #11 (stream), #12, #17, #18, #19 (S3 multipart), #20
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Readable, PassThrough } from 'stream';
import { S3Client } from '@aws-sdk/client-s3';
import storageService from './StorageService.js';
import s3Provider, { S3StorageProvider } from './S3StorageProvider.js';

const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const sha256Oracle = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const drainBodyAndHash = async (body, { onChunk } = {}) => {
  if (Buffer.isBuffer(body)) {
    if (onChunk) await onChunk(body, 0);
    return { size: body.length, hash: sha256Oracle(body), chunks: [body], wasBuffer: true };
  }
  const hash = crypto.createHash('sha256');
  const chunks = [];
  let size = 0;
  let index = 0;
  for await (const raw of body) {
    const chunk = Buffer.isBuffer(raw) ? raw : Buffer.from(raw);
    hash.update(chunk);
    chunks.push(chunk);
    size += chunk.length;
    if (onChunk) await onChunk(chunk, index);
    index += 1;
  }
  return { size, hash: hash.digest('hex'), chunks, wasBuffer: false };
};

describe('Phase 2D.1K.14.1.7.5: Storage Streaming Provenance & Adversarial Faults', () => {
  const originalClient = s3Provider.client;
  const originalBucket = s3Provider.bucket;
  const originalIsMock = s3Provider.isMock;
  const tempFiles = [];

  beforeEach(() => {
    s3Provider.bucket = 'test-paperless-bucket';
    s3Provider.isMock = false;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    s3Provider.client = originalClient;
    s3Provider.bucket = originalBucket;
    s3Provider.isMock = originalIsMock;
    for (const f of tempFiles.splice(0)) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  });

  it('T01 (storage-fs): Disk-backed Readable hashes the exact uploaded chunks without double-read', async () => {
    const tmpPath = path.join(os.tmpdir(), `prov-t01-${crypto.randomUUID()}.bin`);
    const rawBytes = crypto.randomBytes(256 * 1024 + 777); // spans >4 default 64KB chunks
    fs.writeFileSync(tmpPath, rawBytes);
    tempFiles.push(tmpPath);

    const expectedHash = sha256Oracle(rawBytes);
    let transportResult;

    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        transportResult = await drainBodyAndHash(cmd.input.Body);
        return { ETag: '"etag-t01"' };
      })
    };

    const result = await storageService.uploadFile(
      fs.createReadStream(tmpPath),
      'staging/forms/f1/l1/t01.bin',
      'application/octet-stream',
      { returnMetadata: true }
    );

    expect(transportResult.size).toBe(rawBytes.length);
    expect(transportResult.hash).toBe(expectedHash);
    // K.14.1.7.5 contract: uploadFile returns or attaches exact streamed provenance
    expect(result.payloadSize).toBe(rawBytes.length);
    expect(result.payloadHash).toBe(expectedHash);
  });

  it('T02: Buffer-backed upload hashes the exact uploaded buffer', async () => {
    const buf = crypto.randomBytes(131072 + 19);
    const expectedHash = sha256Oracle(buf);
    let capturedBytes;

    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        const drained = await drainBodyAndHash(cmd.input.Body);
        capturedBytes = Buffer.concat(drained.chunks);
        return { ETag: '"etag-t02"' };
      })
    };

    const result = await storageService.uploadFile(
      buf,
      'staging/forms/f1/l1/t02.bin',
      'application/octet-stream',
      { returnMetadata: true }
    );

    expect(Buffer.compare(capturedBytes, buf)).toBe(0);
    expect(result.payloadSize).toBe(buf.length);
    expect(result.payloadHash).toBe(expectedHash);
  });

  it('T03: Empty file (0 bytes) produces payloadSize === 0 and SHA-256 e3b0c44... for both Buffer and Stream', async () => {
    const emptySeen = [];
    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        emptySeen.push(await drainBodyAndHash(cmd.input.Body));
        return { ETag: '"etag-empty"' };
      })
    };

    const resBuf = await storageService.uploadFile(
      Buffer.alloc(0),
      'staging/forms/f1/l1/empty-buf.bin',
      'application/octet-stream',
      { returnMetadata: true }
    );
    const resStream = await storageService.uploadFile(
      Readable.from([]),
      'staging/forms/f1/l1/empty-stream.bin',
      'application/octet-stream',
      { returnMetadata: true }
    );

    expect(resBuf.payloadSize).toBe(0);
    expect(resBuf.payloadHash).toBe(EMPTY_SHA256);
    expect(resStream.payloadSize).toBe(0);
    expect(resStream.payloadHash).toBe(EMPTY_SHA256);
    expect(emptySeen[0].size).toBe(0);
    expect(emptySeen[1].size).toBe(0);
  });

  it('T04: Large file (64 MB) streams incrementally to S3 consumer without whole-file buffering', async () => {
    const TOTAL_CHUNKS = 1024;
    const CHUNK_SIZE = 64 * 1024; // 64 MB total
    const expectedOracle = crypto.createHash('sha256');

    let gateReleased = false;
    let releaseGate;
    const gatePromise = new Promise((resolve) => {
      releaseGate = () => {
        gateReleased = true;
        resolve();
      };
    });

    let emittedChunks = 0;
    let sourceEnded = false;
    const lazyLargeStream = new Readable({
      highWaterMark: CHUNK_SIZE,
      async read() {
        if (emittedChunks >= TOTAL_CHUNKS) {
          sourceEnded = true;
          this.push(null);
          return;
        }
        // Hold final chunk until transport proves it has already started consuming earlier chunks!
        if (emittedChunks === TOTAL_CHUNKS - 1 && !gateReleased) {
          await gatePromise;
        }
        const chunk = Buffer.allocUnsafe(CHUNK_SIZE);
        chunk.writeUInt32BE(emittedChunks, 0);
        expectedOracle.update(chunk);
        emittedChunks += 1;
        this.push(chunk);
      }
    });

    let transportChunksBeforeEnd = 0;
    let sawBufferBody = true;
    const memBefore = process.memoryUsage().arrayBuffers;
    let peakArrayBufferDelta = 0;
    let transportResult;

    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        sawBufferBody = Buffer.isBuffer(cmd.input.Body);
        transportResult = await drainBodyAndHash(cmd.input.Body, {
          onChunk: async (_chunk, idx) => {
            if (!sourceEnded) transportChunksBeforeEnd += 1;
            const delta = Math.max(0, process.memoryUsage().arrayBuffers - memBefore);
            if (delta > peakArrayBufferDelta) peakArrayBufferDelta = delta;
            if (idx === 512) releaseGate();
          }
        });
        return { ETag: '"etag-64mb"' };
      })
    };

    const result = await storageService.uploadFile(
      lazyLargeStream,
      'staging/forms/f1/l1/large-64mb.bin',
      'application/octet-stream',
      { returnMetadata: true, timeoutMs: 25000 }
    );

    const oracleDigest = expectedOracle.digest('hex');
    expect(sawBufferBody).toBe(false); // Fails immediately if normalizePayload Buffer.concat ran
    expect(transportChunksBeforeEnd).toBeGreaterThanOrEqual(512);
    expect(peakArrayBufferDelta).toBeLessThan(16 * 1024 * 1024);
    expect(transportResult.size).toBe(TOTAL_CHUNKS * CHUNK_SIZE);
    expect(result.payloadSize).toBe(TOTAL_CHUNKS * CHUNK_SIZE);
    expect(result.payloadHash).toBe(oracleDigest);
  });

  it('T05 & T12: Multiple heterogeneous chunks (including Uint8Array, subarrays, async gaps) match SHA-256 oracle', async () => {
    const rawParts = [
      Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d]),
      crypto.randomBytes(17),
      crypto.randomBytes(65537).subarray(10, 40999), // non-zero byteOffset slice
      new Uint8Array([0x00, 0xff, 0xfe, 0x0a, 0x0d]),
      crypto.randomBytes(3),
      crypto.randomBytes(128 * 1024 + 5)
    ];
    const fullExpected = Buffer.concat(rawParts.map((p) => Buffer.from(p.buffer, p.byteOffset, p.byteLength)));
    const expectedHash = sha256Oracle(fullExpected);

    let idx = 0;
    const irregularStream = new Readable({
      read() {
        if (idx >= rawParts.length) {
          this.push(null);
          return;
        }
        const next = rawParts[idx++];
        setTimeout(() => this.push(next), 2);
      }
    });

    let transportRes;
    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        transportRes = await drainBodyAndHash(cmd.input.Body);
        return { ETag: '"etag-t05"' };
      })
    };

    const result = await storageService.uploadFile(
      irregularStream,
      'staging/forms/f1/l1/t05.pdf',
      'application/pdf',
      { returnMetadata: true }
    );

    expect(transportRes.size).toBe(fullExpected.length);
    expect(transportRes.hash).toBe(expectedHash);
    expect(result.payloadSize).toBe(fullExpected.length);
    expect(result.payloadHash).toBe(expectedHash);
  });

  it('T06: Source stream emitting error aborts upload cleanly without silent swallow', async () => {
    let chunkNo = 0;
    const failingSource = new Readable({
      read() {
        if (chunkNo < 3) {
          chunkNo += 1;
          this.push(crypto.randomBytes(32768));
          return;
        }
        this.destroy(new Error('EIO: simulated disk sector failure'));
      }
    });

    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        await drainBodyAndHash(cmd.input.Body);
        return { ETag: '"should-not-succeed"' };
      })
    };

    await expect(
      storageService.uploadFile(failingSource, 'staging/forms/f1/l1/t06.bin', 'application/octet-stream')
    ).rejects.toThrow(/EIO|sector failure|stream|aborted/i);
  });

  it('T07: Upload consumer failing mid-stream destroys source stream and propagates rejection', async () => {
    let sourceClosed = false;
    let pushed = 0;
    const infiniteSource = new Readable({
      read() {
        pushed += 1;
        this.push(crypto.randomBytes(65536));
      },
      destroy(err, cb) {
        sourceClosed = true;
        cb(err);
      }
    });
    infiniteSource.on('close', () => {
      sourceClosed = true;
    });

    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        const body = cmd.input.Body;
        if (typeof body.pipe === 'function') {
          let seen = 0;
          for await (const _chunk of body) {
            seen += 1;
            if (seen === 2) {
              if (typeof body.destroy === 'function') body.destroy(new Error('Consumer reset'));
              throw Object.assign(new Error('ECONNRESET: S3 consumer dropped'), { code: 'ECONNRESET' });
            }
          }
        }
        throw Object.assign(new Error('ECONNRESET: S3 consumer dropped'), { code: 'ECONNRESET' });
      })
    };

    await expect(
      storageService.uploadFile(infiniteSource, 'staging/forms/f1/l1/t07.bin', 'application/octet-stream')
    ).rejects.toThrow(/ECONNRESET/);

    expect(pushed).toBeGreaterThanOrEqual(2);
    expect(sourceClosed).toBe(true);
  });

  it('T08: Premature stream close (destroy() with no error) fails closed and never produces partial digest', async () => {
    let emitted = 0;
    const truncatedNoErrorStream = new Readable({
      read() {
        if (emitted < 2) {
          emitted += 1;
          this.push(crypto.randomBytes(16384));
          return;
        }
        // Destroy with NO error -> 'close' fires without 'end' or 'error'
        this.destroy();
      }
    });

    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        const res = await drainBodyAndHash(cmd.input.Body);
        return { ETag: '"should-not-accept-truncated"', res };
      })
    };

    // K.14.1.7.5 contract: premature close (readableEnded === false) MUST reject!
    await expect(
      storageService.uploadFile(
        truncatedNoErrorStream,
        'staging/forms/f1/l1/t08.bin',
        'application/octet-stream',
        { returnMetadata: true }
      )
    ).rejects.toThrow(/premature|closed|truncated|aborted|ended/i);
  });

  it('T09 & T10: Upload rejection after consuming partial bytes never finalizes or exposes a digest', async () => {
    const origCreateHash = crypto.createHash;
    const finalizedDigests = [];
    vi.spyOn(crypto, 'createHash').mockImplementation((alg) => {
      const h = origCreateHash(alg);
      const origDigest = h.digest.bind(h);
      h.digest = (...args) => {
        const res = origDigest(...args);
        finalizedDigests.push(res);
        return res;
      };
      return h;
    });

    const source = Readable.from([crypto.randomBytes(8192), crypto.randomBytes(8192), crypto.randomBytes(8192)]);

    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        // Consumer drains partial/full bytes, then fails before HTTP acknowledgment
        await drainBodyAndHash(cmd.input.Body);
        const timeoutErr = new Error('Socket timeout after body upload');
        timeoutErr.name = 'TimeoutError';
        throw timeoutErr;
      })
    };

    let resolvedMetadata = null;
    await expect(
      storageService
        .uploadFile(source, 'staging/forms/f1/l1/t09.bin', 'application/octet-stream', { returnMetadata: true })
        .then((res) => {
          resolvedMetadata = res;
          return res;
        })
    ).rejects.toThrow(/Socket timeout/);

    expect(resolvedMetadata).toBeNull();
    // K.14.1.7.5 contract: streaming hasher only invokes hash.digest() on clean EOF + consumer completion;
    // failing uploads MUST NOT finalize or publish a partial/unacknowledged digest.
    expect(finalizedDigests).toHaveLength(0);
  });

  it('T11: Byte count matches actual uploaded bytes (ignores spoofed length hints)', async () => {
    const payload = Buffer.from('%PDF-1.4\n\u20AC-multibyte-\x00\xff\n%%EOF\n', 'utf8'); // utf8 byte length > string.length
    const s = new PassThrough();
    s.end(payload);

    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        await drainBodyAndHash(cmd.input.Body);
        return { ETag: '"etag-t11"' };
      })
    };

    const res = await storageService.uploadFile(s, 'staging/forms/f1/l1/t11.pdf', 'application/pdf', {
      expectedContentLength: undefined,
      returnMetadata: true
    });

    expect(res.payloadSize).toBe(payload.length);
    expect(res.payloadHash).toBe(sha256Oracle(payload));
  });

  it('T17: Retry MUST NOT reuse a consumed stream; rejects consumed stream or requires fresh source', async () => {
    const fullBytes = crypto.randomBytes(64 * 1024);
    const consumedOnce = Readable.from([fullBytes.subarray(0, 32768), fullBytes.subarray(32768)]);

    s3Provider.client = {
      send: vi
        .fn()
        .mockImplementationOnce(async (cmd) => {
          await drainBodyAndHash(cmd.input.Body);
          throw new Error('Attempt 1 failed after consuming stream');
        })
        .mockImplementationOnce(async (cmd) => {
          const seen = await drainBodyAndHash(cmd.input.Body);
          return { ETag: `"etag-${seen.size}"` };
        })
    };

    await expect(
      storageService.uploadFile(consumedOnce, 'staging/forms/f1/l1/t17-a.bin', 'application/octet-stream')
    ).rejects.toThrow('Attempt 1 failed');

    // Adversarial retry passing the SAME consumed Readable must NOT silently upload 0 bytes with e3b0c442...
    await expect(
      storageService.uploadFile(consumedOnce, 'staging/forms/f1/l1/t17-b.bin', 'application/octet-stream')
    ).rejects.toThrow(/consumed|ended|destroyed|not readable|empty/i);

    // Honest retry passes a fresh stream and receives 100% of original bytes
    const freshStream = Readable.from([fullBytes.subarray(0, 32768), fullBytes.subarray(32768)]);
    const resRetry = await storageService.uploadFile(
      freshStream,
      'staging/forms/f1/l1/t17-c.bin',
      'application/octet-stream',
      { returnMetadata: true }
    );
    expect(resRetry.payloadSize).toBe(fullBytes.length);
    expect(resRetry.payloadHash).toBe(sha256Oracle(fullBytes));
  });

  it('T18: Internal @aws-sdk/client-s3 retry behavior is represented honestly via real S3Client requestHandler', async () => {
    process.env.S3_REGION = 'us-east-1';
    process.env.S3_BUCKET = 'paperless-sdk-test';
    process.env.S3_ACCESS_KEY_ID = 'test-key';
    process.env.S3_SECRET_ACCESS_KEY = 'test-secret';
    process.env.S3_ENDPOINT = 'http://127.0.0.1:9999';

    // 18a: Default S3StorageProvider configuration uses maxAttempts = 1 (zero silent stream replay)
    delete process.env.S3_MAX_ATTEMPTS;
    const providerDefault = new S3StorageProvider();
    expect(await providerDefault.client.config.maxAttempts()).toBe(1);

    // 18b: Real S3Client pipeline with custom requestHandler proving maxAttempts=1 never invokes twice,
    // while maxAttempts=2 with Readable stream refuses to silently replay partial stream
    let handlerCalls = 0;
    const testSdkClient = new S3Client({
      region: 'us-east-1',
      credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
      endpoint: 'http://127.0.0.1:9999',
      forcePathStyle: true,
      maxAttempts: 2,
      requestHandler: {
        handle: async (httpReq) => {
          handlerCalls += 1;
          if (httpReq.body && typeof httpReq.body[Symbol.asyncIterator] === 'function') {
            for await (const _c of httpReq.body) {
              // Consume stream chunks on wire attempt 1
            }
          }
          const transient = new Error('503 SlowDown');
          transient.$metadata = { httpStatusCode: 503 };
          transient.$retryable = { throttling: true };
          throw transient;
        }
      }
    });

    s3Provider.client = testSdkClient;
    const oneShotStream = Readable.from([Buffer.from('hello-sdk-retry')]);

    // AWS SDK standard retry strategy refuses to retry non-rewindable stream errors (or S3StorageProvider must enforce maxAttempts=1)
    await expect(
      storageService.uploadFile(oneShotStream, 'staging/forms/f1/l1/t18.bin', 'application/octet-stream')
    ).rejects.toThrow();

    expect(handlerCalls).toBe(1);
    await providerDefault.destroy();
    await testSdkClient.destroy();
  });

  it('T19b & T20a: S3 multipart or ambiguous transport failure aborts cleanly without CONFIRMED state', async () => {
    // Models direct S3StorageProvider multipart abort/cleanup contract and ambiguous timeout handling
    const abortedCommands = [];
    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        const name = cmd.constructor?.name;
        if (name === 'PutObjectCommand') {
          await drainBodyAndHash(cmd.input.Body);
          const err = new Error('Network connection aborted mid-PUT');
          err.name = 'AbortError';
          throw err;
        }
        if (name === 'AbortMultipartUploadCommand') {
          abortedCommands.push({ key: cmd.input.Key, uploadId: cmd.input.UploadId });
          return {};
        }
        return {};
      })
    };

    await expect(
      storageService.uploadFile(
        Readable.from([crypto.randomBytes(4096)]),
        'staging/forms/f1/l1/t20-abort.bin',
        'application/octet-stream'
      )
    ).rejects.toThrow(/AbortError|Network connection aborted/);

    expect(await s3Provider.abortMultipartUpload('staging/forms/f1/l1/t19-mp.bin', 'upload-id-xyz')).toBe(true);
    expect(abortedCommands).toEqual([{ key: 'staging/forms/f1/l1/t19-mp.bin', uploadId: 'upload-id-xyz' }]);
  });
});
```

---

### 5.2 Suite 2: `server/src/controllers/uploadToctouAndProvenance.test.js` (Covers Tests #1, #3b, #11b, #13, #14, #15, #16, #19a, #20b, #21, #22, #23, #24a)

```javascript
/**
 * Phase 2D.1K.14.1.7.5 — Multer Disk TOCTOU, Controller Streaming, Journal Binding & Cleanup Integration
 * Target file: server/src/controllers/uploadToctouAndProvenance.test.js
 * Covers specs: #1 (E2E disk), #3 (HTTP gate), #11 (file.size spoofing), #13, #14, #15, #16, #19a, #20b, #21, #22, #23, #24a
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import request from 'supertest';
import multer from 'multer';
import mongoose from 'mongoose';
import Form from '../models/form.js';
import Question from '../models/question.js';
import Response from '../models/response.js';
import User from '../models/user.js';
import SubmissionReservation from '../models/submissionReservation.js';
import StorageJournal, {
  STORAGE_JOURNAL_STATUS,
  STORAGE_OPERATION_TYPE
} from '../models/storageJournal.js';
import BackupLease from '../models/backupLease.js';
import AppWorker from '../models/appWorker.js';
import InstanceLease, { InstanceLeaseSlot } from '../models/instanceLease.js';
import { submitResponse } from './responseController.js';
import storageService from '../services/StorageService.js';
import s3Provider from '../services/S3StorageProvider.js';
import * as instanceLeaseService from '../services/instanceLeaseService.js';
import * as quiescenceService from '../services/quiescenceService.js';
import { SubmissionReservationManager } from '../utils/submissionReservationManager.js';
import { withRequiredTransaction } from '../utils/dbTransaction.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { startReplSet, stopReplSet } from '../testUtils/replSetHelper.js';

const buildValidPdf = (tag, bodyLen = 128 * 1024) => {
  const header = Buffer.from(`%PDF-1.4\n%-${tag}-\n`);
  const body = crypto.randomBytes(bodyLen);
  const footer = Buffer.from(`\n%%EOF\n`);
  return Buffer.concat([header, body, footer]);
};

const sha256Hex = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

describe('Phase 2D.1K.14.1.7.5: Upload TOCTOU, CopyObject Provenance & Journal Binding (Replica Set)', () => {
  let replSet;
  let app;
  let testUser;
  let form;
  let fileQuestion;
  let s3Objects;
  const originalClient = s3Provider.client;
  const originalBucket = s3Provider.bucket;
  const originalIsMock = s3Provider.isMock;

  beforeAll(async () => {
    replSet = await startReplSet([
      StorageJournal,
      BackupLease,
      AppWorker,
      InstanceLease,
      InstanceLeaseSlot
    ]);

    const storage = multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, os.tmpdir()),
      filename: (_req, _file, cb) => cb(null, `toctou-upload-${crypto.randomUUID()}.tmp`)
    });
    const upload = multer({ storage });

    app = express();
    app.use(express.json());
    app.post('/api/responses/:formId', upload.any(), submitResponse);
    app.use(errorHandler);
  }, 45000);

  afterAll(async () => {
    await stopReplSet(replSet);
  });

  beforeEach(async () => {
    vi.restoreAllMocks();
    await Promise.all([
      User.deleteMany({}),
      Form.deleteMany({}),
      Question.deleteMany({}),
      Response.deleteMany({}),
      SubmissionReservation.deleteMany({}),
      StorageJournal.deleteMany({})
    ]);

    await quiescenceService.ensureSingletonExists();
    await instanceLeaseService.ensureInstanceSingletonExists();
    await instanceLeaseService.acquireInstanceLease({
      instanceId: 'inst-toctou-test',
      skipHeartbeat: true
    });

    testUser = await User.create({
      name: 'Provenance Tester',
      email: `prov-${crypto.randomUUID()}@example.com`,
      password: 'password123'
    });

    form = await Form.create({
      ownerId: testUser._id,
      title: 'Upload Provenance Form',
      status: 'published',
      published: true,
      maxSubmissions: 100
    });

    fileQuestion = await Question.create({
      formId: form._id,
      type: 'file',
      label: 'Attachment',
      required: true,
      order: 0,
      fileSettings: {
        allowedTypes: ['application/pdf'],
        maxFileSizeMB: 10
      }
    });

    s3Objects = new Map();
    s3Provider.bucket = 'paperless-toctou-test';
    s3Provider.isMock = false;
    s3Provider.client = {
      send: vi.fn(async (cmd) => {
        const cmdName = cmd.constructor?.name;
        if (cmdName === 'PutObjectCommand') {
          const chunks = [];
          const body = cmd.input.Body;
          if (Buffer.isBuffer(body)) {
            chunks.push(body);
          } else {
            for await (const c of body) {
              chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
            }
          }
          const full = Buffer.concat(chunks);
          s3Objects.set(cmd.input.Key, {
            bytes: full,
            hash: sha256Hex(full),
            size: full.length,
            metadata: cmd.input.Metadata || {}
          });
          return { ETag: `"put-${sha256Hex(full).slice(0, 12)}"` };
        }
        if (cmdName === 'CopyObjectCommand') {
          const srcRaw = cmd.input.CopySource.replace(/^paperless-toctou-test\//, '');
          const srcKey = srcRaw.split('/').map(decodeURIComponent).join('/');
          const srcObj = s3Objects.get(srcKey);
          if (!srcObj) {
            const err = new Error(`NoSuchKey: ${srcKey}`);
            err.name = 'NoSuchKey';
            throw err;
          }
          s3Objects.set(cmd.input.Key, { ...srcObj });
          return { CopyObjectResult: { ETag: `"copy-${srcObj.hash.slice(0, 12)}"` } };
        }
        if (cmdName === 'DeleteObjectCommand') {
          s3Objects.delete(cmd.input.Key);
          return {};
        }
        if (cmdName === 'HeadObjectCommand') {
          const obj = s3Objects.get(cmd.input.Key);
          if (!obj) {
            const err = new Error('NotFound');
            err.name = 'NotFound';
            err.$metadata = { httpStatusCode: 404 };
            throw err;
          }
          return { ContentLength: obj.size, ETag: `"${obj.hash.slice(0, 12)}"`, Metadata: obj.metadata };
        }
        return {};
      })
    };
  });

  afterEach(() => {
    s3Provider.client = originalClient;
    s3Provider.bucket = originalBucket;
    s3Provider.isMock = originalIsMock;
  });

  it('T01, T21, T22, T23: E2E Multer disk upload commits identical size, SHA-256, responseId, and publicationAttemptId into CopyObject StorageJournal', async () => {
    const pdfPayload = buildValidPdf('E2E-T21');
    const oracleSize = pdfPayload.length;
    const oracleHash = sha256Hex(pdfPayload);

    const res = await request(app)
      .post(`/api/responses/${form._id}`)
      .attach('file', pdfPayload, { filename: 'proof.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(201);
    const createdResponse = await Response.findById(res.body.data.id).lean();
    expect(createdResponse).toBeTruthy();
    expect(createdResponse.commitStatus).toBe('committed');
    expect(createdResponse.publicationAttemptId).toBeTruthy();

    const finalKey = createdResponse.answers[0].value.key;
    const s3Final = s3Objects.get(finalKey);
    expect(s3Final).toBeTruthy();
    expect(s3Final.size).toBe(oracleSize);
    expect(s3Final.hash).toBe(oracleHash);

    const putJournal = await StorageJournal.findOne({ type: STORAGE_OPERATION_TYPE.PUT_OBJECT }).lean();
    const copyJournal = await StorageJournal.findOne({
      type: STORAGE_OPERATION_TYPE.COPY_OBJECT,
      destinationKey: finalKey
    }).lean();

    // T01 & T21: exact size and hash match independently computed oracle and S3 payload
    expect(putJournal.payloadSize).toBe(oracleSize);
    expect(putJournal.payloadHash).toBe(oracleHash);
    expect(copyJournal.payloadSize).toBe(oracleSize);
    expect(copyJournal.payloadHash).toBe(oracleHash);
    expect(copyJournal.status).toBe(STORAGE_JOURNAL_STATUS.COMMITTED);
    expect(copyJournal.vacuumAt).toBeNull();

    // T22: responseId provenance binding
    expect(copyJournal.responseId?.toString()).toBe(createdResponse._id.toString());

    // T23 (K.14.1.7.5 contract): publicationAttemptId binding preserved in CopyObject journal!
    expect(copyJournal.publicationAttemptId).toBe(createdResponse.publicationAttemptId);
  });

  it('T22b & T23b: CopyObject destination journal retains pre-generated responseId & publicationAttemptId across transaction retries', async () => {
    const preResponseId = new mongoose.Types.ObjectId();
    const publicationAttemptId = crypto.randomUUID();
    const pdfPayload = buildValidPdf('TX-RETRY-T22B');
    const stagingKey = `staging/forms/${form._id}/lease-tx-retry/doc.pdf`;
    const finalKey = `forms/${form._id}/responses/doc-retry.pdf`;

    await storageService.uploadFile(pdfPayload, stagingKey, 'application/pdf');
    await storageService.copyFile(stagingKey, finalKey, {
      formId: form._id,
      responseId: preResponseId,
      publicationAttemptId,
      payloadSize: pdfPayload.length,
      payloadHash: sha256Hex(pdfPayload)
    });

    let txAttempts = 0;
    await withRequiredTransaction(async (session) => {
      txAttempts += 1;
      await Response.create(
        [
          {
            _id: preResponseId,
            formId: form._id,
            answers: [{ questionId: fileQuestion._id, value: { key: finalKey, size: pdfPayload.length } }],
            payloadHash: sha256Hex(pdfPayload),
            publicationAttemptId,
            commitStatus: 'committed'
          }
        ],
        { session }
      );
      await StorageJournal.commitInTransaction([finalKey], {
        responseId: preResponseId,
        publicationAttemptId,
        formId: form._id,
        session
      });
      if (txAttempts === 1) {
        throw Object.assign(new Error('WriteConflict'), { errorLabels: ['TransientTransactionError'] });
      }
    }, { partitionKey: String(form._id) });

    expect(txAttempts).toBe(2);
    const committedCopy = await StorageJournal.findOne({ destinationKey: finalKey }).lean();
    expect(committedCopy.status).toBe(STORAGE_JOURNAL_STATUS.COMMITTED);
    expect(committedCopy.responseId.toString()).toBe(preResponseId.toString());
    expect(committedCopy.publicationAttemptId).toBe(publicationAttemptId);
  });

  it('T03 (HTTP gate): 0-byte file fails closed with 400 unrecognized signature and creates zero storage operations', async () => {
    const res = await request(app)
      .post(`/api/responses/${form._id}`)
      .attach('file', Buffer.alloc(0), { filename: 'empty.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(await Response.countDocuments({ formId: form._id })).toBe(0);
    expect(await StorageJournal.countDocuments({})).toBe(0);
    expect(s3Objects.size).toBe(0);
  });

  it('T11 (controller): Spoofed Multer file.size does not corrupt CopyObject StorageJournal.payloadSize', async () => {
    const actualPdf = buildValidPdf('T11-ACTUAL', 10240);
    const tmpFile = path.join(os.tmpdir(), `spoof-${crypto.randomUUID()}.tmp`);
    fs.writeFileSync(tmpFile, actualPdf);

    // Invoke submitResponse directly with a Multer-shaped req.files where file.size lies
    const mockReq = {
      params: { formId: form._id.toString() },
      body: {},
      headers: {},
      ip: '127.0.0.1',
      files: [
        {
          fieldname: 'file',
          originalname: 'spoof.pdf',
          mimetype: 'application/pdf',
          path: tmpFile,
          size: 9999999 // adversarial wrong hint
        }
      ],
      on: vi.fn(),
      removeListener: vi.fn()
    };
    const statusJson = { status: null, body: null };
    const mockRes = {
      writableEnded: false,
      setHeader: vi.fn(),
      status(code) {
        statusJson.status = code;
        return this;
      },
      json(obj) {
        statusJson.body = obj;
        this.writableEnded = true;
        return this;
      }
    };

    try {
      await submitResponse(mockReq, mockRes, (err) => {
        throw err;
      });
      const copyJournal = await StorageJournal.findOne({ type: STORAGE_OPERATION_TYPE.COPY_OBJECT }).lean();
      if (statusJson.status === 201) {
        expect(copyJournal.payloadSize).toBe(actualPdf.length);
        expect(copyJournal.payloadHash).toBe(sha256Hex(actualPdf));
        const savedResp = await Response.findById(statusJson.body.data.id).lean();
        expect(savedResp.answers[0].value.size).toBe(actualPdf.length);
      } else {
        // Rejecting inconsistent size hints fail-closed is also acceptable
        expect(statusJson.status).toBeGreaterThanOrEqual(400);
        expect(copyJournal).toBeNull();
      }
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  it('T13: Source file modified in-place after stream opened (TOCTOU) never stores mismatched hash vs S3 bytes', async () => {
    const pdfA = buildValidPdf('TOCTOU-ORIGINAL-A', 128 * 1024);
    const tmpFile = path.join(os.tmpdir(), `toctou-t13-${crypto.randomUUID()}.tmp`);
    fs.writeFileSync(tmpFile, pdfA);

    // Inject in-place disk mutation right as uploadFile stream begins reading
    const origCreateReadStream = fs.createReadStream;
    let mutated = false;
    vi.spyOn(fs, 'createReadStream').mockImplementation((p, opts) => {
      const s = origCreateReadStream(p, opts);
      if (p === tmpFile && !mutated) {
        s.once('open', () => {
          mutated = true;
          const fd = fs.openSync(tmpFile, 'r+');
          try {
            const poison = Buffer.from('TAMPERED_BYTES_MID_READ_ATTACK');
            fs.writeSync(fd, poison, 0, poison.length, 64 * 1024);
          } finally {
            fs.closeSync(fd);
          }
        });
      }
      return s;
    });

    try {
      const req = {
        params: { formId: form._id.toString() },
        body: {},
        headers: {},
        ip: '127.0.0.1',
        files: [{ fieldname: 'file', originalname: 't13.pdf', mimetype: 'application/pdf', path: tmpFile, size: pdfA.length }],
        on: vi.fn(),
        removeListener: vi.fn()
      };
      const out = { status: null, body: null };
      const res = {
        writableEnded: false,
        setHeader: vi.fn(),
        status(c) { out.status = c; return this; },
        json(b) { out.body = b; this.writableEnded = true; return this; }
      };

      await submitResponse(req, res, () => {});

      const copyJournal = await StorageJournal.findOne({ type: STORAGE_OPERATION_TYPE.COPY_OBJECT, status: 'COMMITTED' }).lean();
      if (copyJournal) {
        const s3Final = s3Objects.get(copyJournal.destinationKey);
        // INVARIANT: Journal hash & size MUST strictly match actual S3 bytes (never sha256(A) paired with bytes(B))
        expect(copyJournal.payloadHash).toBe(s3Final.hash);
        expect(copyJournal.payloadSize).toBe(s3Final.size);
      } else {
        expect(await Response.countDocuments({ formId: form._id })).toBe(0);
      }
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  it('T14: Source file replaced by unlink + writeFile before upload stream opens pins original FD or fails closed', async () => {
    const pdfA = buildValidPdf('REPLACE-ORIGINAL-A', 65536);
    const pdfB = buildValidPdf('REPLACE-ATTACKER-B', 32768);
    const tmpFile = path.join(os.tmpdir(), `toctou-t14-${crypto.randomUUID()}.tmp`);
    fs.writeFileSync(tmpFile, pdfA);

    // Trigger file replacement right after validation/reservation staging record before upload opens
    const origRecordStaged = SubmissionReservationManager.recordStagedKey.bind(SubmissionReservationManager);
    let swapped = false;
    vi.spyOn(SubmissionReservationManager, 'recordStagedKey').mockImplementation(async (...args) => {
      if (!swapped) {
        swapped = true;
        fs.unlinkSync(tmpFile);
        fs.writeFileSync(tmpFile, pdfB);
      }
      return origRecordStaged(...args);
    });

    try {
      const req = {
        params: { formId: form._id.toString() },
        body: {},
        headers: {},
        ip: '127.0.0.1',
        files: [{ fieldname: 'file', originalname: 't14.pdf', mimetype: 'application/pdf', path: tmpFile, size: pdfA.length }],
        on: vi.fn(),
        removeListener: vi.fn()
      };
      const out = { status: null, body: null };
      const res = {
        writableEnded: false,
        setHeader: vi.fn(),
        status(c) { out.status = c; return this; },
        json(b) { out.body = b; this.writableEnded = true; return this; }
      };

      await submitResponse(req, res, () => {});

      const copyJournal = await StorageJournal.findOne({ type: STORAGE_OPERATION_TYPE.COPY_OBJECT, status: 'COMMITTED' }).lean();
      if (copyJournal) {
        const s3Final = s3Objects.get(copyJournal.destinationKey);
        expect(copyJournal.payloadHash).toBe(s3Final.hash);
        expect(copyJournal.payloadSize).toBe(s3Final.size);
        // If FD was pinned at ingress, bytes must be original pdfA, NEVER mismatched metadata
      } else {
        expect(out.status).toBeGreaterThanOrEqual(400);
        expect(await Response.countDocuments({ formId: form._id })).toBe(0);
      }
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  it('T15: Source file truncated during reading fails closed or propagates exact truncated provenance (never stale pre-truncate size)', async () => {
    const pdfFull = buildValidPdf('TRUNCATE-FULL', 256 * 1024);
    const tmpFile = path.join(os.tmpdir(), `toctou-t15-${crypto.randomUUID()}.tmp`);
    fs.writeFileSync(tmpFile, pdfFull);

    const origCreateReadStream = fs.createReadStream;
    let truncated = false;
    vi.spyOn(fs, 'createReadStream').mockImplementation((p, opts) => {
      const s = origCreateReadStream(p, opts);
      if (p === tmpFile && !truncated) {
        s.once('data', () => {
          if (!truncated) {
            truncated = true;
            fs.truncateSync(tmpFile, 32 * 1024);
          }
        });
      }
      return s;
    });

    try {
      const req = {
        params: { formId: form._id.toString() },
        body: {},
        headers: {},
        ip: '127.0.0.1',
        files: [{ fieldname: 'file', originalname: 't15.pdf', mimetype: 'application/pdf', path: tmpFile, size: pdfFull.length }],
        on: vi.fn(),
        removeListener: vi.fn()
      };
      const out = { status: null, body: null };
      const res = {
        writableEnded: false,
        setHeader: vi.fn(),
        status(c) { out.status = c; return this; },
        json(b) { out.body = b; this.writableEnded = true; return this; }
      };

      await submitResponse(req, res, () => {});

      const committedCopy = await StorageJournal.findOne({ type: STORAGE_OPERATION_TYPE.COPY_OBJECT, status: 'COMMITTED' }).lean();
      if (committedCopy) {
        const s3Final = s3Objects.get(committedCopy.destinationKey);
        expect(committedCopy.payloadSize).toBe(s3Final.size);
        expect(committedCopy.payloadHash).toBe(s3Final.hash);
        expect(committedCopy.payloadSize).not.toBe(pdfFull.length); // Never report full size for truncated bytes
      } else {
        expect(await Response.countDocuments({ formId: form._id })).toBe(0);
      }
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });

  it('T16: Two upload attempts with different source bytes never leak hash, size, or publicationAttemptId across attempts', async () => {
    const pdfX = buildValidPdf('ATTEMPT-1-X', 20000);
    const pdfY = buildValidPdf('ATTEMPT-2-Y', 45000);

    // Attempt 1 fails right before commit (at CopyObject step)
    vi.spyOn(storageService, 'copyFile').mockRejectedValueOnce(new Error('Simulated promotion failure on Attempt 1'));

    const res1 = await request(app)
      .post(`/api/responses/${form._id}`)
      .attach('file', pdfX, { filename: 'x.pdf', contentType: 'application/pdf' });
    expect(res1.status).toBeGreaterThanOrEqual(500);

    vi.restoreAllMocks();
    // Attempt 2 succeeds with pdfY
    const res2 = await request(app)
      .post(`/api/responses/${form._id}`)
      .attach('file', pdfY, { filename: 'y.pdf', contentType: 'application/pdf' });
    expect(res2.status).toBe(201);

    const committedResp = await Response.findById(res2.body.data.id).lean();
    const committedCopy = await StorageJournal.findOne({
      type: STORAGE_OPERATION_TYPE.COPY_OBJECT,
      responseId: committedResp._id
    }).lean();

    expect(committedCopy.payloadSize).toBe(pdfY.length);
    expect(committedCopy.payloadHash).toBe(sha256Hex(pdfY));
    expect(committedCopy.payloadHash).not.toBe(sha256Hex(pdfX));
    expect(committedCopy.publicationAttemptId).toBe(committedResp.publicationAttemptId);
  });

  it('T19a: Multi-file multipart upload failing on 2nd file promotion produces zero committed metadata', async () => {
    const q2 = await Question.create({
      formId: form._id,
      type: 'file',
      label: 'Attachment 2',
      required: false,
      order: 1,
      fileSettings: { allowedTypes: ['application/pdf'], maxFileSizeMB: 10 }
    });
    expect(q2._id).toBeTruthy();

    let copyCount = 0;
    const baseClientSend = s3Provider.client.send;
    s3Provider.client.send = vi.fn(async (cmd) => {
      if (cmd.constructor?.name === 'CopyObjectCommand') {
        copyCount += 1;
        if (copyCount === 2) {
          throw new Error('500 S3 Copy failure on second attachment');
        }
      }
      return baseClientSend(cmd);
    });

    const res = await request(app)
      .post(`/api/responses/${form._id}`)
      .attach('f1', buildValidPdf('MP-FILE-1', 10000), { filename: 'one.pdf', contentType: 'application/pdf' })
      .attach('f2', buildValidPdf('MP-FILE-2', 12000), { filename: 'two.pdf', contentType: 'application/pdf' });

    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(await Response.countDocuments({ formId: form._id })).toBe(0);
    expect(await StorageJournal.countDocuments({ status: STORAGE_JOURNAL_STATUS.COMMITTED })).toBe(0);
    const secondCopy = await StorageJournal.findOne({
      type: STORAGE_OPERATION_TYPE.COPY_OBJECT,
      status: STORAGE_JOURNAL_STATUS.AMBIGUOUS
    }).lean();
    expect(secondCopy).toBeTruthy();
  });

  it('T20b: Ambiguous PutObject outcome (timeout after body drain) stays AMBIGUOUS and blocks quiescence drain', async () => {
    const baseClientSend = s3Provider.client.send;
    s3Provider.client.send = vi.fn(async (cmd) => {
      if (cmd.constructor?.name === 'PutObjectCommand') {
        await baseClientSend(cmd); // body reached server
        const err = new Error('S3 PutObject response timed out');
        err.name = 'TimeoutError';
        throw err;
      }
      return baseClientSend(cmd);
    });

    const res = await request(app)
      .post(`/api/responses/${form._id}`)
      .attach('file', buildValidPdf('T20-TIMEOUT', 16384), { filename: 'timeout.pdf', contentType: 'application/pdf' });

    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(await Response.countDocuments({ formId: form._id })).toBe(0);

    const putJournal = await StorageJournal.findOne({ type: STORAGE_OPERATION_TYPE.PUT_OBJECT }).lean();
    expect(putJournal.status).toBe(STORAGE_JOURNAL_STATUS.AMBIGUOUS);
    expect(new Date(putJournal.quarantinedUntil).getTime()).toBeGreaterThan(Date.now());

    const drain = await quiescenceService.checkDurableDatastoreDrain({ strict: false });
    expect(drain.isDrained).toBe(false);
    expect(drain.activeStorageOperations).toBeGreaterThanOrEqual(1);
  });

  it('T24a (runtime): Staging cleanup after promotion deletes staging S3 key while preserving canonical object and COMMITTED CopyObject journal', async () => {
    const payload = buildValidPdf('STAGING-CLEANUP', 32768);
    const res = await request(app)
      .post(`/api/responses/${form._id}`)
      .attach('file', payload, { filename: 'clean.pdf', contentType: 'application/pdf' });

    expect(res.status).toBe(201);
    const createdResp = await Response.findById(res.body.data.id).lean();
    const finalKey = createdResp.answers[0].value.key;
    const copyJournal = await StorageJournal.findOne({
      type: STORAGE_OPERATION_TYPE.COPY_OBJECT,
      destinationKey: finalKey
    }).lean();

    expect(s3Objects.has(copyJournal.sourceKey)).toBe(false); // staging key purged from S3
    expect(s3Objects.has(finalKey)).toBe(true); // canonical destination intact
    expect(s3Objects.get(finalKey).hash).toBe(sha256Hex(payload));
    expect(copyJournal.status).toBe(STORAGE_JOURNAL_STATUS.COMMITTED);
    expect(copyJournal.vacuumAt).toBeNull();
    expect(copyJournal.payloadSize).toBe(payload.length);
    expect(copyJournal.payloadHash).toBe(sha256Hex(payload));
  });
});
```

---

### 5.3 Suite 3: `server/src/utils/recoveryVerifierAdversarial.test.js` (Covers Tests #23b, #24b, #25a–h)

```javascript
/**
 * Phase 2D.1K.14.1.7.5 — Offline Recovery Verifier Adversarial Fail-Closed & Cleanup Suite
 * Target file: server/src/utils/recoveryVerifierAdversarial.test.js
 * Covers specs: #22/#23 (verifier binding), #24b (post-cleanup recovery set), #25 (all fail-closed invariants)
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import {
  verifyRecoverySet,
  DECISION_OUTCOMES,
  DIAGNOSTIC_CODES
} from './recoveryVerifier.js';

const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

const writeVerifiedRecoverySet = (tempRoot, { mongoOverrides = {}, inventory = null, manifestOverrides = {} } = {}) => {
  const mongoDir = path.join(tempRoot, 'mongo');
  const minioDir = path.join(tempRoot, 'minio');
  fs.mkdirSync(mongoDir, { recursive: true });
  fs.mkdirSync(minioDir, { recursive: true });

  const defaultHash = 'a1'.repeat(32);
  const mongoData = {
    backupLease: {
      _id: 'singleton',
      status: 'QUIESCED',
      leaseId: 'lease-adv-001',
      generation: 1,
      activeInstanceId: null,
      ttlMonitorDisabled: true,
      storageLocked: true
    },
    forms: [],
    questions: [],
    responses: [
      {
        _id: 'resp-adv-001',
        formId: 'form-adv-001',
        publicationAttemptId: 'pub-attempt-001',
        commitStatus: 'committed',
        answers: [{ questionId: 'q1', value: { key: 'forms/form-adv-001/responses/doc.pdf', size: 2048 } }]
      }
    ],
    submissionReservations: [],
    deletionCleanupJobs: [],
    appWorkers: [],
    storageJournals: [
      {
        operationId: 'op-copy-adv-001',
        type: 'CopyObject',
        bucket: 'paperless',
        sourceKey: 'staging/forms/form-adv-001/lease-r1/doc.pdf',
        destinationKey: 'forms/form-adv-001/responses/doc.pdf',
        responseId: 'resp-adv-001',
        publicationAttemptId: 'pub-attempt-001',
        status: 'COMMITTED',
        payloadSize: 2048,
        payloadHash: defaultHash
      }
    ],
    ...mongoOverrides
  };

  const invList = inventory || [
    {
      key: 'forms/form-adv-001/responses/doc.pdf',
      size: 2048,
      etag: '"etag-adv-001"',
      lastModified: '2026-11-25T10:00:00.000Z',
      sha256: defaultHash
    }
  ];

  const mongoPath = path.join(mongoDir, 'backup.json');
  const invPath = path.join(minioDir, 'inventory.json');
  const mongoBuf = Buffer.from(JSON.stringify(mongoData), 'utf8');
  const invBuf = Buffer.from(JSON.stringify(invList), 'utf8');
  fs.writeFileSync(mongoPath, mongoBuf);
  fs.writeFileSync(invPath, invBuf);

  const manifest = {
    schemaVersion: '1.0.0',
    recoverySetId: 'rec-adv-001',
    createdAt: '2026-11-25T10:00:01.000Z',
    capturedBy: 'adversarial-test',
    verifierVersion: '1.0.0',
    storage: { bucket: 'paperless', prefix: 'forms/' },
    quiescence: {
      leaseId: 'lease-adv-001',
      status: 'QUIESCED',
      generation: 1,
      admissionFreeze: true,
      workerHalt: true,
      storageFreeze: true,
      activeInstanceId: null
    },
    captureProtocol: {
      generation: 1,
      mongoCapturedAt: '2026-11-25T10:00:00.500Z',
      minioCapturedAt: '2026-11-25T10:00:00.800Z',
      orderedCaptureVerified: true
    },
    artifacts: {
      mongo: { path: 'mongo/backup.json', format: 'json', sizeBytes: mongoBuf.length, sha256: sha256(mongoBuf) },
      minio: {
        path: 'minio/inventory.json',
        sizeBytes: invBuf.length,
        sha256: sha256(invBuf),
        objectCount: invList.length,
        totalSizeBytes: invList.reduce((acc, e) => acc + (typeof e.size === 'number' ? e.size : 0), 0)
      }
    },
    ...manifestOverrides
  };

  fs.writeFileSync(path.join(tempRoot, 'manifest.json'), JSON.stringify(manifest));
};

describe('Phase 2D.1K.14.1.7.5: Recovery Verifier Cleanup Resilience & Fail-Closed Metadata Suite', () => {
  let tempRoot;

  beforeEach(() => {
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rv-adv-'));
  });

  afterEach(() => {
    if (tempRoot && fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    }
  });

  it('T24b: Staging cleanup deletion + terminal/cleaned staging records + populated CopyObject passes verifyRecoverySet', async () => {
    // Represents post-cleanup recovery set: staging/... absent from inventory,
    // DeleteObject CONFIRMED present, CopyObject COMMITTED carries matching payloadSize & payloadHash,
    // and cleaned staging PutObject is COMPENSATED (or excluded from active unresolved CONFIRMED PutObjects).
    writeVerifiedRecoverySet(tempRoot, {
      mongoOverrides: {
        storageJournals: [
          {
            operationId: 'op-put-staging-cleaned',
            type: 'PutObject',
            bucket: 'paperless',
            destinationKey: 'staging/forms/form-adv-001/lease-r1/doc.pdf',
            status: 'COMPENSATED',
            payloadSize: 2048,
            payloadHash: 'a1'.repeat(32)
          },
          {
            operationId: 'op-copy-promoted',
            type: 'CopyObject',
            bucket: 'paperless',
            sourceKey: 'staging/forms/form-adv-001/lease-r1/doc.pdf',
            destinationKey: 'forms/form-adv-001/responses/doc.pdf',
            responseId: 'resp-adv-001',
            publicationAttemptId: 'pub-attempt-001',
            status: 'COMMITTED',
            payloadSize: 2048,
            payloadHash: 'a1'.repeat(32)
          },
          {
            operationId: 'op-del-staging',
            type: 'DeleteObject',
            bucket: 'paperless',
            destinationKey: 'staging/forms/form-adv-001/lease-r1/doc.pdf',
            status: 'CONFIRMED'
          }
        ]
      }
    });

    const result = await verifyRecoverySet(tempRoot);
    expect(result.decision).toBe(DECISION_OUTCOMES.PASS);
    expect(result.details.errors).toHaveLength(0);
  });

  it('T25a: CopyObject missing metadata when staging sourceKey was cleaned up fails closed', async () => {
    writeVerifiedRecoverySet(tempRoot, {
      mongoOverrides: {
        storageJournals: [
          {
            operationId: 'op-copy-no-meta',
            type: 'CopyObject',
            bucket: 'paperless',
            sourceKey: 'staging/forms/form-adv-001/lease-r1/doc.pdf',
            destinationKey: 'forms/form-adv-001/responses/doc.pdf',
            status: 'COMMITTED',
            payloadSize: null,
            payloadHash: null
          }
        ]
      }
    });

    const result = await verifyRecoverySet(tempRoot);
    expect(result.decision).toBe(DECISION_OUTCOMES.FAIL);
    expect(result.diagnosticCodes).toContain(DIAGNOSTIC_CODES.JOURNAL_REFERENCE_MISSING_FROM_INVENTORY);
  });

  it('T25b & T25c: Incorrect CopyObject payloadSize or 1-hex-char wrong payloadHash fails closed', async () => {
    writeVerifiedRecoverySet(tempRoot, {
      mongoOverrides: {
        storageJournals: [
          {
            operationId: 'op-copy-bad-size',
            type: 'CopyObject',
            bucket: 'paperless',
            sourceKey: 'staging/forms/form-adv-001/lease-r1/doc.pdf',
            destinationKey: 'forms/form-adv-001/responses/doc.pdf',
            status: 'COMMITTED',
            payloadSize: 0, // wrong size (zero vs 2048)
            payloadHash: 'b1'.repeat(32) // wrong hash
          }
        ]
      }
    });

    const result = await verifyRecoverySet(tempRoot);
    expect(result.decision).toBe(DECISION_OUTCOMES.FAIL);
    expect(result.diagnosticCodes).toContain(DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_SIZE_MISMATCH);
    expect(result.diagnosticCodes).toContain(DIAGNOSTIC_CODES.JOURNAL_PAYLOAD_HASH_MISMATCH);
  });

  it('T25d: COMMITTED PutObject missing payloadSize or payloadHash MUST fail closed (K.14.1.7.5 hard gate)', async () => {
    writeVerifiedRecoverySet(tempRoot, {
      mongoOverrides: {
        storageJournals: [
          {
            operationId: 'op-put-null-meta',
            type: 'PutObject',
            bucket: 'paperless',
            destinationKey: 'forms/form-adv-001/responses/doc.pdf',
            responseId: 'resp-adv-001',
            status: 'COMMITTED',
            payloadSize: null,
            payloadHash: null
          }
        ]
      }
    });

    const result = await verifyRecoverySet(tempRoot);
    // K.14.1.7.5 contract: closes Agent B Finding FP-01 (currently PutObject skips null metadata check!)
    expect(result.decision).toBe(DECISION_OUTCOMES.FAIL);
  });

  it('T25e: Inventory entry missing sha256 MUST fail closed when verifying committed attachment', async () => {
    writeVerifiedRecoverySet(tempRoot, {
      inventory: [
        {
          key: 'forms/form-adv-001/responses/doc.pdf',
          size: 2048,
          etag: '"etag-no-sha"',
          lastModified: '2026-11-25T10:00:00.000Z'
          // sha256 omitted!
        }
      ]
    });

    const result = await verifyRecoverySet(tempRoot);
    // K.14.1.7.5 contract: closes Agent B Finding FP-05
    expect(result.decision).toBe(DECISION_OUTCOMES.FAIL);
  });

  it('T25f & T23b: CopyObject journal bound to wrong responseId or wrong publicationAttemptId MUST fail closed', async () => {
    writeVerifiedRecoverySet(tempRoot, {
      mongoOverrides: {
        responses: [
          {
            _id: 'resp-adv-REAL',
            formId: 'form-adv-001',
            publicationAttemptId: 'pub-attempt-REAL',
            commitStatus: 'committed',
            answers: [{ questionId: 'q1', value: { key: 'forms/form-adv-001/responses/doc.pdf', size: 2048 } }]
          }
        ],
        storageJournals: [
          {
            operationId: 'op-copy-wrong-binding',
            type: 'CopyObject',
            bucket: 'paperless',
            sourceKey: 'staging/forms/form-adv-001/lease-r1/doc.pdf',
            destinationKey: 'forms/form-adv-001/responses/doc.pdf',
            responseId: 'resp-adv-OTHER-TENANT',
            publicationAttemptId: 'pub-attempt-STALE',
            status: 'COMMITTED',
            payloadSize: 2048,
            payloadHash: 'a1'.repeat(32)
          }
        ]
      }
    });

    const result = await verifyRecoverySet(tempRoot);
    // K.14.1.7.5 contract: closes Agent B Finding FP-03 (responseId & publicationAttemptId correlation)
    expect(result.decision).toBe(DECISION_OUTCOMES.FAIL);
  });

  it('T25g: Missing mongoData.responses collection in backup fails closed', async () => {
    writeVerifiedRecoverySet(tempRoot, {
      mongoOverrides: {
        responses: undefined
      }
    });

    const result = await verifyRecoverySet(tempRoot);
    // K.14.1.7.5 contract: closes Agent B Finding FP-07
    expect(result.decision).toBe(DECISION_OUTCOMES.FAIL);
    expect(result.diagnosticCodes).toContain(DIAGNOSTIC_CODES.MALFORMED_MONGO_BACKUP);
  });

  it('T25h: Malformed negative/string payloadSize or non-hex payloadHash fails closed', async () => {
    writeVerifiedRecoverySet(tempRoot, {
      mongoOverrides: {
        storageJournals: [
          {
            operationId: 'op-copy-malformed',
            type: 'CopyObject',
            bucket: 'paperless',
            sourceKey: 'staging/forms/form-adv-001/lease-r1/doc.pdf',
            destinationKey: 'forms/form-adv-001/responses/doc.pdf',
            responseId: 'resp-adv-001',
            publicationAttemptId: 'pub-attempt-001',
            status: 'COMMITTED',
            payloadSize: '2048', // string instead of integer
            payloadHash: 12345 // numeric instead of 64-char hex string
          }
        ]
      }
    });

    const result = await verifyRecoverySet(tempRoot);
    expect(result.decision).toBe(DECISION_OUTCOMES.FAIL);
  });
});
```

---

### 5.4 Suite 4: Live MinIO Conformance Skeleton (`server/src/controllers/storageStreamingMinioE2E.test.js` — Gated on Docker/MinIO)

```javascript
/**
 * Phase 2D.1K.14.1.7.5 — Real MinIO Streaming, CopyObject ETag/Byte Verification & Cleanup E2E
 * Uses testUtils/minioTestHelper.js (ports 9010/9011) + testUtils/replSetHelper.js
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import StorageJournal from '../models/storageJournal.js';
import Response from '../models/response.js';
import storageService from '../services/StorageService.js';
import s3Provider from '../services/S3StorageProvider.js';
import { startReplSet, stopReplSet } from '../testUtils/replSetHelper.js';
import {
  MINIO_TEST_CONFIG,
  startMinioTestContainer,
  emptyTestBucket,
  setupTestStorageEnv,
  createTestS3Client
} from '../testUtils/minioTestHelper.js';

describe('Phase 2D.1K.14.1.7.5: Real MinIO Streaming & CopyObject Provenance E2E', () => {
  let replSet;
  let restoreEnv;
  let minioClient;

  beforeAll(async () => {
    await startMinioTestContainer({ ensureBucket: true });
    restoreEnv = setupTestStorageEnv(MINIO_TEST_CONFIG).restoreEnv;
    s3Provider.init();
    minioClient = createTestS3Client(MINIO_TEST_CONFIG);
    replSet = await startReplSet([StorageJournal, Response]);
  }, 45000);

  afterAll(async () => {
    await emptyTestBucket().catch(() => {});
    if (minioClient) await minioClient.destroy();
    await stopReplSet(replSet);
    if (restoreEnv) restoreEnv();
  });

  beforeEach(async () => {
    await emptyTestBucket();
    await StorageJournal.deleteMany({});
    await Response.deleteMany({});
  });

  it('T01 + T21 (Live MinIO): Streamed upload -> CopyObject promotion -> GetObject SHA-256 matches journal', async () => {
    const tmpPath = path.join(os.tmpdir(), `minio-stream-${crypto.randomUUID()}.bin`);
    const raw = crypto.randomBytes(6 * 1024 * 1024 + 1337); // >5MB stream test against live MinIO
    fs.writeFileSync(tmpPath, raw);
    const oracleHash = crypto.createHash('sha256').update(raw).digest('hex');

    try {
      const stagingKey = `staging/forms/f1/lease1/obj.bin`;
      const finalKey = `forms/f1/responses/obj.bin`;

      const putRes = await storageService.uploadFile(
        fs.createReadStream(tmpPath),
        stagingKey,
        'application/octet-stream',
        { returnMetadata: true }
      );
      expect(putRes.payloadSize).toBe(raw.length);
      expect(putRes.payloadHash).toBe(oracleHash);

      await storageService.copyFile(stagingKey, finalKey, {
        payloadSize: putRes.payloadSize,
        payloadHash: putRes.payloadHash
      });

      const getResp = await minioClient.send(
        new GetObjectCommand({ Bucket: MINIO_TEST_CONFIG.BUCKET, Key: finalKey })
      );
      const wireHash = crypto.createHash('sha256');
      let wireBytes = 0;
      for await (const chunk of getResp.Body) {
        wireHash.update(chunk);
        wireBytes += chunk.length;
      }

      expect(wireBytes).toBe(raw.length);
      expect(wireHash.digest('hex')).toBe(oracleHash);
    } finally {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    }
  });
});
```

---

## 6. Coverage Matrix: All 25 Mandated Specs -> Tests, Oracles & Failure Gates

| # | Mandated Specification | Target Test ID(s) | Fault / Oracle Strategy | Current Baseline Verdict |
|---|---|---|---|---|
| **1** | Disk-backed file upload hashes the exact uploaded chunks | `T01` (Unit FS + E2E Multer) | Chunk-by-chunk transport hash vs `sha256(fs.readFileSync)` | Exposed **GAP-01/02** (double-read + buffer concat) |
| **2** | Buffer-backed upload hashes the exact uploaded buffer | `T02` | Transport `Buffer.compare` + SHA-256 oracle | Partially works (`normalizePayload`); return metadata missing |
| **3** | Empty file (0 bytes, `e3b0c442...b855`) | `T03` (Storage + HTTP gate) | `Buffer.alloc(0)` & `Readable.from([])` -> `0` & `EMPTY_SHA256`; HTTP 400 on `fileTypeFromFile` | Storage works if non-null guard holds; HTTP rejects `400` |
| **4** | Large file processed without whole-file buffering | `T04` (64 MB causal stream) | **Gate before EOF** until transport consumes 512 chunks + `!Buffer.isBuffer(Body)` + `<16MB` memory delta | **FAILS** on current `Buffer.concat` (`GAP-02`) |
| **5** | Multiple stream chunks | `T05` | Irregular chunk sizes, `Uint8Array`, `subarray(byteOffset)`, async delays | Works in `Buffer.concat`; must survive streaming rewrite |
| **6** | Source stream emits an error | `T06` | `stream.destroy(new Error('EIO'))` mid-stream | **AT RISK** (`responseController.js:647` silent `on('error', () => {})`) |
| **7** | Upload consumer fails before completion | `T07` | Consumer throws `ECONNRESET` after 2 chunks; asserts source stream destroyed & closed | Untested; current buffering hides consumer-stream abort |
| **8** | Premature stream close | `T08` | `source.destroy()` with **no error arg** after partial chunks | **FAILS CLOSED REQUIREMENT** (naive `for await` treats close without err as EOF!) |
| **9** | Upload promise rejects after consuming some bytes | `T09` | Consumer drains partial/full bytes then throws `TimeoutError`; verifies no `copyFile` / `Response` | Partially covered in `StorageService.test.js`; needs controller/stream proof |
| **10** | Digest is not finalized on failed upload | `T10` | Verifies no provenance object returned and zero `CONFIRMED`/`COMMITTED` journals persist partial hash | **FAILS DESIGN CHECK** (`normalizePayload` computes & stores digest *before* S3 runs!) |
| **11** | Byte count matches actual uploaded bytes | `T11` | UTF-8 vs byte length + adversarial spoofed `file.size = 9999999` | **EXPOSES GAP-03** (`responseController.js:156` prefers `file.size > 0`) |
| **12** | SHA-256 matches independently computed test fixture bytes | `T12` | Independent `crypto.createHash('sha256')` oracle on binary/null/high-bit vectors | Partially covered; needs independent oracle separation |
| **13** | Source file is modified after stream has been opened (TOCTOU) | `T13` | `fs.writeSync` at offset 64KB inside `stream.once('open')` | **EXPLOITABLE TODAY** (`GAP-01`: `hash(A)` stored with S3 bytes `B`) |
| **14** | Source file is replaced before stream opens | `T14` | `fs.unlinkSync` + `fs.writeFileSync(pdfB)` between validation & `createReadStream` | **EXPLOITABLE TODAY** (`GAP-01`) |
| **15** | Source file is truncated during reading | `T15` | `fs.truncateSync(file, 32KB)` on first `'data'` chunk | **EXPLOITABLE TODAY** (`GAP-01/03`: claims 256KB for 64KB object) |
| **16** | Two upload attempts use different source bytes | `T16` | Failed Attempt 1 (`pdfX`) -> Attempt 2 (`pdfY`); verifies zero cache/key/attempt bleed | Needs explicit negative cross-attempt check |
| **17** | Retry does not reuse a consumed stream | `T17` | Re-passing consumed `Readable` must reject rather than silently hashing 0 bytes | Untested today; critical for streaming rewrite |
| **18** | Internal SDK retry behavior is represented honestly | `T18` | Real `S3Client` + custom `requestHandler` inspecting `maxAttempts=1` vs `maxAttempts=2` | Current tests stub `client.send` (bypassing SDK retry middleware) |
| **19** | Multipart failure does not produce committed metadata | `T19a`, `T19b` | 2nd file promotion failure + `AbortMultipartUploadCommand` contract | Partially tested in `durableSubmissionReplicaSet.test.js` (mocked storage) |
| **20** | Ambiguous upload outcome is not incorrectly marked successful | `T20a`, `T20b` | `TimeoutError`/`AbortError` -> `StorageJournal.status === 'AMBIGUOUS'`, `quarantinedUntil > now`, `isDrained === false` | Partially covered in `storageJournalIntegration.test.js`; needs real `StorageService` + controller path |
| **21** | Successful staging upload propagates exact size and hash into CopyObject | `T21` | E2E Multer -> `PutObject` -> `CopyObject` -> MongoDB `StorageJournal` equality with S3 wire bytes | Needs E2E propagation from **uploaded** stream (not Read 1!) |
| **22** | CopyObject destination journal retains correct response ID | `T22` | Assert `copyJournal.responseId === createdResponse._id` (incl. txn retries) | Wired in `responseController.js:714`, lacks dedicated E2E adversarial assertion |
| **23** | CopyObject destination journal retains correct publication attempt ID | `T23a`, `T23b` | Assert `copyJournal.publicationAttemptId === createdResponse.publicationAttemptId` | **WILL FAIL TODAY (`GAP-05`)** — field missing from `StorageJournal` schema & `copyFile` |
| **24** | Staging cleanup after successful promotion does not invalidate recovery verification | `T24a`, `T24b` | Real `performStagingCleanup()` + `verifyRecoverySet()` (`sourceKey` missing from inventory) | Exposes interaction between `PutObject` `CONFIRMED` + `recoveryVerifier.js:954` |
| **25** | Missing or incorrect metadata continues to fail closed | `T25a`–`T25h` | Null/wrong size/hash on `CopyObject` & `PutObject`, missing inventory `sha256`, missing `responses`, wrong `responseId`/`attemptId` | `T25a–c` pass today; `T25d–g` expose **GAP-06** False-PASS holes |

---

## 7. Regression Verification Execution Plan

After Phase 2D.1K.14.1.7.5 production and verifier changes are implemented alongside the four new suites above, execute in `server/` without relaxing timeouts or skipping cases:

1. **Fast Unit & Stream Fault Gate:**
   ```bash
   cd server && npx vitest run \
     src/services/StorageService.test.js \
     src/services/storageStreamingProvenance.test.js \
     src/utils/recoveryVerifier.test.js \
     src/utils/recoveryVerifierAdversarial.test.js
   ```
2. **Replica-Set Transactional, TOCTOU & Fence Regression Gate:**
   ```bash
   cd server && npx vitest run \
     src/controllers/uploadToctouAndProvenance.test.js \
     src/controllers/f05F06RemediationVerification.test.js \
     src/controllers/fencingVerification.test.js \
     src/controllers/coldStorageBarrierVerification.test.js \
     src/controllers/durableSubmissionReplicaSet.test.js \
     src/controllers/storageJournalIntegration.test.js \
     src/tests/causalFence/
   ```
3. **Optional Live MinIO Wire Verification Gate (requires Docker):**
   ```bash
   cd server && npx vitest run \
     src/services/S3StorageProviderMinioConformance.test.js \
     src/controllers/storageLifecycleMinioE2E.test.js \
     src/controllers/storageStreamingMinioE2E.test.js
   ```
