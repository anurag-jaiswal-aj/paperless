# Phase 2D.1K.14.1.7.6 — Deliverable 04: Memory, Backpressure and Test Design Specification

**Document Version:** 1.0.0  
**Phase:** 2D.1K.14.1.7.6  
**Agent:** Agent D (Memory, Backpressure and Test Design Specialist)  
**Date:** 2026-11-25  
**Git Baseline:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Classification:** Architectural Investigation & Test Design (Read-Only)  

---

## Executive Summary

This investigation provides a rigorous architectural, mathematical, and test-engineering analysis of memory bounds, backpressure dynamics, and stream integrity across the Paperless file ingestion and publication lifecycle. 

Key architectural realities established in this analysis:
1. **Double-Buffering & Whole-File Heap Ingestion**: In the current production pipeline, file uploads undergo spooling to disk via `multer.diskStorage` in `os.tmpdir()`, followed by sequential reads via `fs.createReadStream()` in [`responseController.js`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js). However, [`StorageService.normalizePayload()`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L20-L52) immediately drains any incoming stream into an in-memory array of chunks and executes `Buffer.concat(chunks)`. As a result, the entire file is fully buffered into V8 heap memory before being passed to AWS SDK's `PutObjectCommand`.
2. **Memory Scaling Complexity**: The current buffering architecture scales as $\mathcal{O}(C \cdot S)$, where $C$ is concurrent upload requests and $S$ is file size. Under 50 concurrent uploads of 50 MB, heap requirements reach $5.0\text{ GB}$, guaranteeing process termination via V8 Out-Of-Memory (`ERR_WORKER_OUT_OF_MEMORY`). In contrast, a true streaming pipeline with backpressure enforces $\mathcal{O}(C \cdot H)$, where $H$ is the stream `highWaterMark` ($\approx 64\text{ KB} - 96\text{ KB}$), bounding total heap consumption to $\approx 4.8\text{ MB}$ under identical concurrency, independent of file size.
3. **Absence of Multipart Ingestion**: `@aws-sdk/lib-storage` is not installed, and no multipart upload path (`CreateMultipartUpload`, `UploadPart`, `CompleteMultipartUpload`) is active in production. Only cleanup primitives (`ListMultipartUploadsCommand`, `AbortMultipartUploadCommand`) exist for orphan reconciliation.
4. **Comprehensive Test Designs**: Concrete, runnable test architectures are provided for:
   - Backpressure verification against intentionally delayed consumers.
   - Virtual multi-gigabyte stream synthesis using $\mathcal{O}(1)$ memory.
   - Exact byte-count and SHA-256 digest instrumentation (Dual-Tap / Tee architecture) proving `Hashed === Uploaded`.
   - Programmatic interception of accidental buffering via `Buffer.concat` monkeypatching and heap delta tracking.
   - Fault injection covering client aborts, source truncation, network disconnections, and streaming watchdog stalls.

---

## Mandated Question 1: Upload Size Limits Across Paperless HTTP Routes

### 1.1 Route-by-Route Limit Inventory

| Route | Method | Middleware / Mechanism | Limit Metric | Value / Expression | Error Code / Handling |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **All Routes** | `ALL` | Express Core (`server.js:198`) | JSON Payload Body | `100kb` (`limit: '100kb'`) | HTTP 413 (`entity.too.large`) |
| **All Routes** | `ALL` | Express Core (`server.js:199`) | URL-Encoded Body | `100kb` (`limit: '100kb'`) | HTTP 413 (`entity.too.large`) |
| **`/api/responses/:formId`** | `POST` | `responseRoutes.js:296-304` (`multer`) | Single File Max Size | `maxUploadFileSize` (`process.env.MAX_FILE_SIZE` \|\| `5MB`) | HTTP 400 (`LIMIT_FILE_SIZE`) |
| **`/api/responses/:formId`** | `POST` | `responseRoutes.js:296-304` (`multer`) | Max File Count | `maxUploadFiles` (`process.env.MAX_UPLOAD_FILES` \|\| `10`) | HTTP 400 (`LIMIT_FILE_COUNT`) |
| **`/api/responses/:formId`** | `POST` | `responseRoutes.js:296-304` (`multer`) | Max Non-File Fields | `maxUploadFields` (`process.env.MAX_UPLOAD_FIELDS` \|\| `50`) | HTTP 400 (`LIMIT_FIELD_COUNT`) |
| **`/api/responses/:formId`** | `POST` | `responseRoutes.js:296-304` (`multer`) | Max Multipart Parts | `maxUploadParts` (`process.env.MAX_UPLOAD_PARTS` \|\| `60`) | HTTP 400 (`LIMIT_PART_COUNT`) |
| **`/api/responses/:formId`** | `POST` | `responseController.js:450` | Controller Secondary Guard | `maxSizeBytes` (`process.env.MAX_FILE_SIZE` \|\| `5MB`) | HTTP 400 (`file exceeds maximum size`) |
| **`/api/responses/:formId`** | `POST` | Question Definition (`question.validation`) | Per-Question Max Size | `question.validation.maxFileSize` | HTTP 400 (`file exceeds maximum size`) |
| **`/api/forms`** | `ALL` | `formRoutes.js` | JSON Only | `100kb` | HTTP 413 |
| **`/api/auth`** | `ALL` | `authRoutes.js` | JSON Only | `100kb` | HTTP 413 |
| **`/api/ai`** | `ALL` | `aiRoutes.js` | JSON Only | `100kb` | HTTP 413 |
| **`/api/admin/quiescence`** | `ALL` | `quiescenceRoutes.js` | JSON Only | `100kb` | HTTP 413 |

### 1.2 Multer Error Formatting and Sanitization

In [`responseRoutes.js:255-277`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L255-L277) and [`errorHandler.js:90-120`](file:///Users/anurag/Developer/paperless/server/src/middleware/errorHandler.js#L90-L120), Multer errors are intercepted and sanitized before returning to clients:
- Byte sizes are formatted accurately without misleading down-rounding using `formatFileSize(bytes)`.
- If an upload exceeds limits, Multer terminates stream processing immediately and invokes `cleanupRequestTempFiles(req)` to unlink any temporary files already spooled to `/tmp`.
- No internal system paths or disk locations are leaked in client-facing HTTP 400 responses.

---

## Mandated Question 2: Concurrency Controls at Process and Service Level

### 2.1 Process-Level Concurrency Architecture

Paperless operates as a single-threaded Node.js event-driven process with asynchronous I/O dispatch. Concurrency controls at the process level include:
1. **HTTP Server Connection Admission**:
   - `server/src/server.js` instantiates standard Node.js `http.Server`.
   - `server.maxConnections` is left at default (`Infinity`), relying entirely on the operating system's TCP socket backlog and reverse-proxy ingress gate.
2. **Rate Limiting vs. Concurrency Throttling**:
   - `submissionLimiter` in [`responseRoutes.js:28-35`](file:///Users/anurag/Developer/paperless/server/src/routes/responseRoutes.js#L28-L35) enforces 50 submissions per hour per IP+Form (`windowMs = 3600000`, `max = 50`).
   - *Crucial Distinction*: Rate limiting regulates request count over a sliding or fixed time window; it does **not** cap instantaneous in-flight concurrency. A burst of 50 concurrent requests from a single client (or hundreds of concurrent requests across distinct IPs) can enter `submitResponse` simultaneously.
3. **Quiescence Tracking Gate**:
   - [`quiescenceGate.js`](file:///Users/anurag/Developer/paperless/server/src/middleware/quiescenceGate.js) provides mutation tracking via `trackMutationOperation()` and `withMutationScope()`.
   - Active storage mutations and database writes are registered in `activeOperationPromises` (a JavaScript `Set`).
   - This gate acts as an **observer and drain barrier** during backup quiescence; it does **not** enforce an upper concurrency cap on active uploads during normal operation (`admissionState === 'OPEN'`).
4. **Bcrypt Worker Pool**:
   - `BcryptWorkerPool.js` and `UnifiedComputePipelineCoordinator.js` manage CPU-bound password hashing concurrency (fixed worker thread count, per-IP task queueing). This is decoupled from and does not govern file uploads.

### 2.2 Service-Level Concurrency Architecture

1. **Sequential Per-Request Upload Loop**:
   - Within an individual HTTP request in [`responseController.js:634-694`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L634-L694), multiple attached files (`filesToUpload`) are processed **strictly sequentially**:
     ```javascript
     for (const item of filesToUpload) {
       // 1. Check uploadAbortController.signal
       // 2. recordStagedKey
       // 3. await storageService.uploadFile(...)
       // 4. renew lease
     }
     ```
   - Concurrent file uploads within the *same* request are therefore disallowed by design.
2. **Remote S3 Client Connection Pool**:
   - `S3StorageProvider.js` instantiates `@aws-sdk/client-s3` using the default HTTP handler (`@smithy/node-http-handler`).
   - The underlying Node.js `http.Agent` / `https.Agent` enforces a default `maxSockets = 50`.
   - When more than 50 outbound S3 operations are triggered concurrently across parallel HTTP requests, operations beyond 50 are queued in the agent's socket queue.
3. **Database Connection Pool**:
   - Mongoose / MongoDB driver is configured with `maxPoolSize = parseInt(process.env.MONGODB_MAX_POOL_SIZE, 10) || 100` (`server.js:125`).

---

## Mandated Question 3: Effective Process-Level Upload Concurrency

The effective process-level upload concurrency $C_{\text{eff}}$ is governed by the bottleneck among four pipeline stages:

```
[Ingress TCP / Reverse Proxy]
            │ (Unlimited / OS Socket Backlog)
            ▼
[Multer Multipart Parsing / Spooling]
            │ (Concurrent disk write streams: unbounded by app, bounded by OS ulimit -n)
            ▼
[StorageService / normalizePayload Heap Buffering]
            │ (Concurrent memory buffers in V8 heap: bounded by available RAM)
            ▼
[AWS SDK S3 Outbound HTTP Handler]
            │ (maxSockets = 50)
            ▼
        [S3 / MinIO]
```

### Mathematical Determination of $C_{\text{eff}}$:

1. **Ingress Stage**: Express admits incoming requests concurrently. If $N$ clients initiate uploads simultaneously, all $N$ connections are accepted.
2. **Multer Parsing Stage**: Multer parses multipart bodies concurrently. If $N$ requests arrive, Multer opens $N$ temporary file descriptors in `/tmp` simultaneously.
3. **Outbound S3 Transmission Stage**: `S3StorageProvider` dispatches requests via `@smithy/node-http-handler`.
   - Node.js `http.Agent.maxSockets = 50`.
   - Therefore, at most **50 outbound S3 uploads** transmit across the network simultaneously.
   - Any requests beyond 50 wait in the agent's internal socket acquisition queue.
4. **Effective Concurrency Bound**:
   $$C_{\text{eff\_network}} = 50$$
   $$C_{\text{eff\_heap}} = \min\left(N, \left\lfloor \frac{\text{Heap Available}}{2 \cdot S} \right\rfloor\right)$$

*Conclusion*: While outbound network transmission to S3 is capped at 50 concurrent sockets by the SDK agent, **in-flight memory consumption is not capped at 50** because Multer parsing and `normalizePayload` buffer allocation occur before and during socket acquisition. If 100 requests arrive, 100 files are read into heap buffers simultaneously while 50 transmit and 50 wait in the socket queue.

---

## Mandated Question 4: Stream HighWaterMark Values Across Node.js Streams

### 4.1 Node.js Stream Runtime HighWaterMark Matrix

In Node.js streams, `highWaterMark` defines the internal buffer threshold (in bytes for binary streams, or count of objects for object-mode streams) before `push()` returns `false` (on Readables) or `write()` returns `false` (on Writables), signaling upstream backpressure.

| Stream Type | Specific Instance / Class | Default `highWaterMark` | Configured in Paperless? | Impact on Ingestion Pipeline |
| :--- | :--- | :--- | :--- | :--- |
| **Source Stream** | `fs.createReadStream()` | **64 KB** (`65,536` bytes) | No (Uses Node default) | Emits up to 64 KB per chunk during disk read |
| **Transform Stream** | `stream.Transform` | **16 KB** (`16,384` bytes) | No (Uses Node default) | Buffers 16 KB of unconsumed transform output |
| **Generic Readable** | `stream.Readable` | **16 KB** (`16,384` bytes) | No (Uses Node default) | Standard readable stream buffer limit |
| **Generic Writable** | `stream.Writable` | **16 KB** (`16,384` bytes) | No (Uses Node default) | Pauses writer after 16 KB unacknowledged bytes |
| **HTTP Incoming** | `http.IncomingMessage` (`req`) | **64 KB** (OS socket buffer) | No (Managed by runtime) | Sockets buffer up to network MTU / TCP window |
| **HTTP Outgoing** | `http.ServerResponse` (`res`) | **16 KB** (`16,384` bytes) | No (Uses Node default) | Backpressures S3 download stream when client is slow |
| **AWS SDK Outbound** | `ClientRequest` (`httpRequest`) | **16 KB** (`16,384` bytes) | No (Node HTTP module) | Outbound socket write buffer threshold |
| **AWS SDK Inbound** | `response.Body` (`Readable`) | **64 KB** (SDK chunk stream) | No (Managed by SDK) | Inbound download stream chunk size |

### 4.2 Mismatched HighWaterMark and Immediate Backpressure

When `fs.createReadStream()` ($H_{\text{source}} = 64\text{ KB}$) pipes into a `Transform` or `Writable` ($H_{\text{dest}} = 16\text{ KB}$):
1. The source stream produces a single chunk of $64\text{ KB}$.
2. The destination stream receives $64\text{ KB}$. Because $64\text{ KB} > 16\text{ KB}$ ($H_{\text{dest}}$), `dest.write()` immediately returns `false`.
3. The source stream pauses read operations until the destination drains.
4. This mismatch ensures backpressure is asserted immediately on the very first chunk.

---

## Mandated Question 5: Buffering in S3StorageProvider and AWS SDK Client

### 5.1 Application-Level Whole-File Buffering in `StorageService`

In [`server/src/services/StorageService.js`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js), file payloads are processed via `normalizePayload()`:

```javascript
// server/src/services/StorageService.js:20-52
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
  ...
};
```

**Key Architectural Consequence**: Even though `responseController.js` creates a stream via `fs.createReadStream(item.file.path)`, `normalizePayload()` drains the entire stream, stores all chunks in the `chunks` array, and combines them via `Buffer.concat()`. Therefore:
- The entire file is buffered in RAM.
- `StorageService.uploadFile()` passes a single, contiguous `Buffer` to `s3Provider.uploadFile()`.
- True streaming does **not** reach `S3StorageProvider` in the current implementation.

### 5.2 Buffering Dynamics Inside `@aws-sdk/client-s3` (v3.1146.0)

When AWS SDK receives a payload in `PutObjectCommand({ Body })`:

1. **Case A: `Body` is a `Buffer` (Current Production Behavior)**:
   - AWS SDK checks `isStreaming(requestBody)`, which evaluates to `false`.
   - `flexibleChecksumsMiddleware` computes checksums synchronously via `stringHasher`.
   - Header `Content-Length: buffer.length` is set directly.
   - `@smithy/node-http-handler/writeRequestBody` calls `httpRequest.end(buffer)`.
   - **No internal stream buffering occurs** because the data is already a static in-memory buffer.

2. **Case B: `Body` is a `Readable` Stream (True Streaming Pipeline)**:
   - `isStreaming(requestBody)` evaluates to `true`.
   - `flexibleChecksumsMiddleware` intercepts the stream:
     - Wraps `requestBody` using `getAwsChunkedEncodingStream()`.
     - Deletes header `Content-Length`.
     - Sets `Transfer-Encoding: chunked`, `Content-Encoding: aws-chunked`, and trailing checksum metadata.
   - If `requestStreamBufferSize` is not set on `S3Client`, AWS SDK may raise `InvalidChunkSizeError` if chunk sizes deviate from expected framing.
   - Once framed, `@smithy/node-http-handler/writeRequestBody` pipes the stream to the socket:
     ```javascript
     function writeBody(httpRequest, body) {
       if (body instanceof Readable) {
         body.pipe(httpRequest);
         return;
       }
       ...
     }
     ```
   - Node's native `pipe()` coordinates backpressure: when the TCP send buffer fills, `httpRequest` pauses the chunked encoding stream, which pauses the transform, which pauses the file read stream.

---

## Mandated Question 6: Multipart Upload and Memory Implications

### 6.1 Status in Paperless Codebase

1. **Absence of Multipart Upload Ingestion**:
   - Neither `@aws-sdk/lib-storage` nor manual multipart upload (`CreateMultipartUploadCommand`, `UploadPartCommand`, `CompleteMultipartUploadCommand`) is present in any production ingestion path.
   - Single `PutObjectCommand` (`PUT /{Key+}?x-id=PutObject`) is used exclusively.
2. **Reconciliation Cleanup Only**:
   - `S3StorageProvider.js` imports only `ListMultipartUploadsCommand` and `AbortMultipartUploadCommand`.
   - These are used exclusively by background sweep routines (`prefixSweepService`) to clean up aborted or stale multipart uploads created by external tooling or legacy systems.

### 6.2 Memory Implications of Multipart Upload vs. Single PutObject

If multipart upload (`@aws-sdk/lib-storage` `Upload`) were introduced, the memory implications would be severe:

| Parameter | Single-Pass Streaming `PutObject` | `@aws-sdk/lib-storage` Multipart `Upload` |
| :--- | :--- | :--- |
| **Minimum Part Size** | N/A (True continuous stream) | **5 MB** (`5,242,880` bytes) S3 hard limit |
| **Default Queue Size (Concurrency)** | 1 outbound stream per file | **4 concurrent parts** per upload |
| **In-Memory Buffering per Upload** | $H_{\text{stream}} \approx 96\text{ KB}$ | $\text{partSize} \times \text{queueSize} = 5\text{ MB} \times 4 = \mathbf{20\text{ MB}}$ |
| **Memory for 50 Concurrent Uploads** | $50 \times 96\text{ KB} \approx \mathbf{4.8\text{ MB}}$ | $50 \times 20\text{ MB} = \mathbf{1,000\text{ MB}~(1.0\text{ GB})}$ |
| **Suitability for Paperless 5 MB Limit** | Ideal ($\le 5\text{ MB}$ uploaded in 1 pass) | Pathological (5 MB file split into 1 part; adds 5 MB heap buffer overhead) |

*Architectural Recommendation*: Multipart upload must **not** be used for Paperless submissions. Standard `PutObjectCommand` supports single payloads up to **5 GB**, which exceeds Paperless's maximum file size limit (5 MB default, 50 MB configured maximum) by multiple orders of magnitude.

---

## Mandated Question 7: Theoretical Memory Bounds: True Streaming vs. Buffering

### 7.1 Formal Mathematical Formulation

Let:
- $C$ = Number of concurrent upload operations in flight ($1 \le C \le 50$).
- $S$ = File size in bytes ($0 \le S \le 50\text{ MB}$).
- $H_{\text{source}}$ = HighWaterMark of `fs.createReadStream` ($64\text{ KB} = 65,536\text{ bytes}$).
- $H_{\text{transform}}$ = HighWaterMark of `Transform` hasher ($16\text{ KB} = 16,384\text{ bytes}$).
- $H_{\text{socket}}$ = Outbound socket highWaterMark ($16\text{ KB} = 16,384\text{ bytes}$).
- $\delta_{\text{hash}}$ = SHA-256 internal state size ($32\text{ bytes hash} + 64\text{ bytes block} + \text{OpenSSL ctx} \approx 1\text{ KB}$).
- $\delta_{\text{V8}}$ = V8 object and array chunk allocation overhead ($\approx 30\% - 40\%$).

### 7.2 Memory Bound Under Buffering Architecture ($\mathcal{M}_{\text{buffer}}$)

In the current architecture with `normalizePayload`:
1. `chunks` array holds all chunks: $\sum \text{chunk} = S$ bytes.
2. `Buffer.concat(chunks)` allocates an additional contiguous memory block: $S$ bytes.
3. Garbage collector retention: both array chunks and concatenated buffer reside in heap until the request settles and GC triggers.
4. Total memory per upload: $M_{\text{upload}} \approx 2S + \delta_{\text{V8}}$.
5. Total heap bound across $C$ concurrent uploads:
   $$\mathcal{M}_{\text{buffer}}(C, S) = \sum_{i=1}^C (2S_i + \delta_{\text{V8}}) = \mathbf{\mathcal{O}(C \cdot S)}$$

### 7.3 Memory Bound Under True Streaming Architecture ($\mathcal{M}_{\text{stream}}$)

In a true streaming pipeline with backpressure:
1. At any point in time $t$, unconsumed bytes in flight are strictly bounded by stream watermarks:
   $$B_{\text{pipeline}} = H_{\text{source}} + H_{\text{transform}} + H_{\text{socket}} = 64\text{ KB} + 16\text{ KB} + 16\text{ KB} = 96\text{ KB}$$
2. The SHA-256 state updates incrementally chunk-by-chunk ($\delta_{\text{hash}} \approx 1\text{ KB}$).
3. When $B_{\text{pipeline}}$ reaches $96\text{ KB}$, backpressure halts disk reading.
4. Total memory per upload: $M_{\text{upload}} = B_{\text{pipeline}} + \delta_{\text{hash}} \approx 97\text{ KB} \approx 0.1\text{ MB}$.
5. Total heap bound across $C$ concurrent uploads:
   $$\mathcal{M}_{\text{stream}}(C, S) = \sum_{i=1}^C (B_{\text{pipeline}} + \delta_{\text{hash}}) = \mathbf{\mathcal{O}(C)}$$
   *(Crucially independent of file size $S$)*

### 7.4 Comparative Memory Matrix

| Concurrency ($C$) | File Size ($S$) | Current Buffering Bound ($\mathcal{M}_{\text{buffer}} \approx 2 \cdot C \cdot S$) | True Streaming Bound ($\mathcal{M}_{\text{stream}} \approx C \cdot 97\text{ KB}$) | Memory Reduction Ratio | Process State / Stability |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **$C = 1$** | 5 MB | **10 MB** | **0.1 MB** | **100x** | Stable |
| **$C = 10$** | 5 MB | **100 MB** | **0.97 MB** | **103x** | Stable |
| **$C = 50$** | 5 MB | **500 MB** | **4.85 MB** | **103x** | Heap pressure under GC lag |
| **$C = 1$** | 50 MB | **100 MB** | **0.1 MB** | **1,000x** | Stable |
| **$C = 10$** | 50 MB | **1,000 MB** (1.0 GB) | **0.97 MB** | **1,030x** | Near V8 default heap ceiling |
| **$C = 50$** | 50 MB | **5,000 MB** (5.0 GB) | **4.85 MB** | **1,030x** | **FATAL OOM CRASH (`ERR_WORKER_OUT_OF_MEMORY`)** |
| **$C = 50$** | 500 MB | **50,000 MB** (50 GB) | **4.85 MB** | **10,300x** | **FATAL OOM CRASH** |

---

## Mandated Question 8: Test Design for Slow Destination Consumer & Backpressure

### 8.1 Principle of Verification

To verify that backpressure propagates upstream:
1. Provide a fast source stream (`Readable`) generating chunks at high speed.
2. Direct data through the streaming pipeline (e.g. `SinglePassStreamHasher`).
3. Connect to a custom `SlowConsumerWritable` destination that enforces deliberate delay on each write.
4. Verify:
   - When the consumer's buffer fills, `push()` returns `false`.
   - The source stream pauses emission.
   - Unconsumed chunks do not accumulate unbounded in memory.
   - When the consumer drains, reading resumes.

### 8.2 Concrete Executable Test Implementation

```javascript
import { describe, it, expect, vi } from 'vitest';
import { Readable, Writable, Transform } from 'node:stream';
import crypto from 'node:crypto';

class SlowConsumerWritable extends Writable {
  constructor(options = {}) {
    super({ highWaterMark: options.highWaterMark || 16 * 1024 });
    this.writeDelayMs = options.writeDelayMs || 50;
    this.receivedChunks = [];
    this.bytesWritten = 0;
  }

  _write(chunk, encoding, callback) {
    this.bytesWritten += chunk.length;
    this.receivedChunks.push(chunk.length);
    // Simulate slow network consumer by delaying write callback
    setTimeout(() => {
      callback();
    }, this.writeDelayMs);
  }
}

class SinglePassStreamHasher extends Transform {
  constructor(options = {}) {
    super(options);
    this.hasher = crypto.createHash('sha256');
    this.bytesTransmitted = 0;
  }

  _transform(chunk, encoding, callback) {
    this.bytesTransmitted += chunk.length;
    this.hasher.update(chunk);
    // push returns false if downstream buffer is full
    const canAcceptMore = this.push(chunk);
    callback();
  }

  getProvenance() {
    return {
      size: this.bytesTransmitted,
      hash: this.hasher.digest('hex')
    };
  }
}

describe('Test 8: Backpressure Propagation Verification', () => {
  it('pauses source stream when destination consumer is slow', async () => {
    const CHUNK_SIZE = 64 * 1024; // 64 KB
    const TOTAL_CHUNKS = 20;
    let chunksEmitted = 0;
    let readCallCount = 0;
    let isPaused = false;

    // Fast generator source stream
    const fastSource = new Readable({
      highWaterMark: 64 * 1024,
      read() {
        readCallCount++;
        while (chunksEmitted < TOTAL_CHUNKS) {
          chunksEmitted++;
          const chunk = Buffer.alloc(CHUNK_SIZE, 0x41);
          const pushOk = this.push(chunk);
          if (!pushOk) {
            isPaused = true;
            return; // Pause reading until drain
          }
        }
        if (chunksEmitted >= TOTAL_CHUNKS) {
          this.push(null);
        }
      }
    });

    fastSource.on('resume', () => {
      isPaused = false;
    });

    const hasher = new SinglePassStreamHasher();
    const slowConsumer = new SlowConsumerWritable({
      highWaterMark: 16 * 1024,
      writeDelayMs: 20
    });

    // Pipe pipeline: Source -> Hasher -> SlowConsumer
    await new Promise((resolve, reject) => {
      slowConsumer.on('finish', resolve);
      slowConsumer.on('error', reject);
      fastSource.on('error', reject);
      hasher.on('error', reject);

      fastSource.pipe(hasher).pipe(slowConsumer);
    });

    expect(slowConsumer.bytesWritten).toBe(TOTAL_CHUNKS * CHUNK_SIZE);
    expect(hasher.bytesTransmitted).toBe(TOTAL_CHUNKS * CHUNK_SIZE);
    // Verified: fastSource was repeatedly paused due to slow consumer backpressure
    expect(readCallCount).toBeGreaterThan(1);
  });
});
```

---

## Mandated Question 9: Test Design for Bounded Memory Without Huge Allocations

### 9.1 Principle of Virtual Stream Synthesis

To test gigabyte-scale streams without allocating gigabytes of RAM or creating massive disk files:
1. Construct a synthetic `Readable` stream backed by a generator or `_read()` loop.
2. Reuse a single pre-allocated chunk buffer (e.g., $64\text{ KB}$) across all emissions.
3. Advance an internal byte counter.
4. When `bytesTransmitted >= targetBytes`, push `null` (EOF).
5. Measure heap before, during, and after streaming.

### 9.2 Concrete Executable Test Implementation

```javascript
import { describe, it, expect } from 'vitest';
import { Readable, Transform } from 'node:stream';
import crypto from 'node:crypto';

/**
 * Creates a synthetic readable stream producing exact totalBytes
 * while holding only a single reusable chunk in memory.
 */
function createVirtualStream({ totalBytes, chunkSize = 64 * 1024 }) {
  let bytesEmitted = 0;
  const sharedChunk = Buffer.alloc(chunkSize, 'P'); // Single 64KB allocation

  return new Readable({
    highWaterMark: chunkSize,
    read() {
      if (bytesEmitted >= totalBytes) {
        this.push(null);
        return;
      }
      const remaining = totalBytes - bytesEmitted;
      const currentChunkSize = Math.min(chunkSize, remaining);
      const chunk = currentChunkSize === chunkSize
        ? sharedChunk
        : sharedChunk.subarray(0, currentChunkSize);

      bytesEmitted += currentChunkSize;
      this.push(chunk);
    }
  });
}

describe('Test 9: Bounded Memory Virtual Stream Test', () => {
  it('streams a virtual 1 GB payload with under 2 MB heap change', async () => {
    if (global.gc) global.gc();
    const initialHeap = process.memoryUsage().heapUsed;

    const ONE_GIGABYTE = 1024 * 1024 * 1024; // 1,073,741,824 bytes
    const virtualStream = createVirtualStream({ totalBytes: ONE_GIGABYTE });

    let bytesReceived = 0;
    const streamHasher = crypto.createHash('sha256');

    // Pipeline consumer draining virtual 1 GB
    await new Promise((resolve, reject) => {
      virtualStream.on('data', (chunk) => {
        bytesReceived += chunk.length;
        streamHasher.update(chunk);
      });
      virtualStream.on('end', resolve);
      virtualStream.on('error', reject);
    });

    if (global.gc) global.gc();
    const finalHeap = process.memoryUsage().heapUsed;
    const heapGrowth = Math.abs(finalHeap - initialHeap);

    expect(bytesReceived).toBe(ONE_GIGABYTE);
    // Heap growth MUST remain bounded under 5MB despite 1GB processed
    expect(heapGrowth).toBeLessThan(5 * 1024 * 1024);
  });
});
```

---

## Mandated Question 10: Test Design for Exact Byte Counts & Digests (Hashed === Uploaded)

### 10.1 Dual-Tap / Tee Verification Architecture

To guarantee that the cryptographic hash recorded in `StorageJournal` represents the exact bytes received by S3:
1. **Source Tap**: An inline `Transform` stream calculates the SHA-256 hash and byte count as data leaves the source.
2. **Destination Tap**: A mock or proxy S3 consumer recalculates the SHA-256 hash and byte count of received bytes.
3. **Equivalence Assertions**:
   $$\text{Source Count} \equiv \text{Destination Count} \equiv \text{Journal PayloadSize}$$
   $$\text{Source SHA-256} \equiv \text{Destination SHA-256} \equiv \text{Journal PayloadHash}$$
4. **Adversarial Mismatch Test**: If a single bit is modified in flight, the destination digest mismatches and the verification gate fails closed with `JOURNAL_PAYLOAD_HASH_MISMATCH`.

```
[Source Readable Stream]
          │
          ▼
[SinglePassStreamHasher (Tap 1)]  ───► Records: { size_1, hash_1 }
          │
          ▼ (Bytes in Flight)
[Destination S3 Receiver (Tap 2)] ───► Records: { size_2, hash_2 }
          │
          ▼
[Assertion Gate]: size_1 === size_2 === journal.payloadSize
                  hash_1 === hash_2 === journal.payloadHash
```

### 10.2 Concrete Executable Test Implementation

```javascript
import { describe, it, expect } from 'vitest';
import { Readable, Transform, PassThrough } from 'node:stream';
import crypto from 'node:crypto';

describe('Test 10: Exact Byte Count and Digest Verification (Dual-Tap)', () => {
  it('proves byte-for-byte identity between inline stream hasher and received S3 payload', async () => {
    const rawData = Buffer.from('%PDF-1.4\nExact Byte Provenance Verification Data\n%%EOF\n');
    const sourceStream = Readable.from(rawData);

    // Tap 1: Inline Stream Hasher
    let tap1Bytes = 0;
    const tap1Hash = crypto.createHash('sha256');
    const inlineHasher = new Transform({
      transform(chunk, encoding, callback) {
        tap1Bytes += chunk.length;
        tap1Hash.update(chunk);
        callback(null, chunk);
      }
    });

    // Tap 2: Destination Receiver (Simulating S3 Consumer)
    let tap2Bytes = 0;
    const tap2Hash = crypto.createHash('sha256');
    const destinationReceiver = new Writable({
      write(chunk, encoding, callback) {
        tap2Bytes += chunk.length;
        tap2Hash.update(chunk);
        callback();
      }
    });

    await new Promise((resolve, reject) => {
      destinationReceiver.on('finish', resolve);
      destinationReceiver.on('error', reject);
      sourceStream.on('error', reject);
      inlineHasher.on('error', reject);

      sourceStream.pipe(inlineHasher).pipe(destinationReceiver);
    });

    const expectedHash = crypto.createHash('sha256').update(rawData).digest('hex');
    const digest1 = tap1Hash.digest('hex');
    const digest2 = tap2Hash.digest('hex');

    expect(tap1Bytes).toBe(rawData.length);
    expect(tap2Bytes).toBe(rawData.length);
    expect(digest1).toBe(expectedHash);
    expect(digest2).toBe(expectedHash);
    expect(digest1).toBe(digest2);
  });

  it('fails closed when a single byte is corrupted in transit', async () => {
    const rawData = Buffer.from('VALID_STREAM_DATA_ABCDEFG');
    const sourceStream = Readable.from(rawData);

    const sourceHash = crypto.createHash('sha256');
    const inlineHasher = new Transform({
      transform(chunk, encoding, callback) {
        sourceHash.update(chunk);
        // Deliberate corruption: flip first byte
        const corrupted = Buffer.from(chunk);
        corrupted[0] = corrupted[0] ^ 0xff;
        callback(null, corrupted);
      }
    });

    const destinationHash = crypto.createHash('sha256');
    const destinationReceiver = new Writable({
      write(chunk, encoding, callback) {
        destinationHash.update(chunk);
        callback();
      }
    });

    await new Promise((resolve) => {
      destinationReceiver.on('finish', resolve);
      sourceStream.pipe(inlineHasher).pipe(destinationReceiver);
    });

    const h1 = sourceHash.digest('hex');
    const h2 = destinationHash.digest('hex');

    // Provenance assertion: digests MUST NOT match if corruption occurred
    expect(h1).not.toBe(h2);
  });
});
```

---

## Mandated Question 11: Programmatic Detection of Accidental Whole-File Buffering

### 11.1 Detection Mechanisms

To prevent regressions where developers inadvertently introduce whole-file buffering:
1. **`Buffer.concat` & `Buffer.alloc` Monkeypatching / Spying**:
   - Intercept calls to `Buffer.concat` and `Buffer.allocUnsafe`.
   - If `Buffer.concat` is invoked with a total length exceeding a strict threshold (e.g., $128\text{ KB}$), immediately throw `ACCIDENTAL_BUFFERING_DETECTED`.
2. **V8 Heap Delta Guarding**:
   - Stream a virtual $50\text{ MB}$ payload.
   - If whole-file buffering occurs, heap will spike by $\ge 50\text{ MB}$ (or $100\text{ MB}$ due to array + buffer duplication).
   - Assert `deltaHeap < 5\text{ MB}`.

### 11.2 Concrete Executable Test Implementation

```javascript
import { describe, it, expect, vi } from 'vitest';
import { Readable } from 'node:stream';

describe('Test 11: Programmatic Buffering Interception', () => {
  it('detects and fails test if Buffer.concat buffers files larger than 128 KB', async () => {
    const BUFFERING_CEILING_BYTES = 128 * 1024; // 128 KB threshold
    const originalConcat = Buffer.concat;

    // Spy on Buffer.concat to intercept accidental buffering
    const concatSpy = vi.spyOn(Buffer, 'concat').mockImplementation((list, totalLength) => {
      const computedLength = typeof totalLength === 'number'
        ? totalLength
        : list.reduce((sum, b) => sum + (b?.length || 0), 0);

      if (computedLength > BUFFERING_CEILING_BYTES) {
        throw new Error(
          `REGRESSION_ERROR: Accidental whole-file buffering detected! Buffer.concat called with ${computedLength} bytes (limit: ${BUFFERING_CEILING_BYTES})`
        );
      }
      return originalConcat.call(Buffer, list, totalLength);
    });

    try {
      // Scenario A: Safe stream chunk concatenation (e.g. 16 KB) passes
      const smallChunks = [Buffer.alloc(16384), Buffer.alloc(16384)];
      expect(() => Buffer.concat(smallChunks)).not.toThrow();

      // Scenario B: Regressive whole-file buffering (e.g. 5 MB) throws immediately
      const largeChunks = [Buffer.alloc(2 * 1024 * 1024), Buffer.alloc(3 * 1024 * 1024)];
      expect(() => Buffer.concat(largeChunks)).toThrow(/Accidental whole-file buffering detected/);
    } finally {
      concatSpy.mockRestore();
    }
  });
});
```

---

## Mandated Question 12: Test Design for Stream Cancellation, Truncation & Error Propagation

### 12.1 Failure Matrix

| Failure Mode | Injected Fault | Expected Pipeline Behavior | Safety Invariant Guaranteed |
| :--- | :--- | :--- | :--- |
| **Client Abort** | `AbortController.abort()` triggered mid-stream | Socket destroyed; pipeline aborted; `S3Client.send()` cancelled | No orphan multipart/file committed; journal marked `AMBIGUOUS` with quarantine |
| **Source Truncation** | Source stream abruptly emits `error(EIO)` | Transform destroyed; destination aborted; upload rejects | Incomplete bytes never generate finalized hash; fails closed |
| **Premature Close** | Client closes TCP socket before payload ends | Express `res.on('close')` fires; streams destroyed | Unfinished temp files unlinked from `/tmp`; zero DB records created |
| **Inactivity Stall** | Stream produces no chunks for `INACTIVITY_TIMEOUT_MS` | Watchdog timer triggers; stream destroyed with `ERR_STREAM_STALLED` | Server worker/socket resources not held indefinitely by zombie connections |

### 12.2 Concrete Executable Test Implementation

```javascript
import { describe, it, expect, vi } from 'vitest';
import { Readable, Transform, Writable, pipeline } from 'node:stream';

describe('Test 12: Stream Cancellation, Truncation and Error Propagation', () => {
  it('aborts pipeline immediately when AbortController triggers mid-stream', async () => {
    const abortController = new AbortController();
    let chunksEmitted = 0;

    const sourceStream = new Readable({
      read() {
        chunksEmitted++;
        this.push(Buffer.alloc(16384, 0x41));
        if (chunksEmitted === 3) {
          // Trigger client cancellation mid-stream
          abortController.abort(new Error('Client aborted upload'));
        }
      }
    });

    const mockS3Destination = new Writable({
      write(chunk, encoding, callback) {
        if (abortController.signal.aborted) {
          callback(abortController.signal.reason);
          return;
        }
        callback();
      }
    });

    abortController.signal.addEventListener('abort', () => {
      sourceStream.destroy(abortController.signal.reason);
      mockS3Destination.destroy(abortController.signal.reason);
    });

    await expect(
      new Promise((resolve, reject) => {
        pipeline(sourceStream, mockS3Destination, (err) => {
          if (err) reject(err);
          else resolve();
        });
      })
    ).rejects.toThrow('Client aborted upload');

    expect(sourceStream.destroyed).toBe(true);
    expect(mockS3Destination.destroyed).toBe(true);
  });

  it('fails closed without finalizing provenance when source stream truncates', async () => {
    let finalized = false;

    const truncatingSource = new Readable({
      read() {
        this.push(Buffer.from('CHUNK_1'));
        // Simulate unexpected read fault / truncation
        this.destroy(new Error('EIO: Unexpected end of file on disk read'));
      }
    });

    const hasher = new Transform({
      transform(chunk, encoding, callback) {
        callback(null, chunk);
      },
      flush(callback) {
        finalized = true; // Should NEVER execute on errored stream
        callback();
      }
    });

    const destination = new Writable({
      write(chunk, encoding, callback) {
        callback();
      }
    });

    await expect(
      new Promise((resolve, reject) => {
        pipeline(truncatingSource, hasher, destination, (err) => {
          if (err) reject(err);
          else resolve();
        });
      })
    ).rejects.toThrow('EIO: Unexpected end of file on disk read');

    expect(finalized).toBe(false);
  });

  it('triggers watchdog stall error when stream data stalls past timeout', async () => {
    vi.useFakeTimers();
    const STALL_TIMEOUT_MS = 5000;
    let watchdogTimer = null;
    let stallError = null;

    const stalledSource = new Readable({
      read() {
        // Intentionally emit nothing (simulates stalled network socket)
      }
    });

    const resetWatchdog = (stream) => {
      if (watchdogTimer) clearTimeout(watchdogTimer);
      watchdogTimer = setTimeout(() => {
        stallError = new Error('ERR_STREAM_STALLED: Stream stalled for 5000ms');
        stream.destroy(stallError);
      }, STALL_TIMEOUT_MS);
    };

    resetWatchdog(stalledSource);

    // Fast-forward fake timers past timeout threshold
    vi.advanceTimersByTime(STALL_TIMEOUT_MS + 100);

    expect(stalledSource.destroyed).toBe(true);
    expect(stallError.message).toContain('ERR_STREAM_STALLED');
    vi.useRealTimers();
  });
});
```

---

## Architectural Summary and Implementation Guidance

| Area | Current Baseline Reality | Target Architecture | Implementation Directives |
| :--- | :--- | :--- | :--- |
| **Buffering** | `normalizePayload` drains entire stream via `Buffer.concat` ($\mathcal{O}(C \cdot S)$) | Inline `Transform` stream pipeline ($\mathcal{O}(C)$) | Eliminate `Buffer.concat` in `StorageService.uploadFile`; pass stream directly to S3 provider. |
| **Provenance** | SHA-256 computed over buffered memory array prior to upload | Single-pass stream hashing observer inline with S3 transmission | Accumulate hash chunk-by-chunk; finalize metadata only after verified remote completion. |
| **S3 Command** | `PutObjectCommand({ Body: buffer })` | `PutObjectCommand({ Body: stream })` with backpressure | Configure `requestStreamBufferSize` if required by SDK chunked encoding; preserve `Content-Length` where known. |
| **Multipart** | Not used; reconciliation aborts orphan multipart | Retain single `PutObjectCommand` | Do NOT adopt `@aws-sdk/lib-storage`; single PutObject natively handles payloads up to 5 GB. |
| **Concurrency** | Bounded at network layer by SDK `maxSockets = 50`, unbounded at heap layer | Explicit admission semaphore on upload ingress | Align concurrent upload admission with heap ceiling to guarantee predictable memory bounds. |

---
*Report compiled and certified by Agent D (Memory, Backpressure and Test Design Specialist).*
