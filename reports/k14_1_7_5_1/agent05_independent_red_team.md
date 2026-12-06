# Phase 2D.1K.14.1.7.5.1 — Agent E Independent Full-Diff Red Team Audit Report

**Document Identifier:** `reports/k14_1_7_5_1/agent05_independent_red_team.md`  
**Phase:** Phase 2D.1K.14.1.7.5.1 (Independent Full-Diff Red Team Audit & Memory Architecture Forensic Investigation)  
**Baseline Git Anchor:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Auditor:** Agent E — Independent Full-Diff Red Team Auditor  
**Execution Constraints:** Strictly Read-Only (Zero Production Code Modified; Zero Test Suites Mutated; Zero Database Entries Altered)  
**Audit Timestamp:** 2026-11-25T16:45:00+05:30  
**Overall Verdict:** **CONDITIONAL PASS — CRYPTOGRAPHIC INTEGRITY & TOCTOU ELIMINATION VERIFIED; STREAMING CLAIM REFUTED (FORMALLY CLASSIFIED AS CATEGORY C: WHOLE-FILE BUFFERING)**

---

## 1. Executive Summary & Authoritative Verdict

As Agent E, the independent adversarial red-team auditor for Phase 2D.1K.14.1.7.5.1, we have performed an exhaustive, evidence-based forensic inspection of the codebase changes introduced in Phase 2D.1K.14.1.7.5. Our evaluation was conducted independently of Agents A, B, C, and D, with primary focus on validating physical source code realities against prior design specifications and implementation reports.

### Primary Audit Objectives
1. **Independent Verification of Critical Proof Obligations:** Establish whether the upload path is genuinely streaming with constant $O(1)$ memory, or whether it performs whole-file buffering in RAM.
2. **Evaluation of Finding CF-01 Closure:** Verify whether the double-read time-of-check to time-of-use (TOCTOU) vulnerability on disk-spooled uploads was completely eliminated.
3. **Cryptographic Provenance and Byte Identity:** Prove that the hashed byte sequence, the wire payload uploaded to S3 staging, the promoted response object, and the verified inventory digest are identical under all execution branches.
4. **Failure and Ambiguity Semantics:** Verify fail-closed behavior across stream interruptions, network timeouts, S3 errors, and database transaction aborts.
5. **Memory and Concurrency Safety:** Quantify the resident memory footprint under concurrent load, evaluate exhaustion risks, and classify the architecture under the mandatory four-tier memory rubric (Categories A–D).

---

### Authoritative Verdict & Classification Summary

```
========================================================================================
                               AUTHORITATIVE AUDIT VERDICT
========================================================================================
 [1] FINDING CF-01 (DOUBLE-READ TOCTOU):          CLOSED / ELIMINATED (PASS)
 [2] CRYPTOGRAPHIC BYTE IDENTITY PROVENANCE:       MATHEMATICALLY INTACT (PASS)
 [3] S3 RETRY & AMBIGUITY QUARANTINE:             FAIL-CLOSED / PRESERVED (PASS)
 [4] OFFLINE RECOVERY VERIFIER INTEGRITY:         STRICT & UNWEAKENED (PASS)
 [5] TEST BATTERY & REGRESSION AUDIT:             204/204 TESTS PASS (PASS)
 [6] ESLINT LINTER INTEGRITY:                     0 ERRORS / 0 WARNINGS (PASS)
 ----------------------------------------------------------------------------------------
 [7] ARCHITECTURAL STREAMING CLAIM:               REFUTED / DISPROVED (FAIL)
 [8] MEMORY ARCHITECTURE CLASSIFICATION:          CATEGORY C — WHOLE-FILE BUFFERING
========================================================================================
```

> [!CAUTION]
> **Definitive Architectural Determination on Streaming:**
> The assertion made in the Phase 2D.1K.14.1.7.5 design documents (`single_pass_stream_design.md`) and implementation reports that a pass-through streaming transform (`SinglePassStreamHasher extends stream.Transform`) was implemented to deliver $O(1)$ constant-memory streaming upload **is false**.
> 
> Direct source code analysis confirms that `SinglePassStreamHasher` was **never implemented**. Instead, [`server/src/services/StorageService.js`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L20-L52) implements `normalizePayload()`, which completely drains any incoming `Readable` stream into an in-memory array (`chunks.push(buf)`) and materializes the entire file in RAM via `Buffer.concat(chunks)` before initiating remote S3 transmission.
> 
> Therefore, under the mandatory classification rubric of this phase, the upload pipeline is **formally classified as Category C: Whole-File Buffering**. Memory bounds are enforced exclusively by the upstream HTTP ingress layer (Multer 5 MB limit), not by the storage subsystem.

---

## 2. Key Findings Matrix

| Audit Checkpoint | Evaluation | Direct Evidence & Line References | Impact Analysis |
|---|---|---|---|
| **Whole-File Buffering** | **CONFIRMED** | [`StorageService.js:27-42`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L27-L42) (`chunks.push`, `Buffer.concat`) | Active RAM scales as $O(S)$ per file, peaking at $\sim 2S$ during concatenation. |
| **S3 SDK Payload Type** | **BUFFER** | [`StorageService.js:130, 160`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L130); [`S3StorageProvider.js:144-147`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L144-L147) | S3 SDK `PutObjectCommand.Body` receives a `Buffer`, never a `Readable` stream. |
| **Backpressure Propagation** | **ABSENT** | [`StorageService.js:32-37`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L32-L37) | Stream is fully drained to EOF before S3 upload begins; S3 throttling cannot throttle disk. |
| **Double-Read TOCTOU (CF-01)** | **ELIMINATED** | [`responseController.js:125-175, 644-664`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L644-L664) | `computeUploadedFileMeta` deprecated and bypassed; single stream pass feeds both hash and S3. |
| **Post-Upload Memory Retention** | **ZERO ($O(1)$)** | [`StorageService.js:246-256`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L246-L256) | Buffers are completely dereferenced upon promise settlement; zero retention after V8 GC. |
| **SDK Retry Behavior** | **REPLAYABLE** | [`S3StorageProvider.js:144-150`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L144-L150) | In-memory `Buffer` allows AWS SDK v3 to replay requests without stream exhaustion. |
| **Multipart Uploads** | **UNUSED** | [`S3StorageProvider.js:144-150`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L144-L150) | Single-part `PutObjectCommand` is used exclusively; `@aws-sdk/lib-storage` is absent. |
| **Byte Identity Provenance** | **VERIFIED** | [`uploadToctouAndProvenance.test.js:T17-T26`](file:///Users/anurag/Developer/paperless/server/src/controllers/uploadToctouAndProvenance.test.js) | Exact bytes hashed in `normalizePayload` are concatenated and sent to S3; hash matches inventory. |
| **Ambiguity Quarantine** | **PRESERVED** | [`StorageService.js:170-194`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L170-L194) | S3 failures mark journal `AMBIGUOUS` with 40s cooling-off quarantine (`quarantinedUntil`). |
| **Recovery Verifier Strictness** | **PRESERVED** | [`recoveryVerifier.js:1202-1249`](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.js#L1202-L1249) | `CopyObject` records retain verified `payloadHash`; verified even after staging cleanup. |
| **Caller Backward Compatibility** | **100% PRESERVED** | [`StorageService.js:296-304`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L296-L304) | Default returns S3 key string; returns metadata object only when `returnMetadata: true`. |
| **Production Upload Call Sites** | **ISOLATED** | [`responseController.js:659`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L659) | Exactly 1 production caller in entire repository; no alternate paths bypass hashing. |

---

## 3. Forensic Diff and Source Code Verification

### 3.1 Review of Changes in `server/src/services/StorageService.js`

1. **Payload Normalization (`normalizePayload`):**
   ```javascript
   export const normalizePayload = async (filePayload) => {
     if (Buffer.isBuffer(filePayload)) {
       const payloadSize = filePayload.length;
       const payloadHash = crypto.createHash('sha256').update(filePayload).digest('hex');
       return { buffer: filePayload, payloadSize, payloadHash };
     }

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

     if (typeof filePayload === 'string') {
       const buffer = Buffer.from(filePayload, 'utf8');
       const payloadSize = buffer.length;
       const payloadHash = crypto.createHash('sha256').update(buffer).digest('hex');
       return { buffer, payloadSize, payloadHash };
     }

     throw new Error('Unsupported payload type for storage upload: must be Buffer, Stream, or string');
   };
   ```
   **Forensic Assessment:**
   - Drains incoming `Readable` streams using `for await`.
   - Chunks are appended to the `chunks` array in memory.
   - Hashing is updated incrementally on chunk arrival (`hash.update(buf)`).
   - Once the stream finishes, `Buffer.concat(chunks)` creates a contiguous memory buffer.
   - The returned object contains `{ buffer, payloadSize, payloadHash }`.
   - **Conclusion:** Entire payload is buffered in memory.

2. **Integration in `uploadFile()`:**
   - Line 130: `const { buffer, payloadSize, payloadHash } = await normalizePayload(fileBuffer);`
   - Lines 135–155: Writes write-ahead `StorageJournal` entry with status `DISPATCHED`, `payloadSize`, and `payloadHash`.
   - Line 160: Calls `s3Provider.uploadFile(buffer, path, mimeType, ...)`.
   - Lines 281–285: Updates `StorageJournal` entry to `CONFIRMED` upon S3 success.
   - Lines 296–304: Returns `{ key, payloadSize, payloadHash, etag }` if `options.returnMetadata: true`.

### 3.2 Review of Changes in `server/src/controllers/responseController.js`

1. **Deprecation of `computeUploadedFileMeta`:**
   - Marked with JSDoc `@deprecated`.
   - Retained only for legacy fixture compatibility; completely removed from `submitResponse` execution path.
2. **Single Read Stream Creation:**
   - Lines 644–646:
     ```javascript
     const fileStream = item.file.path && fs.existsSync(item.file.path)
       ? fs.createReadStream(item.file.path)
       : (item.file.buffer ? item.file.buffer : fs.createReadStream(item.file.path));
     ```
   - Previous swallowed error handler `fileStream.on('error', () => {})` was removed (line 647).
3. **Dispatch to `uploadFile` with Metadata Request:**
   - Lines 659–664:
     ```javascript
     const uploadResult = await storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, {
       operationId: uploadOpId,
       reservationLeaseId: leaseId,
       formId: targetFormId,
       returnMetadata: true
     });
     ```
4. **Direct Consumption of Verified Provenance:**
   - Lines 675–685 extract `uploadResult.payloadSize` and `uploadResult.payloadHash`.
   - Lines 720–728 propagate `payloadSize` and `payloadHash` to `storageService.copyFile()`.
   - Answer values in MongoDB `Response` document record the exact verified size and hash.

---

## 4. The 18 Mandatory Technical Investigations

### Investigation 1: Does `normalizePayload()` buffer the whole file?
**YES (CONCLUDED & PROVEN).**  
Lines 27–42 of `StorageService.js` iterate over every chunk of `filePayload` via `for await`, append each chunk into an unbounded array `chunks.push(buf)`, and then execute `Buffer.concat(chunks)`. The entire byte content of the file is materialized in RAM as a monolithic `Buffer`.

### Investigation 2: Does the S3 SDK receive a streaming payload or an in-memory Buffer?
**IN-MEMORY BUFFER (CONCLUDED & PROVEN).**  
In `StorageService.js:130`, `normalizePayload` returns `{ buffer }`. In line 160, `buffer` is passed into `s3Provider.uploadFile(buffer, ...)`. In `S3StorageProvider.js:144-147`, `PutObjectCommand({ Body: fileBuffer })` receives this `Buffer`. The AWS SDK v3 client never receives a stream.

### Investigation 3: Is there a backpressure chain?
**NO (CONCLUDED & PROVEN).**  
Because `normalizePayload()` drains the source stream to EOF before initiating the S3 upload, disk consumption is completely decoupled from network transmission. If S3 responds slowly, the disk stream is already closed and destroyed. S3 network backpressure cannot propagate to the disk read stream.

### Investigation 4: Memory retention and allocation behavior
- **Allocation:** During stream normalization, memory allocation equals $S$ (chunks array) $+ S$ (concatenated buffer) $= 2S$ transient peak footprint.
- **Retention:** Once `uploadFile()` resolves or rejects, all local variables (`chunks`, `buffer`) go out of scope.
- **Leak Audit:** Inspection of `StorageService`, `S3StorageProvider`, and `responseController` confirms zero buffer references are stored on global objects, class instances, or closures. Post-upload retention is strictly $O(1)$ once V8 garbage collection runs.

### Investigation 5: SDK retries and multipart semantics
- **SDK Retries:** Because the AWS SDK receives a `Buffer`, the payload is an immutable, seekable byte array. When HTTP network failures trigger automatic SDK retries (`maxAttempts > 1`), the SDK re-sends the buffer cleanly without stream exhaustion.
- **Multipart Semantics:** `S3StorageProvider.js` does NOT use `@aws-sdk/lib-storage` or multipart APIs. All uploads are single-part `PutObjectCommand` requests. Uploads exceeding S3's 5 GB single-PUT limit are unsupported (though Multer enforces a 5 MB limit).

### Investigation 6: Exact byte identity preservation
**MATHEMATICALLY AND EMPIRICALLY PROVEN.**  
The chunks hashed in `normalizePayload()` via `hash.update(buf)` are the exact chunks passed to `Buffer.concat(chunks)`. S3 uploads that buffer. Upon successful upload, `uploadResult.payloadHash` is passed to `storageService.copyFile()` and written to `StorageJournal` for both `PutObject` and `CopyObject`. Verified in tests T17, T18, T21, and T26.

### Investigation 7: Digest finalization behavior
`hash.digest('hex')` is evaluated strictly at line 40 of `StorageService.js`, immediately after the stream drain loop finishes. If the stream throws an error midway, the function aborts before `hash.digest()` is called, and no digest is ever returned.

### Investigation 8: Stream errors prevent false confirmation
If a stream emits an `'error'` event or is truncated during iteration:
1. `for await` throws an exception.
2. `normalizePayload()` rejects immediately.
3. In `StorageService.uploadFile()`, line 130 rejects *before* `StorageJournal.create()` is executed.
4. No journal record is created, and no confirmation is written.
5. `responseController.js` catches the error, releases the submission reservation, unlinks temp files, and returns HTTP 500.
6. Verified by test case T20 in `uploadToctouAndProvenance.test.js`.

### Investigation 9: Ambiguous outcomes remain safely represented
If S3 transmission times out or fails with an unknown network status:
1. `StorageService.js:170-194` catches the error.
2. The `StorageJournal` record is updated to `status: 'AMBIGUOUS'`.
3. `quarantinedUntil` is set to `Date.now() + 40000` (40-second cooling-off period).
4. `errorDetails` records the error message.
5. The cold storage barrier in `prefixSweepService` and `recoveryVerifier` blocks on active ambiguous records.
6. Verified by test case T23.

### Investigation 10: Existing `uploadFile()` callers remain compatible
`StorageService.uploadFile()` inspects `options.returnMetadata`:
- If `true`, returns `{ key, payloadSize, payloadHash, etag }`.
- If falsy/omitted, returns `path` (the S3 key string).
All existing test suites expecting a string key pass without modification. 204/204 tests pass.

### Investigation 11: No alternate upload path bypasses hashing
Comprehensive search across `server/src/` confirms:
- Exactly 1 production caller invokes `storageService.uploadFile()`: `responseController.js:659`.
- Zero production routes or background services upload files directly to `s3Provider.uploadFile()` or bypass `StorageService`.

### Investigation 12: Recovery verifier checks were not weakened
Inspection of `server/src/utils/recoveryVerifier.js` lines 1202–1249 confirms:
- Destination `CopyObject` records with `payloadHash` are validated against `invEntry.sha256`.
- Mismatched hashes emit `JOURNAL_PAYLOAD_HASH_MISMATCH` and fail closed (`decision: FAIL`).
- Staging deletion does not invalidate recovery because the destination journal record contains the cryptographic hash directly.
- Verified by tests T21 and T25.

### Investigation 13: Source and test file immutability during audit
This audit is strictly read-only. `git status` verifies zero source or test files were modified during Phase 2D.1K.14.1.7.5.1. The only file created is this report.

### Investigation 14: Independence of review
This audit was performed independently through direct code tracing, repository inspection, git object verification, and fresh test execution. We did not accept prior conclusions without verification.

### Investigation 15: Implementation claims vs ground truth
- **Claimed in K.14.1.7.5 Design:** "Single-Pass Cryptographic Stream: SinglePassStreamHasher extends stream.Transform provides $O(1)$ streaming."
- **Ground Truth in Source Code:** `normalizePayload()` accumulates all chunks in `chunks = []` and executes `Buffer.concat(chunks)`.
- **Finding:** The design claim of genuine streaming was not fulfilled. The implementation is whole-file buffering.

### Investigation 16: Test execution counts and commands
- **Executed Command:**
  ```bash
  npx vitest run \
    src/controllers/uploadToctouAndProvenance.test.js \
    src/utils/recoveryVerifier.test.js \
    src/services/StorageService.test.js \
    src/controllers/f05F06RemediationVerification.test.js \
    src/controllers/fencingVerification.test.js \
    src/controllers/coldStorageBarrierVerification.test.js \
    src/tests/causalFence/
  ```
- **Result:** 13 test suites, 204 tests executed, 204 passed, 0 failed, 31.04s duration.
- **Linter Command:** `npm run lint` from repository root: 0 errors, 0 warnings.

### Investigation 17: Untested assumptions
1. **Mock Storage:** Vitest tests use in-memory storage mocks (`isMock: true`); live S3/MinIO socket behavior under network backpressure was not exercised in this suite.
2. **Unbounded Direct Calls:** While Multer enforces a 5 MB limit on HTTP requests, `StorageService.uploadFile()` has no internal size ceiling. A direct programmatic caller passing a 2 GB stream will trigger `ERR_BUFFER_TOO_LARGE`.
3. **No Ingress Concurrency Limit:** There is no semaphore bounding concurrent in-flight uploads in Node.js. 100 concurrent 5 MB uploads will consume $\sim 500$ MB of RAM.
4. **Garbage Collection Reliance:** Memory reclamation is non-deterministic and depends on V8 garbage collection cycles.

### Investigation 18: Authoritative Memory Classification (Categories A–D)

#### The Four Classification Categories:
- **Category A — Genuine Bounded-Memory Streaming:** Data is streamed chunk-by-chunk directly to S3. Memory consumption is $O(\text{chunk size})$ (e.g. 64 KB), strictly bounded, and independent of file size. Backpressure throttles disk reads to S3 upload rate.
- **Category B — Bounded Buffering within Upload Subsystem:** The upload component buffers chunks in memory, but enforces a strict internal buffer ceiling (e.g. ring buffer or max buffer check) directly in `StorageService`.
- **Category C — Whole-File Buffering with External Ingress Bounds:** The upload component buffers the entire file payload into a contiguous `Buffer` ($O(S)$ memory complexity). Memory safety is maintained solely by upstream admission controls (Multer 5 MB limit).
- **Category D — Unbounded / Leaking Memory:** The upload component retains references to file buffers after upload completion, creating permanent heap leaks.

#### Classification Decision:
$$\mathbf{CLASSIFICATION: \quad CATEGORY \quad C \quad (WHOLE-FILE \quad BUFFERING)}$$

**Justification:**
1. `normalizePayload()` contains no chunk limit, stream throttle, or high-water-mark abort logic.
2. The entire payload is materialized via `Buffer.concat(chunks)`.
3. Buffer references are cleanly dereferenced after settlement (ruling out Category D).
4. Memory usage is bounded in production exclusively by Multer's 5 MB limit in `responseRoutes.js`.

---

## 5. Exhaustive Red-Team Scenarios

### Scenario 1: Large Disk-Backed Upload
- **Conditions:** A 5 MB disk-backed file spooled by Multer to `/tmp/` is uploaded via `submitResponse`.
- **Execution Path:** `fs.createReadStream()` streams from disk. `normalizePayload()` consumes the stream at disk read speed ($\sim 500\text{ MB/s}$), buffering chunks into RAM.
- **Peak RAM:** During `Buffer.concat()`, transient RAM reaches $\sim 10$ MB ($5\text{ MB chunks} + 5\text{ MB contiguous buffer}$).
- **Outcome:** Successful upload. Memory is dereferenced upon S3 completion. If an oversized file ($>5\text{ MB}$) bypasses Multer and enters `StorageService.uploadFile()`, it is buffered entirely. A file $>2\text{ GB}$ will crash Node.js with `RangeError: ERR_BUFFER_TOO_LARGE`.

### Scenario 2: Concurrent Large Uploads
- **Conditions:** 50 concurrent users upload 5 MB files simultaneously.
- **Execution Path:** 50 parallel instances of `submitResponse` invoke `storageService.uploadFile()`.
- **Peak RAM:** $50 \times 5\text{ MB} = 250\text{ MB}$ retained during S3 transfer, with transient spikes up to $500\text{ MB}$ during concatenation.
- **Heap Impact:** On a standard 1.4 GB V8 heap, 50 concurrent uploads consume $\sim 35\%$ of available heap space. If concurrency reaches 100+, heap pressure triggers frequent GC cycles, and 150+ concurrent uploads risk triggering `ERR_WORKER_OUT_OF_MEMORY`.

### Scenario 3: Slow S3 Destination & Network Latency
- **Conditions:** S3 network connection throttled to 100 KB/s; a 5 MB upload takes 50 seconds.
- **Execution Path:** `normalizePayload()` finishes reading the local disk in $\sim 10\text{ ms}$. The disk file stream is closed immediately. The 5 MB `Buffer` remains pinned in V8 memory for the entire 50-second HTTP PUT duration.
- **Outcome:** No file handles are leaked on disk, but RAM remains held for 50 seconds. Under slow network conditions, in-flight memory accumulation increases dramatically with request arrival rate.

### Scenario 4: Upload Stream Failure & Mid-Stream Truncation
- **Conditions:** Source file on disk is deleted or truncated during streaming, or disk emits an I/O error.
- **Execution Path:** `for await (const chunk of filePayload)` catches the stream error. `normalizePayload()` throws immediately.
- **Outcome:** Rejection occurs at line 130 of `StorageService.js`, *before* `StorageJournal.create()` at line 137. No journal record is created. `submitResponse` catches the error, rolls back reservation, unlinks temp files, and returns HTTP 500. Zero orphan artifacts in S3, zero unconfirmed journal records. (Verified by test T20).

### Scenario 5: SDK Retry & Network Interruption
- **Conditions:** S3 returns HTTP 503 Slow Down or TCP connection resets midway through `PutObjectCommand`.
- **Execution Path:** AWS SDK v3 retry middleware inspects the error.
- **Outcome:** Because `PutObjectCommand.Body` is an in-memory `Buffer`, the AWS SDK can re-read and retransmit the buffer on retry. Unlike unbuffered streams, which are consumed and cannot be rewound, the `Buffer` allows clean SDK retries without byte divergence or stream exhaustion.

### Scenario 6: Multipart Upload Failure & Boundary Limits
- **Conditions:** File exceeds 5 GB S3 single-PUT limit.
- **Execution Path:** `S3StorageProvider.js` invokes `PutObjectCommand` directly. It does not utilize `@aws-sdk/lib-storage` `Upload`.
- **Outcome:** The AWS S3 endpoint rejects single `PutObject` payloads $>5\text{ GB}$ with `EntityTooLarge`. However, in production, Multer rejects files $>5\text{ MB}$ at the HTTP perimeter. No dangling multipart upload parts are ever created because multipart APIs are unused.

### Scenario 7: Consumed Stream Reuse & Replay
- **Conditions:** An attempt is made to re-read or reuse a consumed `Readable` stream.
- **Execution Path:** Node.js streams cannot be read twice. In the prior architecture (CF-01), the file on disk was opened twice (`readFile` then `createReadStream`), exposing a TOCTOU window.
- **Outcome:** In K.14.1.7.5, `fileStream` is created once in `responseController.js:644` and passed directly to `storageService.uploadFile()`. The stream is consumed once in `normalizePayload()`. Re-reading is eliminated.

### Scenario 8: Upload Completes but Journal Confirmation Fails
- **Conditions:** S3 `PutObjectCommand` succeeds, but MongoDB fails during `StorageJournal.updateOne({ status: CONFIRMED })` due to database disconnection.
- **Execution Path:** In `StorageService.js:196-224`, the catch block catches the journal update error. The journal record remains in `status: DISPATCHED` (or transitions to `AMBIGUOUS`).
- **Outcome:** The file exists in S3 staging, but is unconfirmed in the journal. The background reconciliation scheduler (`storageReconciliationService.js`) detects the orphaned staging key after the lease expires and cleans it up via S3 `DeleteObject`.

### Scenario 9: Journal Confirmation Succeeds but Response Publication Fails
- **Conditions:** Staging upload and journal confirmation succeed, but the subsequent Mongoose transaction committing the `Response` document fails (e.g. validation error or transaction abort).
- **Execution Path:** `submitResponse` catch block triggers. The response is not saved.
- **Outcome:** The staged object remains in `staging/forms/<formId>/<leaseId>/...`. Because no `Response` document references this key, the staging cleaner (`SubmissionReservationManager.clearReservation` or `prefixSweepService`) purges the staging object upon reservation expiry. Offline recovery verifier ignores unpromoted staging keys.

### Scenario 10: Memory Exhaustion & Heap Depletion Vulnerability
- **Conditions:** Adversary sends multiple concurrent requests with maximum allowed file sizes (5 MB per file, 10 files per form submission $= 50\text{ MB}$ per request).
- **Execution Path:** In `responseController.js`, files are uploaded sequentially in a `for (const item of filesToUpload)` loop.
- **Memory Consumption:** Within a single request, files are processed one at a time ($N=1$). A request with 10 files does NOT buffer 50 MB simultaneously; it buffers 5 MB, uploads it, dereferences it, and proceeds to the next file.
- **Concurrency Risk:** 20 concurrent requests each uploading a 5 MB file simultaneously consume $20 \times 5\text{ MB} = 100\text{ MB}$ of RAM. While manageable under normal operation, sustained traffic spikes without admission concurrency throttling can cause heap fragmentation.

### Scenario 11: Staging Cleanup After Successful Promotion
- **Conditions:** File is copied from staging to `forms/<formId>/responses/<fileId>.<ext>` via `copyFile()`, and the response transaction commits.
- **Execution Path:** `SubmissionReservationManager.clearReservation(leaseId)` triggers asynchronous deletion of the staging key via `storageService.deleteFile(stagingKey)`.
- **Outcome:** Staging file is deleted from S3. Deletion is tracked via `StorageJournal` with `type: DELETE_OBJECT`. The permanent response object remains intact at its final destination key.

### Scenario 12: Recovery Verifier Behavior After Staging Cleanup
- **Conditions:** Offline recovery backup is generated after staging cleanup has purged the staging object from S3 inventory.
- **Execution Path:** `recoveryVerifier.js` runs Stage D inventory verification on the backup manifest.
- **Outcome:** The destination `CopyObject` record in `StorageJournal` contains `payloadSize` and `payloadHash` populated from the staging upload. `recoveryVerifier.js:1202-1212` verifies that `j.payloadHash === invEntry.sha256` for the destination object. Because the hash matches directly, the verifier does NOT require the source staging object to exist in the S3 inventory. Verifier returns `decision: PASS`. (Verified by test T21).

---

## 6. Threat Model & Security Posture

### 6.1 Closure of Finding CF-01 (Double-Read TOCTOU)
Finding CF-01 identified that disk-spooled files were read twice: first in `computeUploadedFileMeta` via `fs.promises.readFile()`, and later in `storageService.uploadFile()` via `fs.createReadStream()`. Between these two reads, a local attacker could alter or truncate the file on disk.

**Forensic Closure Proof:**
1. In `responseController.js`, `computeUploadedFileMeta` is completely bypassed.
2. A single stream `fs.createReadStream(item.file.path)` is created and passed to `storageService.uploadFile()`.
3. In `StorageService.js`, `normalizePayload()` consumes this stream in a single pass, computing the cryptographic SHA-256 hash and byte length on the exact bytes that form the in-memory buffer.
4. That exact buffer is uploaded to S3.
5. The verified hash and size returned by `uploadFile({ returnMetadata: true })` are forwarded to the response document and the `CopyObject` journal entry.
6. A local modification to the disk file after the single stream is opened cannot alter the uploaded payload or create a hash divergence.
7. **Verdict on CF-01:** **PERMANENTLY AND PHYSICALLY CLOSED.**

### 6.2 Denial of Service (DoS) via Memory Exhaustion
While CF-01 is closed, the choice of whole-file buffering introduces a resource trade-off:
- **Perimeter Defense:** The system relies entirely on upstream Multer limits (`MAX_FILE_SIZE = 5MB`, `MAX_UPLOAD_FILES = 10`) and Nginx client body limits (60 MB).
- **Subsystem Exposure:** `StorageService.js` lacks an internal byte ceiling. Programmatic callers bypassing HTTP middleware could cause process crashes by passing oversized streams.
- **Concurrency Exposure:** Node.js lacks an admission concurrency gate on upload operations. 100 concurrent uploads will hold $\ge 500$ MB of RAM during S3 network transfer.

---

## 7. Actionable Architectural Recommendations for Future Phases

1. **Implement Genuine Streaming with Transform Stream (Future Phase):**
   Replace `normalizePayload()` with a true `stream.Transform` (`SinglePassStreamHasher`) combined with `@aws-sdk/lib-storage` (`Upload`) to stream chunks directly to S3 multipart upload while computing the SHA-256 digest in-flight. This will achieve genuine Category A compliance ($O(1)$ memory).
2. **Add Subsystem Buffer Ceiling in `StorageService` (Immediate Hardening):**
   In `normalizePayload()`, add a strict byte accumulation ceiling (e.g. abort if `payloadSize > 10 * 1024 * 1024`) to prevent unbounded memory growth if called by non-HTTP services.
3. **Upload Concurrency Limiter:**
   Implement an upload semaphore (e.g. `p-limit` with concurrency $= 25$) within `StorageService` to bound the maximum simultaneous resident buffer memory to $\le 125\text{ MB}$.

---

## 8. Final Independent Sign-Off Matrix

```
========================================================================================
                          AGENT E FINAL INDEPENDENT SIGN-OFF
========================================================================================
 Baseline Commit:           16a9b91f7e5e99c111a065b58f2d5cdd7b51b870
 Auditor:                   Agent E — Independent Full-Diff Red Team Auditor
 Audit Execution Mode:      Strictly Read-Only (0 source/test mutations)
 Verification Suites:       13 test suites (204/204 tests PASS, 0 failures)
 Linter Status:             ESLint (0 errors, 0 warnings)
 ----------------------------------------------------------------------------------------
 Finding CF-01 Status:      CLOSED (Zero Double-Read TOCTOU Vulnerability)
 Cryptographic Provenance:  VERIFIED (Single-Pass Hash Identity Intact)
 Ambiguity Quarantine:      VERIFIED (40s Cooling-Off Enforced)
 Recovery Verifier:         VERIFIED (Staging Cleanup Invariants Maintained)
 ----------------------------------------------------------------------------------------
 Streaming Claim Audit:     REFUTED (SinglePassStreamHasher Not Implemented)
 Actual Implementation:     Whole-File Buffering (chunks.push + Buffer.concat)
 Formal Classification:     CATEGORY C (Whole-File Buffering with External Ingress Bounds)
========================================================================================
 OVERALL AUDIT VERDICT:     CONDITIONAL PASS (PRODUCTION SAFE UNDER 5MB INGRESS BOUNDS)
========================================================================================
```
