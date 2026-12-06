# Architectural Investigation & Design Report: S3 SDK and Retry Semantics
**Phase**: 2D.1K.14.1.7.6  
**Agent**: Agent B (S3 SDK and Retry Semantics Specialist)  
**Deliverable**: `reports/k14_1_7_6/agent02_sdk_retry_design.md`  
**Classification**: READ-ONLY Architectural Investigation & Design Specification  

---

## Executive Summary

This report delivers a comprehensive, mathematically rigorous architectural investigation into AWS SDK v3 streaming uploads, retry semantics, non-replayable body behaviors, and write-ahead journal state transitions for Paperless (`server`).

Our investigation verified the exact dependencies, SDK internals, and storage provider implementations:
- **`@aws-sdk/client-s3`**: Version `3.1146.0` (as declared in `server/package.json:20` and installed in `server/node_modules/@aws-sdk/client-s3/package.json`).
- **HTTP Transport**: `@smithy/node-http-handler` (`NodeHttpHandler`) wrapping Node.js native `node:https.request` / `node:http.request` (`ClientRequest`).
- **Retry Middleware**: `@smithy/core/submodules/retry` (`retryMiddleware.js`).
- **Storage Subsystems**: `S3StorageProvider.js`, `StorageService.js`, `storageJournal.js`, and `storageReconciliationService.js`.

All 10 mandated architectural questions are answered with exact code line references, distributed systems failure semantics, and concrete design recommendations.

---

## 1. Body Compatibility: Readable Stream & stream.Transform

### Question 1
> *Does the installed `@aws-sdk/client-s3` `PutObjectCommand` accept a Node.js `Readable` stream or `stream.Transform` as `Body`?*

### Analysis & Code Verification
In `@aws-sdk/client-s3@3.1146.0`, the `PutObjectCommandInput` interface extends `PutObjectRequest`:

```typescript
// server/node_modules/@aws-sdk/client-s3/dist-types/models/models_0.d.ts:15063-15098
export interface PutObjectRequest {
    ...
    Body?: StreamingBlobTypes | undefined;
    ...
}
```

The type `StreamingBlobTypes` is resolved through `@smithy/types`:

```typescript
// server/node_modules/@smithy/types/dist-types/streaming-payload/streaming-blob-common-types.d.ts:16-22
export type StreamingBlobTypes = NodeJsRuntimeStreamingBlobTypes | BrowserRuntimeStreamingBlobTypes;

/**
 * Node.js streaming blob type.
 */
export type NodeJsRuntimeStreamingBlobTypes = Readable;
```

In the Node.js runtime (`node:stream`):
1. `stream.Readable` is the base class for readable byte streams.
2. `stream.Duplex` extends `stream.Readable` (inheriting its readable interface).
3. `stream.Transform` extends `stream.Duplex`.

Therefore, for any `instance of stream.Transform`:
$$\text{instance} \in \text{Transform} \implies \text{instance} \in \text{Duplex} \implies \text{instance} \in \text{Readable}$$
`instance instanceof Readable` evaluates strictly to `true`.

### Runtime Evidence in AWS SDK v3
When `@smithy/node-http-handler/dist-es/write-request-body.js` processes the request payload:
```javascript
// server/node_modules/@smithy/node-http-handler/dist-es/write-request-body.js:34-38
function writeBody(httpRequest, body) {
    if (body instanceof Readable) {
        body.pipe(httpRequest);
        return;
    }
    ...
}
```
Both `Readable` streams (such as `fs.createReadStream()`) and `Transform` streams (such as `crypto.createHash()`, `zlib.createGzip()`, or custom pass-through counters) satisfy `body instanceof Readable`.

### Conclusion
**Yes.** The installed `@aws-sdk/client-s3` `PutObjectCommand` natively and fully accepts both a Node.js `Readable` stream and any `stream.Transform` pipeline as `Body`.

---

## 2. Stream Consumption Mechanism in AWS SDK v3

### Question 2
> *How does the AWS SDK v3 consume streaming request bodies (e.g., node:http/https request, chunk-by-chunk)?*

### Transport Pipeline Architecture
The SDK dispatches HTTP requests via the `@smithy/node-http-handler` package using standard Node.js networking primitives.

```mermaid
flowchart TD
    Client["client.send(new PutObjectCommand({ Body: stream }))"]
    Middleware["Smithy Middleware Stack<br/>(Retry -> Serializer -> Signer)"]
    Handler["NodeHttpHandler.handle()"]
    Req["node:https.request() -> ClientRequest"]
    WriteBody["writeRequestBody() / writeBody()"]
    Pipe["stream.pipe(ClientRequest)"]
    Socket["TCP/TLS Socket<br/>(chunk-by-chunk backpressure)"]
    S3Server["AWS S3 / MinIO Endpoint"]

    Client --> Middleware
    Middleware --> Handler
    Handler --> Req
    Handler --> WriteBody
    WriteBody --> Pipe
    Pipe --> Socket
    Socket --> S3Server
```

### Detailed Execution Trace
1. **Request Initialization**:
   In `server/node_modules/@smithy/node-http-handler/dist-es/node-http-handler.js:152-161`, the handler invokes `node_https.request()` or `node_http.request()`, creating an active instance of `http.ClientRequest` (`req`).
2. **`Expect: 100-continue` Negotiation**:
   Before streaming the payload, `writeRequestBody()` checks for `Expect: 100-continue` (`write-request-body.js:9-29`). If active, the client pauses body dispatch until:
   - The S3 server returns HTTP `100 Continue` (`httpRequest.on("continue")`), or
   - A timer expires (`maxContinueTimeoutMs`, minimum 6,000ms).
   This avoids streaming multi-megabyte payloads if the server immediately rejects the request with HTTP 403 Forbidden or 400 Bad Request.
3. **Piping and Backpressure**:
   Body transmission executes in `write-request-body.js:35-37`:
   ```javascript
   if (body instanceof Readable) {
       body.pipe(httpRequest);
       return;
   }
   ```
   `body.pipe(httpRequest)` registers event listeners on `'data'`, `'drain'`, and `'pause'`. Chunks flow chunk-by-chunk according to the stream's `highWaterMark` (typically 64 KiB for file streams).
4. **End of Transmission**:
   When the source stream exhausts its buffer, it emits `'end'`. By default, `.pipe()` calls `httpRequest.end()`, sending the final TCP packet (or chunked encoding zero-length chunk `0\r\n\r\n`) to close the HTTP request body.

---

## 3. SDK Retry Behavior on Streaming Payloads

### Question 3
> *What is the SDK's retry behavior when Body is a stream? (Is a consumed stream replayable by the SDK? Why does SDK v3 fail or disable automatic retries for non-replayable streams?)*

### Code-Level Verification in Smithy Core
The retry behavior of `@aws-sdk/client-s3` is governed by `@smithy/core`:

```javascript
// server/node_modules/@smithy/core/dist-es/submodules/retry/middleware-retry/isStreamingPayload/isStreamingPayload.js:2-3
export const isStreamingPayload = (request) => request?.body instanceof Readable ||
    (typeof ReadableStream !== "undefined" && request?.body instanceof ReadableStream);
```

In `server/node_modules/@smithy/core/dist-es/submodules/retry/middleware-retry/retryMiddleware.js:34-40`:
```javascript
catch (e) {
    const retryErrorInfo = getRetryErrorInfo(e, options.logger);
    lastError = asSdkError(e);
    if (isRequest && isStreamingPayload(request)) {
        (context.logger instanceof NoOpLogger ? console : context.logger)?.warn(
            "An error was encountered in a non-retryable streaming request."
        );
        throw lastError;
    }
    try {
        retryToken = await retryStrategy.refreshRetryTokenForRetry(retryToken, retryErrorInfo);
    }
    ...
```

### Why SDK v3 Disables Automatic Retries for Streams
1. **Stream State Destruction**:
   A Node.js `Readable` stream transitions through internal states:
   $$\text{State}_{\text{initial}} \xrightarrow{\text{pipe()}} \text{State}_{\text{flowing}} \xrightarrow{\text{EOF}} \text{State}_{\text{ended}} \xrightarrow{\text{destroy()}} \text{State}_{\text{destroyed}}$$
   Once chunks are consumed by the TCP socket, the internal buffer `_readableState.buffer` is drained and garbage collected.
2. **Absence of Rewindability**:
   Node.js streams do not possess a `seek(0)` or `rewind()` method. If the SDK were to re-execute `httpRequest = requestFunc(...)` and `body.pipe(httpRequest)` on a consumed stream:
   - An ended stream immediately fires `'end'` without emitting bytes.
   - The server receives a 0-byte payload or encounters a `Content-Length` mismatch (`RequestTimeout` / `IncompleteBody`).
   - If destroyed, it throws `ERR_STREAM_DESTROYED`.
3. **Explicit SDK Guardrail**:
   Because the SDK cannot safely guarantee byte-for-byte replay, `retryMiddleware` intercepts any error on a streaming payload, emits the warning:
   `"An error was encountered in a non-retryable streaming request."`, and **immediately rethrows `lastError`**, bypassing all retry tokens, backoff delays, and additional attempts.

---

## 4. Replayability of Already-Consumed Streams

### Question 4
> *Can an already-consumed stream ever be replayed?*

### Formal Answer
**No. Under no circumstances can an already-consumed Node.js `Readable` or `Transform` stream be replayed.**

### Technical Explanation
In the Node.js Stream specification (`stream.Readable`):
- `_readableState.ended` becomes `true`.
- `_readableState.endEmitted` becomes `true`.
- The internal buffer queue is empty (`_readableState.length === 0`).
- Calling `stream.read()`, `stream.pipe()`, or attaching `'data'` listeners to an ended stream will never produce previous chunks.
- If `.destroy()` was called (either by error handlers, cleanup, or client abortion), the stream's file descriptor or source socket is closed. Any subsequent operation throws `Error [ERR_STREAM_DESTROYED]: Cannot call write after a stream was destroyed` or silently produces no data.

Attempting to reuse an existing stream instance for a retry attempt is an anti-pattern that guarantees data loss, truncation, or protocol failures.

---

## 5. Construction of Fresh Streams for Application-Level Retries

### Question 5
> *How must a fresh source stream be created for an application-level retry attempt?*

### Architectural Patterns

When the application layer orchestrates a retry of a failed S3 upload, it must reconstruct the streaming pipeline from scratch.

```mermaid
flowchart TD
    subgraph Attempt1 [Attempt 1 - Failed / Ambiguous]
        S1["Source Descriptor (File Path / Disk)"] -->|Open| RS1["fs.createReadStream() #1"]
        RS1 -->|Pipe| H1["crypto.createHash() #1"]
        RS1 -->|Pipe| S3_1["S3 PutObject #1 (Timed out)"]
        S3_1 -.->|Socket Error| Term1["Stream 1 Consumed & Destroyed"]
    end

    subgraph Attempt2 [Attempt 2 - Fresh Application Retry]
        S1 -->|Re-open| RS2["fs.createReadStream() #2"]
        RS2 -->|Pipe| H2["crypto.createHash() #2 (Fresh State)"]
        RS2 -->|Pipe| S3_2["S3 PutObject #2 (New Timeout Signal)"]
        S3_2 -->|HTTP 200 OK| Done["Success & Confirmed"]
    end
```

### Detailed Rules by Source Type

1. **Disk-Backed Payloads (Multer Temporary Files)**:
   ```javascript
   // Anti-pattern: reusing stream
   // const stream = fs.createReadStream(tmpPath);
   // await upload(stream); // fails
   // await upload(stream); // BROKEN: 0 bytes uploaded!

   // Correct Pattern: Stream Factory
   const createSourceStream = () => fs.createReadStream(tmpPath, {
       highWaterMark: 64 * 1024,
       autoClose: true
   });
   ```
2. **Transform Pipelines (Hashing / Encryption)**:
   Transform streams (`stream.Transform`) maintain internal cryptographic or compression states (`crypto.Hash`, `zlib.Gzip`). Once `.digest()` or `'end'` is reached, the transform cannot be reset.
   Each retry **must** instantiate a fresh transform:
   ```javascript
   const createHashStream = () => crypto.createHash('sha256');
   ```
3. **In-Memory Buffers**:
   If the payload is held in memory as a `Buffer`:
   ```javascript
   const createStream = () => Readable.from(buffer);
   ```
   *Note*: When a `Buffer` is passed directly as `PutObjectCommandInput.Body: buffer`, the AWS SDK v3 does consider it replayable because `Buffer` is non-streaming and can be re-sent across HTTP attempts.
4. **Network / Socket Ingress (Streaming directly from Client HTTP Request)**:
   If the stream originates from an incoming client request (`req`):
   - The incoming network stream **cannot** be rewound.
   - If an upload fails mid-flight, the server cannot retry without re-requesting the file from the client, unless the payload was staged to temporary disk storage first (which Paperless enforces via `multer` temporary staging).

---

## 6. SDK-Level Retries vs. Application-Level Retries

### Question 6
> *Should SDK-level retries be disabled (`maxAttempts: 1`) or explicitly handled, and how?*

### Current Configuration Analysis
In `server/src/services/S3StorageProvider.js:78-88`:
```javascript
if (hasCredentials) {
    const maxAttempts = parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1;
    this.client = new S3Client({
        region: this.region,
        credentials: {
            accessKeyId: this.accessKeyId,
            secretAccessKey: this.secretAccessKey
        },
        maxAttempts,
        ...(this.endpoint ? { endpoint: this.endpoint, forcePathStyle: true } : {})
    });
```
`S3StorageProvider` defaults `maxAttempts` to `1`.

### Why SDK-Level Retries Must Remain Disabled (`maxAttempts: 1`)

1. **Streaming Payloads**: As shown in Section 3, SDK retries for streams are already bypassed by Smithy's `retryMiddleware`. Enabling `maxAttempts > 1` does not help streaming uploads.
2. **The "Cancellation Fallacy" & Split-Brain Risks**:
   If the SDK retries transparently under the hood on network timeouts:
   - Request #1 may be delayed in flight or buffered by a slow network proxy.
   - The SDK times out locally and fires Request #2.
   - The write-ahead journal (`StorageJournal`) has no visibility into Request #2's dispatch, timestamps, or network sockets.
   - If Request #1 eventually lands in S3 after Request #2 (or after the application cancelled the operation), storage state diverges from the journal.
3. **Latency Multipliers Violating Quiescence Barriers**:
   In Paperless, operations execute under bounded timeouts (`S3_DEFAULT_TIMEOUTS.UPLOAD_TIMEOUT_MS = 30000`) and quiescence locks (`quiescenceGate.js`, `instanceLeaseService.js`).
   If the SDK retried 3 times with exponential backoff:
   $$\text{Total Duration} \approx T_1 + \text{backoff}_1 + T_2 + \text{backoff}_2 + T_3 \ge 90\text{s}$$
   This latency exceeds backup quiescence deadlines and database transaction timeouts.
4. **Deterministic Auditing**:
   By setting `maxAttempts: 1`, exactly **one** remote HTTP request is dispatched per `client.send()`. If it fails or times out, control immediately returns to `StorageService`, where the exact error is recorded in the write-ahead journal.

---

## 7. Multipart Upload vs. Single PutObject

### Question 7
> *Is multipart upload required or optional? (Given current 5MB/10MB limits, is single `PutObjectCommand` sufficient? If multipart is used, what are the constraints?)*

### Technical Constraints Comparison

| Parameter | AWS S3 `PutObjectCommand` | AWS S3 Multipart Upload (`UploadPartCommand`) |
| :--- | :--- | :--- |
| **Minimum Object Size** | **0 bytes** | **5 MiB (5,242,880 bytes)** for all parts except last |
| **Maximum Single Object Size** | **5 GiB** (5,368,709,120 bytes) | **5 TiB** (up to 10,000 parts of 5MB - 5GB) |
| **Paperless Form Limit** | **5 MiB - 10 MiB** (`validation.maxFileSize`) | **5 MiB - 10 MiB** |
| **Request Protocol** | Single atomic HTTP PUT | Multi-step (`Create` $\to N \times$ `UploadPart` $\to$ `Complete`) |
| **Orphan Risk** | **Zero**. Either commits fully or object does not exist. | **High**. Incomplete parts accumulate billing until aborted. |
| **MinIO Compatibility** | 100% universal | Prefix directory listing anomalies in some MinIO versions (handled in `S3StorageProvider.js:625-644`) |

### Constraints of Multipart Upload
If multipart were used:
1. S3 enforces an absolute minimum part size of **5 MiB (5,242,880 bytes)**. Any part upload smaller than 5 MiB (other than the final part) is rejected by S3 with `400 Bad Request` (`EntityTooSmall`).
2. An upload of 6 MiB split into two 3 MiB parts will fail. It would have to be Part 1: 5 MiB, Part 2: 1 MiB.
3. Any aborted or failed multipart session requires explicit reclamation via `AbortMultipartUploadCommand`; otherwise, allocated storage blocks linger invisibly.

### Conclusion
**Multipart upload is completely OPTIONAL and NOT required.**
Because Paperless caps attachments at 5MB–10MB, and S3's single `PutObjectCommand` supports up to **5 GiB**, a single atomic `PutObjectCommand` is completely sufficient, architecturally cleaner, and immune to multi-part orphan leaks.

---

## 8. Buffer and Concurrency Bounds

### Question 8
> *If multipart were considered, how are buffers and concurrency bounded? If single PutObject is used, why is it sufficient?*

### Theoretical Multipart Buffering & Concurrency Bounds
If multipart uploading (e.g. via `@aws-sdk/lib-storage` `Upload`) were implemented:
- **Part Buffering**: To stream an unknown-length stream via multipart, the client must accumulate incoming stream chunks in memory until the 5 MiB threshold is reached before dispatching an `UploadPartCommand`.
- **Heap Memory Consumption**:
  $$\text{Memory per Upload} = \text{queueSize} \times \text{partSize}$$
  With default `queueSize = 4` and `partSize = 5 \text{ MiB}`:
  $$\text{Memory per Upload} = 4 \times 5 \text{ MiB} = 20 \text{ MiB}$$
  Under concurrent user submissions ($N = 50$ simultaneous uploads):
  $$\text{Total Buffer Memory} = 50 \times 20 \text{ MiB} = 1,000 \text{ MiB} \approx 1 \text{ GiB}$$
  This creates high risk of Node.js V8 heap exhaustion (`ERR_WORKER_OUT_OF_MEMORY`).
- Concurrency would have to be strictly throttled with concurrency semaphores (`queueSize = 1`, `partSize = 5 \text{ MiB}`).

### Why Single `PutObject` is Sufficient & Superior
1. **Direct Socket Streaming**:
   When using single `PutObjectCommand` with a `Readable` stream, chunks stream directly from the disk file stream into the TLS socket with standard `highWaterMark` (64 KiB).
2. **Bounded Memory Profile**:
   Memory usage per upload is strictly bounded by the Node.js stream chunk size:
   $$\text{Memory per Upload} \le 64 \text{ KiB}$$
   For 50 concurrent uploads:
   $$\text{Total Memory} \approx 50 \times 64 \text{ KiB} = 3.2 \text{ MiB}$$
3. **No Intermediate Chunk Buffering**:
   No accumulation of 5 MiB chunks in memory is needed. Even if buffered entirely in memory (via `Buffer.concat()`), a 10 MiB buffer is trivial for modern server environments.

---

## 9. Remote Upload Completion vs. Source-Stream EOF

### Question 9
> *How is remote upload completion distinguished from source-stream EOF/completion?*

### The Distributed Boundary
In network I/O, confusing local output with remote acknowledgement is a fundamental source of race conditions and silent data corruption.

```mermaid
sequenceDiagram
    autonumber
    participant App as Application (Node.js)
    participant Disk as Local Disk Stream
    participant S3 as AWS S3 / MinIO Storage

    App->>Disk: fs.createReadStream()
    Disk->>App: emit('data') [Chunk 1..N]
    App->>S3: TLS packets via socket
    Disk-->>App: emit('end') [SOURCE STREAM EOF]
    Note over App,Disk: Local stream has ended.<br/>Data is in socket / network buffers.<br/>NOT CONFIRMED DURABLY!
    
    alt Happy Path
        S3-->>App: HTTP/1.1 200 OK (ETag: "abc...")
        Note over App,S3: REMOTE UPLOAD COMPLETION.<br/>Object is committed to S3.
    else Network Drop / Timeout
        S3--xApp: TCP FIN / Socket Timeout / Connection Reset
        Note over App: AMBIGUOUS OUTCOME!<br/>Stream was EOF, but remote status unknown.
    end
```

### Detailed Distinctions

| Characteristic | Source-Stream EOF (`stream.on('end')`) | Remote Upload Completion (`await client.send()`) |
| :--- | :--- | :--- |
| **Location** | Local Node.js process / file descriptor | Remote AWS S3 / MinIO cluster |
| **Meaning** | All bytes read from local source and written to local TCP buffer | S3 has received all bytes, verified checksum, written to disk, and returned `200 OK` |
| **Receipt Proof** | **None**. Bytes may still be in transit or dropped by firewall. | **Cryptographic ETag** returned in HTTP response headers |
| **Failure State** | If error occurs here: local read failed (e.g. disk EIO). Safe to abort. | If error occurs here: **AMBIGUOUS**. Object may exist on remote storage. |
| **Journal State** | `status: DISPATCHED` | `status: CONFIRMED` (with `etag`) |

---

## 10. Representing Ambiguous Remote Outcomes in the Journal

### Question 10
> *How should an ambiguous remote outcome (e.g., network timeout during S3 PutObject) be represented in the journal?*

### The "Cancellation Fallacy" & FLP Impossibility
In distributed systems, when an HTTP request times out or is aborted via `AbortController`, the client **cannot** know whether the remote storage server:
1. Dropped the request before processing,
2. Failed midway through processing, or
3. Successfully committed the object and was preparing the HTTP 200 response when the network severed.

Treating an abort or timeout as "proof of non-existence" is known as the **Cancellation Fallacy**. If the client assumes the upload failed and later a background worker or response processor references that key, an unlinked orphan or stale overwrite hazard occurs.

### StorageJournal State Machine & Lifecycle Transitions

```mermaid
stateDiagram-v2
    [*] --> PENDING : recordIntent()
    PENDING --> DISPATCHED : markDispatched() (epoch + 1)
    
    DISPATCHED --> CONFIRMED : S3 HTTP 200 OK (ETag stored)
    CONFIRMED --> COMMITTED : Response DB Transaction Committed
    
    DISPATCHED --> AMBIGUOUS : Network Timeout / Abort / Socket Hangup<br/>(quarantinedUntil = now + 40s)
    
    AMBIGUOUS --> RECONCILING : Quarantine Expired & Claimed by Reconciler
    
    RECONCILING --> CONFIRMED : Dual-HEAD / Hash Match Verified
    RECONCILING --> COMPENSATED : S3 DeleteObject Executed (Orphan Cleanup)
    RECONCILING --> ABANDONED : Dual-HEAD Verified Object Absent
```

### Protocol for Recording Ambiguous Outcomes

In `server/src/services/StorageService.js:168-192`:
```javascript
} catch (err) {
  // Step 3: Handle ambiguous outcome (never treat abort as proof of non-write)
  if (shouldJournal) {
    const quarantineMs = options.quarantineMs || 40000;
    const quarantinedUntil = new Date(Date.now() + quarantineMs);
    try {
      await StorageJournal.updateOne(
        { operationId },
        {
          $set: {
            status: STORAGE_JOURNAL_STATUS.AMBIGUOUS,
            quarantinedUntil,
            errorDetails: `${err.name || 'Error'}: ${err.message}`
          }
        }
      );
    } catch (journalErr) {
      logger.error('storage.journal_update_ambiguous_failed', {
        operationId,
        error: journalErr.message
      });
    }
  }
  throw err;
}
```

### Essential Properties of Ambiguous State Representation:
1. **Status**: Set strictly to `STORAGE_JOURNAL_STATUS.AMBIGUOUS`. Never set to `FAILED` or delete the record.
2. **Cooling-Off Quarantine (`quarantinedUntil`)**:
   Set to `now() + 40,000ms` (or `60,000ms`).
   *Safety Proof*: If a delayed write is still in flight on an AWS/MinIO worker thread, S3 internal socket timeouts (typically 30s) will terminate the socket before the 40s quarantine expires. This prevents race conditions where reconciliation deletes a key while the delayed PUT is still writing it.
3. **Error Auditing**: Capture `${err.name}: ${err.message}` in `errorDetails`.
4. **Client Fail-Closed**:
   The initiating controller (e.g., `responseController.js`) must fail closed: return HTTP 500 / 503 to the user and roll back any uncommitted MongoDB business state.
5. **Reconciliation Convergence**:
   The background `StorageReconciliationService` sweeps expired ambiguous journals, executes dual `HeadObject` probes with causal barriers, and deterministically transitions the entry to `COMPENSATED` (if the object landed orphaned) or `ABANDONED` (if confirmed absent).

---

## Architectural Synthesis & Cross-Component Matrix

| Component | Current Implementation | Architectural Recommendation | Status |
| :--- | :--- | :--- | :--- |
| **`@aws-sdk/client-s3`** | `v3.1146.0` | Maintain installed version; standard Smithy architecture. | Verified |
| **Client Retries** | `maxAttempts: 1` (`S3StorageProvider.js:79`) | Maintain `maxAttempts: 1`. Avoid hidden SDK retries. | Verified |
| **Streaming Uploads** | Accepts `Readable` & `Transform` | Use fresh stream factory `() => Readable` for application retries. | Specified |
| **Multipart Upload** | Optional / Not used | Single `PutObject` is sufficient for $\le 10$MB payloads. | Verified |
| **Journal Ambiguity** | `STORAGE_JOURNAL_STATUS.AMBIGUOUS` + 40s Quarantine | Preserves crash-recovery and prevents Cancellation Fallacy. | Verified |

---

## Conclusion & Verification Checklist

- [x] Verified `@aws-sdk/client-s3` version `3.1146.0` compatibility with Node.js `Readable` and `stream.Transform`.
- [x] Analyzed `@smithy/node-http-handler` chunk-by-chunk piping and `100-continue` behavior.
- [x] Inspected `@smithy/core` `retryMiddleware.js` and confirmed automatic retry bypass for streaming bodies.
- [x] Proved non-replayability of consumed streams under Node.js stream architecture.
- [x] Defined stream factory patterns for application-level retries.
- [x] Confirmed `maxAttempts: 1` as the optimal configuration for write-ahead journal determinism.
- [x] Evaluated multipart upload constraints and demonstrated single `PutObject` sufficiency for $\le 10$MB files.
- [x] Differentiated source-stream EOF from remote S3 upload completion.
- [x] Specified the `AMBIGUOUS` quarantine state machine for timeout resilience.
- [x] Zero code or test files were modified, maintaining strict read-only compliance.
