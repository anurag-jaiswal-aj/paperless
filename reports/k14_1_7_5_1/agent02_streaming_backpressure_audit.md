# Phase 2D.1K.14.1.7.5.1 Audit Report: Genuine Streaming, Backpressure & Node.js Stream Semantics
**Auditor:** Agent B — Genuine Streaming, Backpressure and Node.js Stream Semantics Auditor  
**Date:** 2026-11-25  
**Scope:** Strictly Read-Only Investigation of Storage Upload Architecture, Stream Transformations, and Backpressure Propagation  
**Target Files Inspected:**
- `server/src/services/StorageService.js`
- `server/src/services/S3StorageProvider.js`
- `server/src/controllers/responseController.js`
- `server/src/controllers/uploadToctouAndProvenance.test.js`
- `server/package.json`
- `node_modules/@aws-sdk/client-s3` (v3.1146.0)
- `node_modules/@smithy/node-http-handler` (v4.12.1)
- `node_modules/@aws-sdk/checksums` (v3.1001.1)
- Prior design artifacts in `reports/k14_1_7_5/`

---

## 1. Executive Summary & Verdict on Critical Proof Obligation PO-B

### Critical Proof Obligation PO-B Verdict: FAILED / DISPROVED
> **Proof Obligation PO-B Requirement:** Prove whether the upload path is genuinely streaming and whether backpressure bounds the amount of data retained in memory. Examine whether `normalizePayload()` buffers the entire stream before passing it to `S3StorageProvider`.

### Verdict Summary:
1. **NOT Genuinely Streaming:** The current upload pipeline in `StorageService.js` is **not** genuinely streaming. Any `Readable` stream passed into `StorageService.uploadFile()` is intercepted by `normalizePayload()`, completely drained chunk-by-chunk into an in-memory array (`chunks = []`), and concatenated into a contiguous in-memory `Buffer` via `Buffer.concat(chunks)` before `s3Provider.uploadFile()` is ever invoked.
2. **Backpressure Does Not Bound Memory:** Because stream consumption is decoupled from remote network transmission into two strictly sequential phases, backpressure from the remote S3 destination **cannot and does not** propagate back to the original byte source.
3. **Unbounded Heap Allocation ($\mathcal{O}(N)$ Memory Complexity):** Memory usage scales linearly with file size $N$. For a file of size $N$, `chunks` retains $N$ bytes of chunk references, and `Buffer.concat(chunks)` allocates an additional continuous block of $N$ bytes (resulting in a transient allocation spike of $\sim 2N$ bytes on the Node.js V8 heap). Payloads approaching or exceeding the V8 heap limit or Node.js maximum buffer limit (`buffer.constants.MAX_LENGTH`, $\sim 4\text{ GB}$) will trigger fatal process crashes (`RangeError: Array buffer allocation failed` or `ERR_BUFFER_TOO_LARGE`).
4. **Severe Architectural Divergence from Phase 2D.1K.14.1.7.5 Design:** Previous documentation in Phase 2D.1K.14.1.7.5 (`reports/k14_1_7_5/stream_error_and_backpressure_analysis.md` and `single_pass_stream_design.md`) asserted that a `SinglePassStreamHasher` subclassing `stream.Transform` was implemented, providing constant $\mathcal{O}(1)$ memory consumption and deferring callbacks to pause `fs.createReadStream`. In reality, **`SinglePassStreamHasher` was never implemented**. Instead, `StorageService.js` implemented `normalizePayload()`, which completely violates the $\mathcal{O}(1)$ memory and genuine streaming claims.

---

## 2. Exhaustive 20-Point Technical Investigation

### Point 1: Actual Node.js Runtime Version
- **Command Output:** `v24.10.0`
- **Environment:** Node.js v24.10.0 running on macOS (`darwin arm64`).
- **Engine Constraints:** `server/package.json` specifies Node dependencies requiring `node >= 20.0.0` (as defined in `@aws-sdk/client-s3/package.json`). Node.js 24 provides modern stream primitives, including native `Readable.toWeb()`, `Readable.fromWeb()`, `stream/promises`, and standard async iteration over streams.

### Point 2: Actual AWS SDK / S3-Compatible SDK Package and Version
- **Direct Dependencies (`server/package.json`):**
  - `@aws-sdk/client-s3`: `^3.1146.0` (Resolved and installed: `3.1146.0`)
  - `@aws-sdk/s3-request-presigner`: `^3.1146.0` (Resolved and installed: `3.1146.0`)
- **Transitive Transport & Checksum Modules:**
  - `@smithy/node-http-handler`: `4.12.1`
  - `@smithy/core`: `3.35.0`
  - `@aws-sdk/checksums`: `3.1001.1`
  - `@aws-sdk/middleware-sdk-s3`: `3.972.77`
- **Omission:** `@aws-sdk/lib-storage` (which provides the high-level streaming multipart `Upload` class) is **not installed** in `server/package.json`.

### Point 3: Exact Upload API Being Called
- **Primary Service Layer:** `StorageService.uploadFile(fileBuffer, path, mimeType, options = {})` at [server/src/services/StorageService.js#L126-L259](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L126-L259).
- **Storage Provider Layer:** `S3StorageProvider.uploadFile(fileBuffer, path, mimeType, options = {})` at [server/src/services/S3StorageProvider.js#L124-L160](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L124-L160).
- **SDK Command Dispatched:** `PutObjectCommand` sent via `this.client.send(command, { abortSignal: signal })` at [server/src/services/S3StorageProvider.js#L144-L152](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L144-L152).

```javascript
// server/src/services/S3StorageProvider.js:144-152
const command = new PutObjectCommand({
  Bucket: this.bucket,
  Key: path,
  Body: fileBuffer,
  ContentType: mimeType,
  ...(options.metadata ? { Metadata: options.metadata } : {})
});

const response = await this.client.send(command, { abortSignal: signal });
```

### Point 4: Accepted Payload Types vs Payload Types Passed to SDK
- **Application Interface (`StorageService.uploadFile`):**
  - JSDoc specifies: `@param {Buffer|Readable} fileBuffer`.
  - Handled input types in `normalizePayload` ([StorageService.js#L20-L52](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L20-L52)):
    1. `Buffer.isBuffer(filePayload)`
    2. Stream: `filePayload && typeof filePayload.pipe === 'function'`
    3. String: `typeof filePayload === 'string'`
- **Internal Normalization (`normalizePayload` Output):**
  - Regardless of whether the input is a `Buffer`, a `Stream`, or a `String`, `normalizePayload` **always returns a single unified object**:
    ```javascript
    return { buffer, payloadSize, payloadHash };
    ```
    where `buffer` is **always** an in-memory Node.js `Buffer`.
- **Payload Passed to S3StorageProvider:**
  - `StorageService.uploadFile` line 160 executes:
    ```javascript
    s3Result = await s3Provider.uploadFile(buffer, path, mimeType, { ... });
    ```
  - **Verdict:** `S3StorageProvider` **only ever receives a `Buffer`**. A `Readable` stream is **never** passed to `S3StorageProvider.uploadFile` or to `PutObjectCommand.Body` during normal operation.

### Point 5: How the SDK Consumes the Payload
- Because `StorageService.uploadFile` passes `buffer` (a `Buffer`) to `S3StorageProvider.uploadFile`, the AWS SDK consumes it via the non-streaming branch of `@smithy/node-http-handler/dist-es/write-request-body.js`:
  ```javascript
  // @smithy/node-http-handler/dist-es/write-request-body.js:34-49
  function writeBody(httpRequest, body) {
      if (body instanceof Readable) {
          body.pipe(httpRequest);
          return;
      }
      if (body) {
          const isBuffer = Buffer.isBuffer(body);
          if (isBuffer || isString) {
              if (isBuffer && body.byteLength === 0) {
                  httpRequest.end();
              } else {
                  httpRequest.end(body);
              }
              return;
          }
  ```
- Because `Buffer.isBuffer(body)` evaluates to `true`, the SDK invokes `httpRequest.end(body)` synchronously writing the entire buffer to the underlying HTTP client socket.
- The stream-consumption logic of the SDK (`body.pipe(httpRequest)`) is **completely bypassed**.
- The stream was already consumed entirely inside `normalizePayload()` via `for await (const chunk of filePayload)`.

### Point 6: Determine Whether the SDK Provides Backpressure
- In AWS SDK v3 (`@aws-sdk/client-s3` with `@smithy/node-http-handler`), if a stream were actually passed to `PutObjectCommand({ Body: stream })`:
  - `writeBody` executes `body.pipe(httpRequest)`. Standard Node.js `pipe` hooks into `httpRequest.on('drain')` and throttles `body.read()` / `body.pause()`, providing standard Node.js backpressure over the TLS/TCP socket.
- **However**, in this application, because `Body` is passed as a `Buffer`, the SDK's streaming transport is uninvoked. `httpRequest.end(body)` dumps the full buffer to the operating system TCP write buffer.
- Therefore, in the actual runtime execution of Paperless, the SDK **does not and cannot provide backpressure** to the source stream.

### Point 7: Determine Whether the Application Correctly Propagates Backpressure
- **No.**
- `StorageService.js` lines 27-42:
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
- Mechanical Analysis of `for await...of`:
  1. The `for await` loop requests data from `filePayload` as fast as the source can provide chunks.
  2. There is **no destination backpressure sink** in this loop. The loop's body performs synchronous memory operations (`chunks.push` and `hash.update`).
  3. The remote S3 destination has not even been contacted yet (`s3Provider.uploadFile` has not been called).
  4. The loop runs to completion until the source stream emits `end` / terminates.
  5. Backpressure from network transmission is physically decoupled and absent.

### Point 8: Determine Whether the Hashing Transform Can Block or Accumulate Unbounded Data
- **No `Transform` Stream Exists:** There is no `stream.Transform` class in the upload path.
- **Synchronous CPU Operations:** `crypto.Hash.prototype.update(buf)` executes synchronously in OpenSSL native bindings. It does not block the event loop noticeably per 64 KB chunk, and it does not buffer chunks internally; it updates internal 64-byte block states and releases the input buffer.
- **Unbounded Accumulation:** Unbounded accumulation occurs because of `chunks.push(buf)`.
  - Every single chunk yielded by `filePayload` is appended to the JavaScript Array `chunks`.
  - The array retains references to all `Buffer` instances in the V8 heap until the entire stream is exhausted.
  - `Buffer.concat(chunks)` then allocates a secondary contiguous memory block of identical size to copy all chunks into one buffer.
  - This results in unbounded data accumulation directly proportional to the stream length ($N$).

### Point 9: Determine Whether Stream High-Water Marks Are Configured
- **Configuration Check:**
  - `StorageService.js`: Contains zero references to `highWaterMark`.
  - `S3StorageProvider.js`: Contains zero references to `highWaterMark`.
- In caller modules (such as `responseController.js` line 645):
  ```javascript
  const fileStream = item.file.path && fs.existsSync(item.file.path)
    ? fs.createReadStream(item.file.path)
    : (item.file.buffer ? item.file.buffer : fs.createReadStream(item.file.path));
  ```
  `fs.createReadStream()` is called with default options. Under Node.js default settings, `highWaterMark` is 64 KB (65,536 bytes).
- However, because `normalizePayload` pulls chunks in an unthrottled loop without waiting on a slow consumer, the 64 KB read buffer is repeatedly replenished as fast as disk I/O permits until the whole file is resident in `chunks`.

### Point 10: Determine Whether the Transform Forwards Bytes Unchanged
- Bytes are converted if necessary (`Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)`), preserving byte identity.
- No transformations, mutations, or header prepending occurs.
- However, bytes are **not forwarded** through an active streaming pipe; they are buffered, concatenated, and passed as a static memory buffer.

### Point 11: Determine Whether It Retains Chunk References
- **Yes.**
- `const chunks = [];` is declared at the scope of `normalizePayload`.
- In the iteration loop:
  ```javascript
  chunks.push(buf);
  ```
- Every chunk reference is retained in `chunks` until `Buffer.concat(chunks)` completes and `normalizePayload` returns.
- Even after `normalizePayload` returns, `buffer` (which references all the copied byte contents) remains reachable in the closure of `trackStorageOperation` until `uploadFile` returns or rejects.
- Consequently, memory cannot be freed incrementally by the V8 garbage collector during the upload.

### Point 12: Determine Whether Downstream Upload Pressure Propagates to the Original Source
- **No.**
- Because the source stream is completely read, consumed, and closed during `normalizePayload()`, the source stream no longer exists when the downstream upload begins.
- Downstream upload pressure (e.g. S3 TCP window exhaustion, bandwidth throttling, MinIO slow writes) occurs while `filePayload` is already closed.
- Downstream upload pressure has zero mechanism to propagate to the original source.

### Point 13: Determine Whether the Source Can Continue Producing Data While the Upload Is Stalled
- The upload and the source read **never run concurrently**.
- They are strictly sequential:
  $$\text{Source Read / Buffer Accumulation} \longrightarrow \text{StorageJournal Persist} \longrightarrow \text{Remote S3 Upload}$$
- The source cannot produce data while the upload is stalled, because the source finished producing 100% of its data before the upload was even initiated.

### Point 14: Determine Whether a Slow Destination Causes Unbounded Queue Growth
- For a single request, the entire payload is already buffered into memory. A slow destination does not cause a stream queue to grow, because there is no stream queue.
- **Multi-Request System Hazard:** Under concurrent load, if the S3 destination becomes slow or network throughput degrades, every concurrent HTTP request holds its entire file buffer ($N_i$) in Node heap memory for the duration of the slow upload timeout (`S3_DEFAULT_TIMEOUTS.UPLOAD_TIMEOUT_MS = 30000ms`).
- With $C$ concurrent requests of size $N$, total heap allocation held simultaneously is:
  $$\mathcal{M}_{\text{held}} = \sum_{i=1}^{C} N_i$$
- Ten concurrent 100 MB uploads stalled on slow S3 writes will retain $>1\text{ GB}$ of static Buffer memory in the Node.js process, rapidly risking `FATAL ERROR: Ineffective mark-compacts near heap limit Allocation failed - JavaScript heap out of memory`.

### Point 15: Inspect `pipeline()` or Equivalent Completion Behavior
- `stream.pipeline` or `stream.promises.pipeline` is **completely absent** from `StorageService.js` and `S3StorageProvider.js`.
- The completion semantics are implemented via:
  1. `for await (const chunk of filePayload)` termination (detects source EOF).
  2. Sequential invocation of `await s3Provider.uploadFile(buffer, ...)`.
- No Node.js stream pipeline connects the source stream to the HTTP request stream.

### Point 16: Verify All Source, Transform, and Destination Errors Propagate
- **Source Errors:**
  - If `filePayload` encounters an I/O error (e.g. `EIO`, `ENOENT`, or `stream.destroy(err)`), the `for await` loop in `normalizePayload()` rejects and re-throws the error.
  - Because `normalizePayload()` runs before `StorageJournal.create()`, source read failures prevent any journal entry from being created in MongoDB.
  - Verified in test suite: `server/src/controllers/uploadToctouAndProvenance.test.js` Test T06 verifies that a source stream error aborts upload and leaves zero committed journal records.
- **Destination Errors:**
  - If `s3Provider.uploadFile` rejects (e.g. `TimeoutError`, `ECONNRESET`, 5xx), the `catch` block in `StorageService.uploadFile` intercepts it ([StorageService.js#L168-L192](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L168-L192)).
  - It marks the `StorageJournal` record as `AMBIGUOUS` with a 40,000 ms quarantine timestamp and re-throws the error.
  - Verified in test suite: `uploadToctouAndProvenance.test.js` Test T07.
- **Transform / Memory Errors:**
  - If `Buffer.concat(chunks)` exceeds buffer size limits or exhausts memory, it throws a synchronous `RangeError`, which rejects `uploadFile` before journal creation or network dispatch.

### Point 17: Verify Premature Close Handling
- If `filePayload` is prematurely closed or destroyed without an explicit error parameter:
  - In Node.js async iteration, destroying a stream without an error cleanly breaks the `for await` loop.
  - `normalizePayload()` treats this as a valid EOF, computes the SHA-256 and size of whatever partial chunks were received, and proceeds to upload the truncated payload!
  - `normalizePayload()` **does not validate `payloadSize` against an expected size** (e.g., from `item.file.size` or `Content-Length`).
  - Furthermore, `normalizePayload(filePayload)` does not accept `options.abortSignal`. If the client aborts during local disk read / buffering, `normalizePayload` ignores the signal and continues buffering until the source stream itself is aborted.

### Point 18: Verify Upload Completion Is Distinguished from Local Stream Completion
- Local stream completion occurs when `for await` terminates at line 37 of `StorageService.js`.
- Remote upload completion occurs when `await s3Provider.uploadFile(...)` resolves at line 160 of `StorageService.js`.
- These two events are distinct and strictly sequential.
- `StorageJournal` records this distinction explicitly:
  - Initial state before remote upload: `status = DISPATCHED`.
  - State after remote upload returns: `status = CONFIRMED` (with remote ETag).

### Point 19: Verify the Digest Is Finalized Only After All Upload-Consumed Bytes Have Passed
- In `normalizePayload()`:
  ```javascript
  const payloadHash = hash.digest('hex');
  ```
- The hash is finalized after all chunks from `filePayload` are consumed.
- Because `buffer = Buffer.concat(chunks)` contains the exact same bytes that were fed to `hash.update(buf)`, the hash accurately represents the buffer passed to `s3Provider.uploadFile`.
- **Anomalous Pre-Upload Finalization:** Because hashing occurs in `normalizePayload`, the digest is finalized **before** the remote upload even starts. If the remote upload fails midway, the hash was already finalized and written to `StorageJournal` under `DISPATCHED` / `AMBIGUOUS`.

### Point 20: Determine Whether the SDK Buffers Internally Despite the Application's Streaming Interface
- Because the application provides a `Buffer`, the SDK does not do any stream buffering; it sends the buffer directly.
- If a stream were passed to `@aws-sdk/client-s3`:
  - In `@aws-sdk/checksums/dist-es/submodules/flexible-checksums/flexibleChecksumsMiddleware.js`:
    When `isStreaming(requestBody)` is true, AWS SDK wraps the stream in `getAwsChunkedEncodingStream()` and uses `createBufferedReadable(requestBody, config.requestStreamBufferSize)` (default 8 KB buffer).
  - The SDK's internal streaming buffer is small (8 KB to 64 KB).
  - The application's `normalizePayload()`, however, pre-empts and defeats this mechanism by buffering 100% of the payload in Node heap.

---

## 3. Critical Proof Obligation PO-B: Formal Proof & Verification Matrix

### Mathematical & Semantic Proof

#### Definitions:
Let $\mathcal{S}$ be an input stream of arbitrary length $N \in \mathbb{N}$ emitting chunks $c_1, c_2, \dots, c_m$ such that:
$$\sum_{i=1}^{m} |c_i| = N$$
Let $\mathcal{M}(t)$ denote the heap memory allocated by the application at time $t$.
Let $t_0$ be the start of `StorageService.uploadFile()`, $t_1$ be the completion of `normalizePayload()`, and $t_2$ be the completion of `s3Provider.uploadFile()`.

#### Lemma 1: Memory Allocation in `normalizePayload`
Inside `normalizePayload()`:
1. For each chunk $c_i$, $c_i$ is appended to `chunks`. Thus at $t_1^-$:
   $$\mathcal{M}_{\text{chunks}} = \sum_{i=1}^{m} |c_i| = N$$
2. `Buffer.concat(chunks)` allocates a contiguous buffer $B$ of size $N$:
   $$\mathcal{M}_{B} = N$$
3. At the instant of concatenation:
   $$\mathcal{M}(t_1) = \mathcal{M}_{\text{chunks}} + \mathcal{M}_{B} = 2N + \mathcal{O}(m)$$
4. Therefore, heap memory allocation is strictly $\mathcal{O}(N)$.

#### Lemma 2: Temporal Decoupling of Source and Remote Consumer
1. The S3 client socket connection is initiated in `s3Provider.uploadFile()` at $t > t_1$.
2. The input stream $\mathcal{S}$ emits `end` and is closed at $t \le t_1$.
3. For all $t > t_1$, $\mathcal{S}$ is in a closed/terminated state (`readableEnded = true`).
4. Therefore:
   $$\forall t \in [t_1, t_2], \quad \frac{\partial \text{Rate}(\mathcal{S})}{\partial \text{Rate}(\text{S3})} = 0$$
   The flow rate of the source stream has zero mathematical dependence on the transmission rate of the S3 socket.

#### Theorem: PO-B Obligation Failure
1. **Streaming Failure:** A system is defined as streaming if and only if memory retention $\mathcal{M}(t)$ is bounded by a constant buffer threshold $K \ll N$ such that $\mathcal{M}(t) \le K$ for all $N$. Because $\mathcal{M}(t) \ge N$, the pipeline is not streaming.
2. **Backpressure Failure:** Backpressure requires that a reduction in downstream consumption rate throttles upstream production rate. Because the source stream is closed before downstream consumption begins, backpressure propagation is mathematically impossible.
3. **Buffer Proof:** `normalizePayload()` unconditionally converts any `Readable` into a static in-memory `Buffer`.

**Q.E.D. — Proof Obligation PO-B is FAILED.**

---

## 4. Architectural Divergence Analysis: Design vs. Implementation

The following table contrasts what was specified in the Phase 2D.1K.14.1.7.5 architectural design against what was actually discovered in the codebase:

| Metric / Dimension | Phase 2D.1K.14.1.7.5 Design Documented | Actual Implementation in `StorageService.js` | Discrepancy Status |
| :--- | :--- | :--- | :--- |
| **Stream Mechanism** | `SinglePassStreamHasher` extending `stream.Transform` | `normalizePayload()` async iterator loop | **CRITICAL MISMATCH** (Class does not exist) |
| **Memory Bound** | Constant $\mathcal{O}(1)$ memory ($\le 64\text{ KB}$ high-water mark) | Linear $\mathcal{O}(N)$ memory ($+2N$ during concat) | **CRITICAL MISMATCH** (Unbounded heap growth) |
| **Buffer Concatenation** | Explicitly forbidden: *"Unbounded heap allocation via Buffer.concat is prevented"* | Explicitly executed: `const buffer = Buffer.concat(chunks)` | **DIRECT CONTRADICTION** |
| **Backpressure** | Transform defers `callback()` to pause `fs.createReadStream` | No callback, no transform; `chunks.push(buf)` drains source unthrottled | **CRITICAL MISMATCH** |
| **Payload Passed to S3** | `SinglePassStreamHasher` (Readable Transform stream) | Contiguous in-memory `Buffer` | **CRITICAL MISMATCH** |
| **Journal Sequence** | Stated to update `CONFIRMED` with provenance post-upload | Pre-computes hash in `normalizePayload`, writes `DISPATCHED` with hash pre-upload | Implementation diverged to satisfy `DISPATCHED` schema |

### Why Did the Implementation Diverge?
The root cause of this divergence is found in `StorageService.js` lines 135-155:
```javascript
if (shouldJournal) {
  // Step 1: Persist write-ahead journal record outside business session
  await StorageJournal.create(
    [
      {
        operationId,
        type: STORAGE_OPERATION_TYPE.PUT_OBJECT,
        bucket,
        destinationKey: path,
        formId: options.formId || null,
        reservationLeaseId: options.reservationLeaseId || null,
        status: STORAGE_JOURNAL_STATUS.DISPATCHED,
        payloadSize,
        payloadHash,
        mimeType,
        quarantinedUntil: null
      }
    ],
    { session: null }
  );
}
```
The write-ahead crash-recovery journal was architected to require `payloadSize` and `payloadHash` **before** dispatching the remote S3 command.
In a genuine streaming architecture, `payloadSize` and `payloadHash` cannot be known until the final byte passes through the stream into the S3 socket.
Faced with this conflict, the implementer opted to read the entire stream into RAM in `normalizePayload()`, compute the size and hash upfront, write the journal record, and then upload the resulting buffer.
This satisfied the write-ahead journal schema and passed the unit tests, but it completely destroyed the streaming and backpressure properties of the upload path.

---

## 5. Summary of Findings & Audit Recommendations

### Summary Table of 20-Point Audit

| # | Investigation Item | Finding / Concrete Evidence |
| :-: | :--- | :--- |
| **1** | Actual Node.js runtime version | `v24.10.0` |
| **2** | Actual AWS SDK package and version | `@aws-sdk/client-s3@3.1146.0` (with `@smithy/node-http-handler@4.12.1`) |
| **3** | Exact upload API called | `PutObjectCommand` via `this.client.send(command)` in `S3StorageProvider.uploadFile` |
| **4** | Payload type accepted vs forwarded | Accepts `Buffer \| Stream \| String`; always forwards `Buffer` to provider |
| **5** | How SDK consumes the stream | SDK does not consume a stream; it receives `Buffer` and calls `httpRequest.end(body)` |
| **6** | Does SDK provide backpressure | Not in this flow; stream interface is bypassed |
| **7** | Application backpressure propagation | None; `for await` drains stream into `chunks = []` without backpressure |
| **8** | Hashing transform blocking / accumulation | No transform class; `chunks.push(buf)` accumulates unbounded heap memory ($\mathcal{O}(N)$) |
| **9** | Stream high-water marks configured | Not configured in storage services; defaults to 64 KB at file reader |
| **10** | Transform forwards bytes unchanged | Preserves byte identity, but buffers rather than forwards |
| **11** | Retains chunk references | Yes; retains all chunks in `chunks` array until `Buffer.concat` finishes |
| **12** | Downstream pressure propagates to source | No; source is closed before downstream upload is dispatched |
| **13** | Source produces data while upload stalled | No; source and upload are strictly sequential, not concurrent |
| **14** | Slow destination unbounded queue growth | Single upload: static buffer retained; concurrent uploads: memory multiplies linearly |
| **15** | `pipeline()` or equivalent behavior | Absent; no `stream.pipeline` used anywhere in upload path |
| **16** | Error propagation (source/dest) | Source errors abort before journal; destination errors trigger `AMBIGUOUS` quarantine |
| **17** | Premature close handling | Destructive close without error can lead to truncated buffer upload; no `abortSignal` in `normalizePayload` |
| **18** | Upload vs local stream completion | Fully decoupled: local completion in `normalizePayload`, remote in `uploadFile` |
| **19** | Digest finalized timing | Finalized before remote upload begins, rather than upon transmission completion |
| **20** | SDK internal buffering | SDK supports streaming with 8 KB chunked buffers, but is fed full `Buffer` by application |

---

## 6. Audit Conclusion
The upload subsystem of Paperless currently operates as an **in-memory buffer collector** rather than a genuine streaming pipeline. While cryptographic integrity and crash-recovery journaling are maintained for files that fit comfortably in memory, the system is vulnerable to V8 heap exhaustion and process crashes on large file payloads or under concurrent upload load.
Critical Proof Obligation **PO-B** has been formally examined and **disproved** against the current codebase.

*(End of Audit Report)*
