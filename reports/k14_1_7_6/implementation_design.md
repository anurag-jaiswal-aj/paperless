# Phase 2D.1K.14.1.7.6: Deliverable 06 — Comprehensive Implementation Design

## 1. Executive Summary & Defect Remediation

In Phase 2D.1K.14.1.7.5, the double-read TOCTOU vulnerability was eliminated by moving hashing into `StorageService.normalizePayload()`. However, the implementation consumed stream chunks into an array via `chunks.push()` and assembled the complete payload in memory with `Buffer.concat(chunks)`. As proven by Phase 2D.1K.14.1.7.5.1, this introduced **Whole-File Buffering** ($O(N)$ memory scaling, peaking at $2 \times N$ during buffer concatenation, and disconnecting backpressure between S3 and the disk source).

This design provides the definitive remediation:
1. **True Pass-Through Streaming**: Replace whole-file accumulation with `HashingByteCounterTransform`, a custom `stream.Transform` subclass.
2. **$O(1)$ Bounded Memory**: Chunks are processed on-the-fly and immediately passed downstream to S3 via TCP/TLS sockets. Peak heap buffer is strictly bounded by high-water marks ($\le 192\text{ KB}$ per stream).
3. **Exact Cryptographic Byte Invariant**:
   $$\text{Hashed Byte Sequence} \equiv \text{Uploaded Byte Sequence}$$
   Data flows directly from the source stream through the transform into the S3 transport in a single pass.
4. **Internal Defense-in-Depth Ceiling**: An explicit byte counter within `HashingByteCounterTransform` destroys the pipeline and aborts the S3 request immediately if payload size exceeds `maxBytes` (defaulting to 10 MB or configured limit).
5. **Decoupled Journaling Lifecycle**: StorageJournal records are created at `DISPATCHED` with nullable `payloadSize` and `payloadHash`, which are atomically sealed during Step 5 `CONFIRMED` upon verified remote completion.

---

## 2. Component Architecture

```mermaid
flowchart TD
    subgraph Ingress ["1. Ingress & Source Layer"]
        DiskFile["Disk Storage<br/>/tmp/upload-*.tmp"] -->|fs.createReadStream<br/>(hwm: 64KB)| SourceStream["Readable Source Stream"]
    end

    subgraph Transform ["2. Pass-Through Hashing Transform (In-Flight)"]
        SourceStream -->|chunk-by-chunk pipe| HashingTransform["HashingByteCounterTransform<br/>(stream.Transform)"]
        HashingTransform -->|hasher.update(chunk)| SHA256["OpenSSL SHA-256 Engine<br/>(32-byte internal state)"]
        HashingTransform -->|bytesCounted += chunk.length| Counter["Byte Counter & Limit Gate<br/>(<= maxBytes)"]
        HashingTransform -->|callback(null, chunk)| OutChunk["Forwarded Chunk<br/>(Immediate GC Dereference)"]
    end

    subgraph S3Egress ["3. Remote S3 Egress (@smithy/node-http-handler)"]
        OutChunk -->|Body in PutObjectCommand| NodeHttp["body.pipe(httpRequest)<br/>ClientRequest"]
        NodeHttp -->|TLS Socket Stream| S3Dest["S3 / MinIO Object Store"]
    end

    subgraph Backpressure ["4. Upstream Backpressure Feedback"]
        S3Dest -.->|TCP Window Full: httpRequest.write === false| NodeHttp
        NodeHttp -.->|pause| HashingTransform
        HashingTransform -.->|transform.write === false| SourceStream
        SourceStream -.->|uv_fs_read paused| DiskFile
    end

    subgraph Journal ["5. StorageJournal State Machine"]
        Step1["Step 1: StorageJournal.create<br/>status: DISPATCHED<br/>payloadSize: null, payloadHash: null"] -.->|Pre-upload| S3Dest
        Step5["Step 5: StorageJournal.updateOne<br/>status: CONFIRMED<br/>payloadSize: finalSize<br/>payloadHash: finalHash<br/>etag: remoteEtag"] <--- HashingTransform
    end
```

---

## 3. Detailed Component Specifications

### 3.1 `HashingByteCounterTransform` (`server/src/services/StorageService.js`)
- Subclasses `stream.Transform`.
- Synchronously updates SHA-256 hash using `crypto.createHash('sha256')`.
- Increments `bytesCounted`.
- Compares `bytesCounted` against `maxBytes`:
  - If exceeded, emits an error with `code: 'LIMIT_FILE_SIZE'`, `statusCode: 413`, and destroys the stream.
- Forwards chunk immediately via `callback(null, buf)`. No chunk array or buffer accumulation.
- Upon stream exhaustion, `_flush(callback)` seals `this.digestHex = this.hasher.digest('hex')`.
- Exposes `getMetadata()` returning `{ payloadSize, payloadHash }`.

### 3.2 Stream Upload Lifecycle Bridge (`executeStreamUpload`)
- Synchronously binds lifecycle events between `sourceStream`, `transform`, and S3 `PutObjectCommand`.
- Connects abort signals via linked `AbortController`.
- Ensures any error on `sourceStream` destroys `transform` and aborts S3 HTTP request.
- Ensures any error on `transform` (e.g. `LIMIT_FILE_SIZE`) destroys `sourceStream` and aborts S3 HTTP request.
- Guarantees clean cleanup of file descriptors and sockets on both success and failure.

### 3.3 S3 Provider Integration (`server/src/services/S3StorageProvider.js`)
- Accepts `Readable` streams and `stream.Transform` instances natively as `Body` in `PutObjectCommand`.
- Keeps SDK-level retries disabled (`maxAttempts: 1`), ensuring non-replayable streams are never silently retried with corrupted/exhausted streams.
- In mock mode (`this.isMock`), actively drains incoming stream payloads to EOF to simulate remote network consumption and enable transform finalization.

### 3.4 Decoupled Journaling Lifecycle (`server/src/models/storageJournal.js`)
- `StorageJournal` schema natively supports `payloadSize: null` and `payloadHash: null`.
- Step 1 (`DISPATCHED`): Inserts write-ahead journal entry with `payloadSize: null` and `payloadHash: null` when uploading from a stream where metadata is computed on-the-fly.
- Step 5 (`CONFIRMED`): Atomically updates the journal record with `status: CONFIRMED`, `etag`, `payloadSize: transform.payloadSize`, and `payloadHash: transform.payloadHash`.
- Static CAS helper `StorageJournal.confirmOperation` updated to accept optional `payloadSize` and `payloadHash` arguments.

### 3.5 Backward Compatibility
- Callers passing `Buffer` or `string` payloads continue to work seamlessly; size and hash are computed immediately before dispatch.
- `returnMetadata: true` option continues to return `{ key, payloadSize, payloadHash, etag }`.
- `copyFile` continues to receive verified `payloadSize` and `payloadHash` from `uploadFile`, preserving CopyObject provenance and `recoveryVerifier.js` Stage D inventory verification.
