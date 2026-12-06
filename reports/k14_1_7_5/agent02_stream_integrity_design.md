# Phase 2D.1K.14.1.7.5 — Single-Pass Cryptographic Stream Design & Independent Challenge Report (Agent B)

**Date:** 2026-11-25  
**Scope:** Independent Read-Only Design & Challenge Analysis  
**Runtime / SDK Verified:** Node.js `v24.10.0`, `@aws-sdk/client-s3@^3.1146.0` (no `@aws-sdk/lib-storage` installed)  
**Target Files Analyzed:**
- `server/src/controllers/responseController.js`
- `server/src/services/StorageService.js`
- `server/src/services/S3StorageProvider.js`
- `server/src/models/storageJournal.js`
- `server/src/routes/responseRoutes.js`
- `server/src/services/storageReconciliationService.js`
- `server/src/utils/recoveryVerifier.js`
- Upload & storage tests under `server/src/services/` and `server/src/controllers/`

---

## 1. Executive Summary & Architectural Verdict

The current upload pipeline breaks single-pass byte provenance in four compounding ways:
1. **Double-read + TOCTOU gap (`responseController.js:641-645`):** `computeUploadedFileMeta(item.file)` (`lines 127-168`) calls `fs.promises.readFile(file.path)` (Read #1), discards the buffer, and then `fs.createReadStream(item.file.path)` (Read #2) opens a separate descriptor whose bytes may differ from Read #1 or be swapped by path.
2. **Double full-file memory buffering (`responseController.js:139`, `StorageService.js:27-41`):** Both `computeUploadedFileMeta` (`fs.promises.readFile`) and `normalizePayload` (`chunks.push` + `Buffer.concat(chunks)`) buffer the entire payload in heap RAM before transmitting a single byte to S3.
3. **Silent error suppression & unverified metadata persistence (`responseController.js:647, 738`):** `fileStream.on('error', () => {})` swallows stream read faults, `computeUploadedFileMeta` falls back to `{ payloadSize: file.size, payloadHash: null }` on stream error (`lines 160-165`), and `Response.answers[].value.size` records pre-upload `staged.item.file.size` (`line 738`) rather than the verified byte count consumed by staging storage.
4. **Premature provenance emission (`StorageService.js:135-167, 225-242`):** `payloadSize` and `payloadHash` are recorded in `StorageJournal` (`DISPATCHED`) and `x-amz-meta-payload-hash` before S3 `PutObject` executes, while Step 5 confirmation failure is logged via `logger.warn` and swallowed (`lines 236-241`).

This design replaces `computeUploadedFileMeta` and stream buffering in `normalizePayload` with:
- A dedicated `CryptographicDigestStream` (`extends Transform`) computing SHA-256 and byte count chunk-by-chunk inline inside `_transform(...)` over the exact `Buffer` instances sent downstream to `PutObjectCommand`.
- **Single-FD disk streaming** (`fs.promises.open(path, 'r')` -> `stat()` -> `fileHandle.createReadStream()`) and **zero-copy chunked `Readable.from` streaming** (`Buffer.subarray`) for buffer-backed payloads (`item.file.buffer`).
- **Dual-gated provenance finalization**: SHA-256 digest is finalized in `_flush()`, kept private in `#stagedProvenance`, wiped on any error or premature close (including post-`_flush` / pre-`readableEnded` aborts verified in Node `v24.10.0`), and released ONLY by `consumeVerifiedProvenance({ uploadSucceeded: true })` after `s3Provider.uploadFile` completes AND `readableEnded === true` AND `payloadSize === declaredContentLength`.
- Explicit AWS SDK v3 `@aws-sdk/client-s3@3.1146.0` integration avoiding the `aws-chunked` missing-`Content-Length` trap, `readableStreamHasher` flowing-stream crash, and `S3StorageProvider.isMock` premature stream destruction.

---

## 2. Current Pipeline Defects & Observed Code Evidence

| Defect | Exact Location | Observed Behavior | Security / Integrity Impact |
| :--- | :--- | :--- | :--- |
| Path-based Read #1 + heap buffer | `responseController.js:137-144` | `fs.promises.readFile(file.path)` reads whole file to `Buffer`, hashes it, discards `Buffer` | Full-file OOM pressure; hash reflects T0, not T1 upload |
| Fallback silently downgrades hash to `null` | `responseController.js:145-166` | On stream `'error'`, resolves `{ payloadSize: file.size, payloadHash: null }` | Allows corrupted/unreadable files to produce non-throwing metadata |
| Path-based Read #2 | `responseController.js:643-645` | `fs.createReadStream(item.file.path)` opens second fd after `computeUploadedFileMeta` | File mutation/truncation between Read #1 and Read #2 creates mismatched `StorageJournal.payloadHash` |
| Stream error swallowed | `responseController.js:646-648` | `fileStream.on('error', () => {})` suppresses async read errors | Corrupt/partial streams or vanished temp files fail silently or hang until timeout |
| Second heap buffering | `StorageService.js:27-41` | `normalizePayload` drains stream with `for await` and runs `Buffer.concat(chunks)` | Defeats streaming completely; allocates entire payload in V8 heap |
| Premature `DISPATCHED` & S3 header provenance | `StorageService.js:147-166` | Writes `payloadSize`/`payloadHash` into `DISPATCHED` journal & `PutObject` metadata pre-upload | Requires pre-reading entire stream; leaves declared provenance on unconfirmed ops |
| Swallowed journal confirm error | `StorageService.js:225-242` | `StorageJournal.updateOne` catch block only runs `logger.warn(...)` | Leaves `StorageJournal` in `DISPATCHED` after `uploadFile` returns success |
| `Response` stores unverified Multer size | `responseController.js:738` | `size: staged.item.file.size` persisted instead of uploaded byte count | `Response` metadata can diverge from actual stored S3 object size |
| Mock mode destroys stream unconsumed | `S3StorageProvider.js:128-130` | `if (this.isMock)` runs `fileBuffer.destroy()` without reading | Prematurely aborts single-pass `Transform` in dev/test mock mode |

---

## 3. Hidden Runtime & AWS SDK v3 Traps (Verified Against `node_modules`)

An independent trace of `@aws-sdk/client-s3@3.1146.0` and Node `v24.10.0` surfaced four critical constraints that break naive `PassThrough`/`Transform` designs:

### Trap A: `Transform` Streams Fail `calculateBodyLength` and Break `aws-chunked` Without Explicit `ContentLength`
In `server/node_modules/@smithy/core/dist-es/submodules/serde/util-body-length/calculateBodyLength.js:2-27`:
- `calculateBodyLength(body)` only handles `string`, `.byteLength`, `.size`, `.start`/`.end`, or `body instanceof fs.ReadStream`.
- For any `Transform` or `PassThrough` stream without `.byteLength`/`.size`, `calculateBodyLength` throws `Body Length computation failed`, which `contentLengthMiddleware.js:21` catches and ignores (`request.headers["content-length"]` stays `undefined`).
- Next, `flexibleChecksumsMiddleware` (`server/node_modules/@aws-sdk/checksums/dist-cjs/submodules/flexible-checksums/index.js:167-224`) defaults to `CRC32` (`WHEN_SUPPORTED`) and sees `isStreaming(requestBody) === true`. It wraps the stream with `getAwsChunkedEncodingStream(...)`, sets `"x-amz-decoded-content-length": headers["content-length"]` (**`undefined`**!), deletes `"content-length"`, and `checkContentLengthHeader` warns about an unknown-length stream (`check-content-length-header.js:9-10`). S3/MinIO rejects `PutObject` requests missing a valid decoded/content length.
- **Required Fix:** Resolve `declaredContentLength` via `fstat` (disk) or `buffer.length` (buffer) BEFORE upload and explicitly pass `ContentLength` on `PutObjectCommand` (`PutObjectRequest$` binds `ContentLength` -> `"content-length"`, verified at `schemas_0.js:2602-2603`), then **assert `observedBytes === declaredContentLength` at stream completion**.

### Trap B: Attaching `'data'` Listeners (`PassThrough.on('data', ...)`) Crashes `readableStreamHasher`
In `server/node_modules/@smithy/core/dist-es/submodules/checksum/hash-stream-node/readableStreamHasher.js:2-5`:
```js
if (readableStream.readableFlowing !== null) {
  throw new Error("Unable to calculate hash for flowing readable stream");
}
```
`getAwsChunkedEncodingStream` invokes `streamHasher(checksumAlgorithmFn, readable)` inside `flexibleChecksumsMiddleware`. If a naive implementation uses a `PassThrough` and attaches `passThrough.on('data', chunk => hash.update(chunk))`, Node sets `passThrough.readableFlowing = true` before `S3Client.send` executes, causing `PutObjectCommand` to immediately throw `"Unable to calculate hash for flowing readable stream"`.
- **Why `Transform` solves this cleanly:** Implementing hash/byte counting inside `Transform._transform(chunk, encoding, callback)` leaves the readable side paused (`readableFlowing === null`) until `S3Client` consumes it. Verified empirically on Node `v24.10.0`: after `sourceStream.pipe(digestTransform)`, `digestTransform.readableFlowing === null`.

### Trap C: Post-`_flush` / Pre-`readableEnded` Consumer Abort (`autoDestroy` Subtlety)
In Node `v24.10.0`, `Transform` has `autoDestroy: true` by default and buffers up to `readableHighWaterMark` bytes after `_transform`. Empirical testing on Node `v24.10.0` confirmed:
- On **normal 0-byte or N-byte completion**: `_flush()` runs -> consumer drains to EOF -> `readableEnded === true` -> Node calls `_destroy(null, cb)`.
- On **early consumer abort after `_flush`**: if the upstream source finished pushing a small chunk into `Transform`'s readable buffer (`_flush()` already ran!) and the downstream consumer calls `digestStream.destroy()` (without an `Error` argument) before reading EOF, `_destroy(err, cb)` runs with `err === null`, `_flushed === true`, AND **`readableEnded === false`**!
- **Required Fix:** Treat completion as valid **ONLY** when `!err && this.#flushed && this.readableEnded && !this.#failed`. Inside `_destroy(err, cb)`, if `err || !this.#flushed || !this.readableEnded`, unconditionally wipe `#hash` and `#stagedProvenance`.

### Trap D: Single-Pass Streams Cannot Replay on `S3_MAX_ATTEMPTS > 1`
In `server/node_modules/@smithy/core/dist-es/submodules/retry/middleware-retry/retryMiddleware.js:37-40`, `isRetryStrategyV2` catches `if (isRequest && isStreamingPayload(request))` and refuses retries (`"An error was encountered in a non-retryable streaming request."`). `S3StorageProvider.js:79` defaults `maxAttempts` to `1`. However, if an operator sets `S3_MAX_ATTEMPTS=3` or uses a non-v2 retry strategy, retrying a non-rewindable single-pass stream cannot safely replay already-consumed bytes. `S3StorageProvider.uploadFile` should verify `stream` is fresh/unstarted before calling `client.send` and fail closed on any stream replay attempt.

---

## 4. Exact Code Design: `CryptographicDigestStream` & Stream Factories

Create a focused module `server/src/utils/cryptographicStream.js` (also re-exporting `CryptographicDigestStream` from `StorageService.js` if convenient for unit tests).

```js
// server/src/utils/cryptographicStream.js
import crypto from 'crypto';
import fs from 'fs';
import { Readable, Transform } from 'stream';

export const DEFAULT_STREAM_HIGH_WATER_MARK = 64 * 1024; // 64 KiB bounded memory

export class StreamIntegrityError extends Error {
  constructor(message, code = 'STREAM_INTEGRITY_ERROR', cause = null) {
    super(message, cause ? { cause } : undefined);
    this.name = 'StreamIntegrityError';
    this.code = code;
  }
}

/**
 * Single-pass Transform stream that computes incremental SHA-256 and exact byte count
 * over the exact chunk buffers transmitted downstream to the upload consumer.
 *
 * Security invariants:
 * - Zero full-payload buffering (operates strictly chunk-by-chunk at bounded highWaterMark).
 * - Leaves readableFlowing === null until consumed by S3Client / downstream sink.
 * - Provenance metadata is kept private and inaccessible until BOTH stream EOF completion
 *   (flush + readableEnded) AND external uploadSucceeded verification are confirmed.
 * - Any error, premature close, size drift, or post-flush unconsumed destroy wipes provenance.
 */
export class CryptographicDigestStream extends Transform {
  #hash;
  #byteCount = 0;
  #expectedSize;
  #maxBytes;
  #flushed = false;
  #failed = false;
  #error = null;
  #stagedProvenance = null;
  #provenanceConsumed = false;
  #onCleanup;

  /**
   * @param {object} [options]
   * @param {number} [options.expectedSize] - Exact expected byte count (e.g. fstat.size or buffer.length)
   * @param {number} [options.maxBytes] - Upper byte ceiling before hard abort
   * @param {number} [options.highWaterMark=65536]
   * @param {(err: Error|null) => void} [options.onCleanup] - Teardown hook to destroy upstream source/fd
   */
  constructor(options = {}) {
    const highWaterMark = options.highWaterMark ?? DEFAULT_STREAM_HIGH_WATER_MARK;
    super({
      readableHighWaterMark: highWaterMark,
      writableHighWaterMark: highWaterMark,
      autoDestroy: true
    });

    if (options.expectedSize !== undefined) {
      if (!Number.isSafeInteger(options.expectedSize) || options.expectedSize < 0) {
        throw new TypeError(`Invalid expectedSize: ${options.expectedSize}`);
      }
    }
    if (options.maxBytes !== undefined) {
      if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes < 0) {
        throw new TypeError(`Invalid maxBytes: ${options.maxBytes}`);
      }
    }

    this.#hash = crypto.createHash('sha256');
    this.#expectedSize = options.expectedSize;
    this.#maxBytes = options.maxBytes ?? options.expectedSize;
    this.#onCleanup = typeof options.onCleanup === 'function' ? options.onCleanup : null;
  }

  get expectedSize() {
    return this.#expectedSize;
  }

  get isFailed() {
    return this.#failed;
  }

  get failureReason() {
    return this.#error;
  }

  /**
   * True only when upstream flushed without error, downstream consumed all bytes through EOF,
   * and no error/destruction invalidated the digest.
   */
  get isCompletedCleanly() {
    return (
      !this.#failed &&
      this.#error === null &&
      this.#flushed === true &&
      this.readableEnded === true &&
      this.#stagedProvenance !== null
    );
  }

  #invalidate(err) {
    if (!this.#failed) {
      this.#failed = true;
      this.#error =
        err instanceof Error
          ? err
          : new StreamIntegrityError(String(err || 'Stream aborted before completion'));
    }
    this.#hash = null;
    this.#stagedProvenance = null;
  }

  _transform(chunk, encoding, callback) {
    if (this.#failed || !this.#hash) {
      callback(this.#error || new StreamIntegrityError('Digest stream already invalidated'));
      return;
    }

    let buf;
    try {
      if (Buffer.isBuffer(chunk)) {
        buf = chunk;
      } else if (typeof chunk === 'string') {
        buf = Buffer.from(chunk, encoding === 'buffer' ? 'utf8' : encoding);
      } else if (ArrayBuffer.isView(chunk)) {
        // Zero-copy Buffer view over TypedArray / DataView slice
        buf = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      } else {
        throw new TypeError(
          'CryptographicDigestStream requires Buffer, TypedArray, or string chunks'
        );
      }
    } catch (normErr) {
      this.#invalidate(normErr);
      callback(normErr);
      return;
    }

    const nextByteCount = this.#byteCount + buf.byteLength;
    if (this.#maxBytes !== undefined && nextByteCount > this.#maxBytes) {
      const sizeErr = new StreamIntegrityError(
        `Stream byte count (${nextByteCount}) exceeded declared limit (${this.#maxBytes})`,
        'STREAM_SIZE_EXCEEDED'
      );
      this.#invalidate(sizeErr);
      callback(sizeErr);
      return;
    }

    this.#hash.update(buf);
    this.#byteCount = nextByteCount;

    // Pass exact Buffer chunk forward to downstream upload consumer without intermediate buffering
    callback(null, buf);
  }

  _flush(callback) {
    if (this.#failed || this.destroyed || !this.#hash) {
      callback(this.#error || new StreamIntegrityError('Cannot finalize invalidated stream'));
      return;
    }

    if (this.#expectedSize !== undefined && this.#byteCount !== this.#expectedSize) {
      const mismatchErr = new StreamIntegrityError(
        `Stream byte count mismatch at EOF: expected ${this.#expectedSize}, observed ${this.#byteCount}`,
        'STREAM_SIZE_MISMATCH'
      );
      this.#invalidate(mismatchErr);
      callback(mismatchErr);
      return;
    }

    const payloadHash = this.#hash.digest('hex');
    this.#hash = null; // Prevent accidental reuse
    this.#flushed = true;
    // Hold privately: still NOT valid provenance until readableEnded === true AND uploadSucceeded === true
    this.#stagedProvenance = Object.freeze({
      payloadSize: this.#byteCount,
      payloadHash
    });

    callback();
  }

  _destroy(err, callback) {
    const endedCleanly = !err && this.#flushed && this.readableEnded && !this.#failed;
    if (!endedCleanly) {
      this.#invalidate(
        err ||
          new StreamIntegrityError(
            'Stream destroyed before downstream consumer finished reading EOF',
            'STREAM_PREMATURE_CLOSE'
          )
      );
    }

    if (this.#onCleanup) {
      try {
        this.#onCleanup(this.#error || err || null);
      } catch {
        // Never mask original stream error during cleanup
      }
      this.#onCleanup = null;
    }

    callback(err);
  }

  /**
   * Release verified cryptographic provenance ONLY after BOTH:
   * 1. Stream flushed and readable consumer reached EOF without error/abort.
   * 2. Remote staging upload succeeded (uploadSucceeded: true).
   *
   * @param {{ uploadSucceeded: boolean }} proof
   * @returns {{ payloadSize: number, payloadHash: string }}
   */
  consumeVerifiedProvenance(proof) {
    if (!proof || proof.uploadSucceeded !== true) {
      throw new StreamIntegrityError(
        'Upload provenance cannot be accessed before upload completion is established',
        'PROVENANCE_NOT_COMMITTED'
      );
    }
    if (this.#failed || this.#error) {
      throw new StreamIntegrityError(
        `Upload provenance unavailable due to stream failure: ${this.#error?.message || 'unknown error'}`,
        'PROVENANCE_STREAM_FAILED',
        this.#error
      );
    }
    if (!this.#flushed || !this.readableEnded || !this.#stagedProvenance) {
      throw new StreamIntegrityError(
        `Upload provenance unavailable: stream incomplete (flushed=${this.#flushed}, readableEnded=${this.readableEnded})`,
        'PROVENANCE_STREAM_INCOMPLETE'
      );
    }
    if (this.#provenanceConsumed) {
      throw new StreamIntegrityError(
        'Upload provenance has already been consumed for this single-pass stream',
        'PROVENANCE_ALREADY_CONSUMED'
      );
    }

    this.#provenanceConsumed = true;
    return this.#stagedProvenance;
  }
}

/**
 * Bind an arbitrary source Readable stream to a CryptographicDigestStream with bidirectional
 * error propagation and premature close teardown (unlike bare source.pipe(dest)).
 */
export const attachSinglePassDigestStream = (sourceStream, options = {}) => {
  if (!sourceStream || typeof sourceStream.pipe !== 'function') {
    throw new TypeError('Expected a Readable sourceStream');
  }
  if (sourceStream.readableFlowing !== null && sourceStream.readableFlowing !== false) {
    throw new StreamIntegrityError(
      'Cannot attach single-pass digest stream to an already-flowing source stream',
      'SOURCE_STREAM_ALREADY_FLOWING'
    );
  }

  let closedByTeardown = false;
  const cleanupUpstream = (err) => {
    if (closedByTeardown) return;
    closedByTeardown = true;
    if (!sourceStream.destroyed) {
      sourceStream.destroy(err || undefined);
    }
    if (typeof options.onExtraCleanup === 'function') {
      options.onExtraCleanup(err || null);
    }
  };

  const digestStream = new CryptographicDigestStream({
    expectedSize: options.expectedSize,
    maxBytes: options.maxBytes,
    highWaterMark: options.highWaterMark,
    onCleanup: cleanupUpstream
  });

  const onSourceError = (err) => {
    digestStream.destroy(err);
  };

  const onSourceClose = () => {
    // If underlying source closed before emitting complete EOF, abort digestStream immediately
    if (!sourceStream.readableEnded && !digestStream.destroyed) {
      digestStream.destroy(
        new StreamIntegrityError(
          'Source stream closed prematurely before reaching EOF',
          'SOURCE_PREMATURE_CLOSE'
        )
      );
    }
  };

  sourceStream.on('error', onSourceError);
  sourceStream.on('close', onSourceClose);
  sourceStream.pipe(digestStream);

  return digestStream;
};

/**
 * Single-FD disk-backed stream factory.
 * Eliminates path-level symlink/swap TOCTOU between stat and ReadStream open,
 * enforces non-directory regular file verification, and avoids double-reading or buffering.
 *
 * @param {string} filePath
 * @returns {Promise<{ stream: CryptographicDigestStream, contentLength: number, close: () => Promise<void> }>}
 */
export const openSinglePassFileDigestStream = async (filePath) => {
  if (typeof filePath !== 'string' || !filePath) {
    throw new StreamIntegrityError('Missing temp file path for upload', 'INVALID_FILE_PATH');
  }

  const fileHandle = await fs.promises.open(filePath, 'r');
  let readStream = null;
  let digestStream = null;

  try {
    const stat = await fileHandle.stat();
    if (!stat.isFile()) {
      throw new StreamIntegrityError(
        `Upload target is not a regular file: ${filePath}`,
        'INVALID_FILE_TYPE'
      );
    }

    const contentLength = stat.size;
    readStream = fileHandle.createReadStream({
      autoClose: true,
      highWaterMark: DEFAULT_STREAM_HIGH_WATER_MARK
    });

    digestStream = attachSinglePassDigestStream(readStream, {
      expectedSize: contentLength,
      maxBytes: contentLength,
      highWaterMark: DEFAULT_STREAM_HIGH_WATER_MARK,
      onExtraCleanup: () => {
        fileHandle.close().catch(() => {});
      }
    });

    const close = async () => {
      if (digestStream && !digestStream.destroyed) {
        digestStream.destroy();
      }
      if (readStream && !readStream.destroyed) {
        readStream.destroy();
      }
      await fileHandle.close().catch(() => {});
    };

    return { stream: digestStream, contentLength, close };
  } catch (err) {
    if (digestStream && !digestStream.destroyed) {
      digestStream.destroy(err);
    }
    if (readStream && !readStream.destroyed) {
      readStream.destroy(err);
    }
    await fileHandle.close().catch(() => {});
    throw err;
  }
};

/**
 * Zero-copy chunked stream factory for Buffer-backed payloads (e.g. item.file.buffer).
 * Uses Buffer.subarray() slices inside Readable.from({ objectMode: false }) so buffer-backed
 * controller uploads traverse the exact same single-pass CryptographicDigestStream pipeline.
 *
 * @param {Buffer} buffer
 * @param {number} [chunkSize=65536]
 * @returns {{ stream: CryptographicDigestStream, contentLength: number, close: () => Promise<void> }}
 */
export const createSinglePassBufferDigestStream = (
  buffer,
  chunkSize = DEFAULT_STREAM_HIGH_WATER_MARK
) => {
  if (!Buffer.isBuffer(buffer)) {
    throw new TypeError('Expected Buffer for createSinglePassBufferDigestStream');
  }

  function* yieldSubarrays() {
    for (let offset = 0; offset < buffer.length; offset += chunkSize) {
      yield buffer.subarray(offset, offset + chunkSize);
    }
  }

  const source = Readable.from(yieldSubarrays(), {
    objectMode: false,
    highWaterMark: chunkSize
  });

  const digestStream = attachSinglePassDigestStream(source, {
    expectedSize: buffer.length,
    maxBytes: buffer.length,
    highWaterMark: chunkSize
  });

  return {
    stream: digestStream,
    contentLength: buffer.length,
    close: async () => {
      if (!digestStream.destroyed) {
        digestStream.destroy();
      }
      if (!source.destroyed) {
        source.destroy();
      }
    }
  };
};
```

### Why `#provenanceConsumed` & Private Fields Matter
1. Callers cannot accidentally read `.payloadHash` or `.byteCount` mid-stream or on error — those properties do not exist on `CryptographicDigestStream`.
2. Even if `_flush()` executes while the final chunk sits in `Transform`'s internal readable buffer, `consumeVerifiedProvenance({ uploadSucceeded: true })` throws unless `this.readableEnded === true` AND `this.#failed === false` AND `uploadSucceeded === true`.
3. `Buffer.subarray()` in `createSinglePassBufferDigestStream` performs zero copies of `item.file.buffer`.

---

## 5. Integration Across `S3StorageProvider`, `StorageService`, and `responseController.js`

### 5.1 `S3StorageProvider.js` Changes (`lines 124-159`)

Two surgical fixes make `S3StorageProvider.uploadFile` stream-safe in both live S3/MinIO and `isMock` test environments:

1. **Pass explicit `ContentLength` to `PutObjectCommand`** when provided (`options.contentLength`), preventing Trap A (`x-amz-decoded-content-length: undefined`).
2. **Drain streams in `isMock` mode instead of calling `fileBuffer.destroy()`** (`lines 128-130`): calling `.destroy()` without draining breaks single-pass digest completion in every unit/controller test running with `isMock === true`. Draining chunk-by-chunk with `for await` respects `abortSignal` and allocates zero accumulation buffers.
3. **Disallow stream retries if consumed** / guard pre-aborted signals.

```js
// server/src/services/S3StorageProvider.js (uploadFile)
async uploadFile(fileBuffer, path, mimeType, options = {}) {
  const timeoutMs = options.timeoutMs || S3_DEFAULT_TIMEOUTS.UPLOAD_TIMEOUT_MS;
  const parentSignal = options.abortSignal || options.signal;

  if (!this.client) {
    if (this.isMock) {
      logger.debug('storage.s3_mock_upload', { path, mimeType });
      const { signal, cleanup } = createTimeoutSignal(timeoutMs, parentSignal);
      try {
        if (fileBuffer && typeof fileBuffer.pipe === 'function') {
          if (signal.aborted) {
            const abortErr = signal.reason || new Error('Upload aborted');
            fileBuffer.destroy(abortErr);
            throw abortErr;
          }
          const onAbort = () => {
            if (!fileBuffer.destroyed) {
              fileBuffer.destroy(signal.reason || new Error('Upload aborted'));
            }
          };
          signal.addEventListener('abort', onAbort, { once: true });
          try {
            // Drain single-pass stream chunk-by-chunk without buffering so Transform completes EOF cleanly
            for await (const _chunk of fileBuffer) {
              if (signal.aborted) {
                throw signal.reason || new Error('Upload aborted');
              }
            }
          } finally {
            signal.removeEventListener('abort', onAbort);
          }
        }
      } finally {
        cleanup();
      }
      const mockEtag = '"mock-etag-' + Date.now() + '"';
      return options.returnMetadata
        ? { key: path, etag: mockEtag }
        : `mock-s3-url/${path}`;
    }
    throw this.initError || new Error('S3 storage client is not configured');
  }

  const { signal, cleanup } = createTimeoutSignal(timeoutMs, parentSignal);

  try {
    const commandInput = {
      Bucket: this.bucket,
      Key: path,
      Body: fileBuffer,
      ContentType: mimeType,
      ...(Number.isSafeInteger(options.contentLength) && options.contentLength >= 0
        ? { ContentLength: options.contentLength }
        : {}),
      ...(options.metadata ? { Metadata: options.metadata } : {})
    };

    const command = new PutObjectCommand(commandInput);
    const response = await this.client.send(command, { abortSignal: signal });
    return options.returnMetadata
      ? { key: path, etag: response?.ETag }
      : path;
  } finally {
    cleanup();
  }
}
```

> **Note on `isMock` return semantics (`StorageService.test.js:279-284`):** Notice `StorageService.test.js:284` calls `provider.uploadFile(Buffer.from('data'), 'test.pdf', 'application/pdf')` (without `options.returnMetadata`) and expects `'mock-s3-url/test.pdf'`. Passing a `Buffer` skips the stream `for await` block and returns `'mock-s3-url/test.pdf'` unchanged.

---

### 5.2 `StorageService.js` Integration (`uploadFile` & `copyFile`)

#### Design Requirements Satisfied:
- Eliminates stream buffering in `normalizePayload` (`lines 27-42`).
- Preserves **default `Promise<string>` return** for existing callers (`StorageService.test.js`, `storageJournalIntegration.test.js`, `remoteRaceFaultInjection.test.js`) while adding opt-in **`options.returnMetadata === true`** returning `{ key, etag, payloadSize, payloadHash }` (matching `s3Provider` conventions).
- Preserves **raw `Buffer` pass-through** to `s3Provider.uploadFile` when a direct caller passes a `Buffer` (preserving `StorageService.test.js:25-30` assertion `expect(spy).toHaveBeenCalledWith(expect.any(Buffer), 'test/path', 'text/plain', expect.any(Object))`).
- Records `StorageJournal` (`DISPATCHED`) with `payloadSize: null, payloadHash: null` for streams (Requirement 6: provenance unavailable until completion!), and persists `payloadSize` + `payloadHash` atomically into `StorageJournal` (`CONFIRMED`) **only after** `s3Provider.uploadFile`, `consumeVerifiedProvenance({ uploadSucceeded: true })`, declared-size check, and optional `verifyObject` (`HeadObject`) succeed!
- Fixes the `StorageService.js:236-241` asymmetry where `uploadFile` swallowed journal `CONFIRMED` errors while `copyFile` (`line 339`) threw: `uploadFile` verifies `matchedCount > 0` and fails closed (or transitions/alerts cleanly) if journal confirmation fails.

```js
// server/src/services/StorageService.js
import fs from 'fs';
import { fstatSync, lstatSync } from 'fs';
import {
  CryptographicDigestStream,
  StreamIntegrityError,
  attachSinglePassDigestStream
} from '../utils/cryptographicStream.js';

const inferKnownLength = (payload, options = {}) => {
  if (Number.isSafeInteger(options.contentLength) && options.contentLength >= 0) {
    return options.contentLength;
  }
  if (Buffer.isBuffer(payload)) {
    return payload.length;
  }
  if (typeof payload === 'string') {
    return Buffer.byteLength(payload, 'utf8');
  }
  if (payload && typeof payload.byteLength === 'number') {
    return payload.byteLength;
  }
  if (payload && typeof payload.size === 'number') {
    return payload.size;
  }
  if (payload && typeof payload.start === 'number' && typeof payload.end === 'number') {
    return payload.end + 1 - payload.start;
  }
  if (payload instanceof fs.ReadStream) {
    if (typeof payload.fd === 'number') {
      return fstatSync(payload.fd).size;
    }
    if (payload.path != null) {
      return lstatSync(payload.path).size;
    }
  }
  return undefined;
};

// Inside StorageService.uploadFile(filePayload, path, mimeType, options = {})
async uploadFile(filePayload, path, mimeType, options = {}) {
  await assertStorageMutationAllowed(options);
  return trackStorageOperation(
    async () => {
      const operationId = options.operationId || crypto.randomUUID();
      const shouldJournal = options.journal !== false && isJournalingActive();
      const bucket = resolveBucketName();

      let transportBody;
      let digestStream = null;
      let bufferForDirectUpload = null;
      let declaredContentLength = inferKnownLength(filePayload, options);

      if (filePayload instanceof CryptographicDigestStream) {
        digestStream = filePayload;
        transportBody = filePayload;
        if (declaredContentLength === undefined) {
          declaredContentLength = filePayload.expectedSize;
        }
      } else if (filePayload && typeof filePayload.pipe === 'function') {
        if (
          declaredContentLength === undefined &&
          !s3Provider.isMock &&
          s3Provider.client
        ) {
          throw new StreamIntegrityError(
            'ContentLength is required for non-ReadStream Readable uploads (streaming multipart via @aws-sdk/lib-storage is not installed)',
            'CONTENT_LENGTH_REQUIRED'
          );
        }
        digestStream = attachSinglePassDigestStream(filePayload, {
          expectedSize: declaredContentLength,
          maxBytes: declaredContentLength
        });
        transportBody = digestStream;
      } else if (Buffer.isBuffer(filePayload)) {
        bufferForDirectUpload = filePayload;
        transportBody = filePayload;
        declaredContentLength = filePayload.length;
      } else if (typeof filePayload === 'string') {
        bufferForDirectUpload = Buffer.from(filePayload, 'utf8');
        transportBody = bufferForDirectUpload;
        declaredContentLength = bufferForDirectUpload.length;
      } else {
        throw new TypeError('Invalid file payload: Expected Buffer, Stream, or String');
      }

      if (shouldJournal) {
        // Step 1: Write-ahead DISPATCHED record WITHOUT premature/unverified provenance for streams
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
              payloadSize: null,
              payloadHash: null,
              mimeType,
              quarantinedUntil: null
            }
          ],
          { session: null }
        );
      }

      const s3Metadata = {
        'operation-id': operationId,
        ...(options.metadata || {})
      };

      let s3Result;
      try {
        // Step 2: Dispatch single-pass PUT (no retry replay on stream)
        s3Result = await s3Provider.uploadFile(transportBody, path, mimeType, {
          ...options,
          ...(declaredContentLength !== undefined ? { contentLength: declaredContentLength } : {}),
          metadata: s3Metadata,
          returnMetadata: true
        });

        // Step 3: Finalize and verify provenance ONLY after upload transport resolved cleanly
        let provenance;
        if (digestStream) {
          provenance = digestStream.consumeVerifiedProvenance({ uploadSucceeded: true });
        } else {
          // Single synchronous hash computed post-upload for immutable direct Buffer caller path
          provenance = {
            payloadSize: bufferForDirectUpload.length,
            payloadHash: crypto.createHash('sha256').update(bufferForDirectUpload).digest('hex')
          };
        }

        if (
          declaredContentLength !== undefined &&
          provenance.payloadSize !== declaredContentLength
        ) {
          throw new StreamIntegrityError(
            `Uploaded byte count mismatch: expected ${declaredContentLength}, observed ${provenance.payloadSize}`,
            'UPLOAD_SIZE_MISMATCH'
          );
        }

        const etag = typeof s3Result === 'object' && s3Result !== null ? s3Result.etag : null;
        const returnKey =
          typeof s3Result === 'object' && s3Result !== null ? s3Result.key : s3Result || path;

        // Step 4: Optional post-write remote verification against verified provenance
        if (options.verifyObject) {
          const head = await s3Provider.headObject(path, {
            timeoutMs: options.timeoutMs,
            signal: options.signal || options.abortSignal
          });
          if (!head || head.contentLength !== provenance.payloadSize) {
            throw new StreamIntegrityError(
              `Object size verification failed: expected ${provenance.payloadSize}, got ${head?.contentLength}`,
              'VERIFY_OBJECT_SIZE_MISMATCH'
            );
          }
        }

        // Step 5: Persist confirmed provenance into StorageJournal ONLY upon verified completion
        if (shouldJournal) {
          const confRes = await StorageJournal.updateOne(
            { operationId, status: STORAGE_JOURNAL_STATUS.DISPATCHED },
            {
              $set: {
                status: STORAGE_JOURNAL_STATUS.CONFIRMED,
                etag: etag || null,
                payloadSize: provenance.payloadSize,
                payloadHash: provenance.payloadHash
              }
            }
          );
          if (confRes.matchedCount === 0) {
            throw new Error(`StorageJournal operation ${operationId} not found or already transitioned`);
          }
        }

        return options.returnMetadata
          ? {
              key: returnKey,
              etag: etag || null,
              payloadSize: provenance.payloadSize,
              payloadHash: provenance.payloadHash
            }
          : returnKey;
      } catch (err) {
        if (digestStream && !digestStream.destroyed) {
          digestStream.destroy(err);
        }

        if (shouldJournal) {
          const quarantineMs = options.quarantineMs || 40000;
          const quarantinedUntil = new Date(Date.now() + quarantineMs);
          try {
            await StorageJournal.updateOne(
              { operationId },
              {
                $set: {
                  status: STORAGE_JOURNAL_STATUS.AMBIGUOUS,
                  payloadSize: null,
                  payloadHash: null,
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
    },
    { name: 'StorageService.uploadFile', destinationKey: path }
  );
}
```

#### `StorageService.copyFile` Provenance Forwarding (`StorageService.js:253-347`):
In `StorageService.copyFile`, verified `options.payloadSize` and `options.payloadHash` are already written to the `COPY_OBJECT` `StorageJournal` (`lines 260-273`), but were NOT forwarded to `s3Provider.copyFile` in `options.metadata`. Update `StorageService.copyFile` so `CopyObjectCommand` stamps the canonical object in S3/MinIO via `MetadataDirective: 'REPLACE'` (`S3StorageProvider.js:743`):
```js
const copyMetadata = {
  'operation-id': operationId,
  ...(payloadHash ? { 'payload-hash': payloadHash } : {}),
  ...(options.metadata || {})
};

s3Result = await s3Provider.copyFile(sourceKey, destinationKey, {
  ...options,
  metadata: copyMetadata,
  returnMetadata: true
});
```

---

### 5.3 `responseController.js` Changes & `CopyObject` Provenance Flow

1. **Remove `computeUploadedFileMeta` (`lines 127-174`) completely** — zero `fs.promises.readFile`, zero pre-upload ReadStream, zero `{ payloadHash: null }` fallback.
2. **Replace staging loop (`lines 631-685`):**
   - Call `SubmissionReservationManager.recordStagedKey` **before** opening the file handle/stream so lease revocation fails early without leaking an opened descriptor.
   - Open disk-backed payload via `openSinglePassFileDigestStream(item.file.path)` (or buffer-backed payload via `createSinglePassBufferDigestStream(item.file.buffer)`).
   - Verify Multer size consistency (`typeof item.file.size === 'number' && declaredLength !== item.file.size` fails closed before upload if the local temp file changed between Multer write and upload open).
   - Call `storageService.uploadFile(singlePass.stream, stagingKey, item.canonicalMime, { ..., contentLength: singlePass.contentLength, returnMetadata: true })`.
   - Destroy stream & close handle unconditionally inside `finally { await singlePass?.close(); }`.
   - Assert `uploadMeta` returns valid finite `payloadSize >= 0` and 64-hex `payloadHash` before appending to `stagedFiles`.
3. **Pass verified provenance to `copyFile` and `Response.answers` (`lines 711-740`):**
   - `storageService.copyFile(...)` continues receiving `payloadSize: staged.payloadSize` and `payloadHash: staged.payloadHash` (now genuinely computed from the exact staging upload bytes!).
   - Persist `size: staged.payloadSize` (NOT `staged.item.file.size`) in `validAnswersToSave` (`line 738`).

```js
// server/src/controllers/responseController.js (staging & promotion replacement)
const SHA256_HEX_RE = /^[a-f0-9]{64}$/i;

for (const item of filesToUpload) {
  if (uploadAbortController.signal.aborted) {
    const abortErr = new Error('Form is currently being deleted');
    abortErr.statusCode = 409;
    throw abortErr;
  }

  const stagingKey = `staging/forms/${form._id}/${leaseId}/${item.fileId}.${item.safeExt}`;
  const finalKey = item.key || `forms/${form._id}/responses/${item.fileId}.${item.safeExt}`;

  uploadedKeys.push(stagingKey);
  const stagedRecorded = await SubmissionReservationManager.recordStagedKey(
    leaseId,
    fenceToken,
    stagingKey
  );
  if (!stagedRecorded) {
    const conflictErr = new Error('Form is currently being deleted');
    conflictErr.statusCode = 409;
    throw conflictErr;
  }

  let singlePass = null;
  let uploadMeta = null;
  try {
    if (item.file.path) {
      singlePass = await openSinglePassFileDigestStream(item.file.path);
    } else if (Buffer.isBuffer(item.file.buffer)) {
      singlePass = createSinglePassBufferDigestStream(item.file.buffer);
    } else {
      throw new Error('Uploaded file has neither disk path nor buffer payload');
    }

    if (
      typeof item.file.size === 'number' &&
      singlePass.contentLength !== item.file.size
    ) {
      throw new Error(
        `Temp file size drift before upload: expected ${item.file.size}, found ${singlePass.contentLength}`
      );
    }

    uploadMeta = await storageService.uploadFile(
      singlePass.stream,
      stagingKey,
      item.canonicalMime,
      {
        formId: form._id,
        reservationLeaseId: leaseId,
        contentLength: singlePass.contentLength,
        abortSignal: uploadAbortController.signal,
        verifyObject: true,
        returnMetadata: true
      }
    );
  } finally {
    if (singlePass) {
      await singlePass.close();
    }
  }

  // Fail closed: metadata must be cryptographically finalized by completed upload
  if (
    !uploadMeta ||
    typeof uploadMeta !== 'object' ||
    !Number.isSafeInteger(uploadMeta.payloadSize) ||
    uploadMeta.payloadSize < 0 ||
    typeof uploadMeta.payloadHash !== 'string' ||
    !SHA256_HEX_RE.test(uploadMeta.payloadHash)
  ) {
    throw new Error('Staging upload completed without verified cryptographic provenance');
  }

  // Assert lease validity immediately after upload completes
  const postUploadValid = await SubmissionReservationManager.renew(
    leaseId,
    fenceToken,
    req.params.formId
  );
  if (!postUploadValid || uploadAbortController.signal.aborted) {
    const conflictErr = new Error('Form is currently being deleted');
    conflictErr.statusCode = 409;
    throw conflictErr;
  }

  stagedFiles.push({
    item,
    stagingKey,
    finalKey,
    stagingEtag: uploadMeta.etag || null,
    payloadSize: uploadMeta.payloadSize,
    payloadHash: uploadMeta.payloadHash
  });
}

// ... inside promotion loop (lines 711-740):
await storageService.copyFile(staged.stagingKey, staged.finalKey, {
  formId: form._id,
  reservationLeaseId: leaseId,
  responseId,
  payloadSize: staged.payloadSize,
  payloadHash: staged.payloadHash,
  contentType: staged.item.canonicalMime,
  abortSignal: uploadAbortController.signal
});
// ...
validAnswersToSave.push({
  questionId: staged.item.question._id,
  value: {
    key: staged.finalKey,
    originalName: staged.item.file.originalname,
    mimeType: staged.item.canonicalMime,
    size: staged.payloadSize
  }
});
```

---

## 6. Independent Design Challenges & Adversarial Edge Cases

| Attack / Failure Vector | Potential Pitfall | How This Design Defends / Fail-Closed Trade-Off |
| :--- | :--- | :--- |
| **1. Post-`_flush` / Pre-EOF Consumer Abort** | Upstream source reaches EOF and runs `_flush()`, populating `#stagedProvenance`, while the last <=64 KiB sits inside `Transform`'s readable buffer; downstream socket then calls `.destroy()` with `err === null`. | `_destroy(err, cb)` verifies `!err && this.#flushed && this.readableEnded && !this.#failed`. In this case `readableEnded === false`, so `_destroy` wipes `#stagedProvenance` to `null` and marks `#failed = true`. |
| **2. Silent Upstream `ReadStream` Error (`EIO`, unlinked temp file)** | Node `.pipe()` does not forward `'error'` or premature `'close'` from `ReadStream` to `Transform`; old `fileStream.on('error', () => {})` swallowed errors completely. | Old no-op listener removed. `attachSinglePassDigestStream` forwards `source.on('error', e => digest.destroy(e))` and premature `source.on('close')`, which triggers `digest._destroy` -> wipes provenance -> rejects `S3Client.send` -> marks `StorageJournal` `AMBIGUOUS` (`payloadSize: null, payloadHash: null`). |
| **3. Mid-Read File Truncation or Append (Inode Mutation)** | Between `fh.stat()` and EOF during upload, another writer truncates or appends to `/tmp/upload-*.tmp`. | **Append:** `_transform` enforces `nextByteCount <= this.#maxBytes` and aborts immediately (`STREAM_SIZE_EXCEEDED`). **Truncate:** `_flush` enforces `this.#byteCount === this.#expectedSize` (`STREAM_SIZE_MISMATCH`), AND HTTP `Content-Length` / `verifyObject` catches partial upload. |
| **4. In-Place Same-Size File Overwrite During Upload** | Another writer overwrites bytes in `/tmp/upload-*.tmp` without changing file size. | Old Read #1 / Read #2 could upload mutated bytes under stale T0 SHA-256. Single-pass `CryptographicDigestStream` computes SHA-256 over the exact `Buffer` instances sent over TCP, so `StorageJournal.payloadHash` and `CopyObject` metadata strictly match what landed in S3. *(Remaining limitation noted below: validation-to-upload window at `responseController.js:455, 487`.)* |
| **5. Path-Level Symlink Swap (`ENOENT`/Swap TOCTOU)** | Calling `existsSync(path)` then `readFile(path)` then `createReadStream(path)` re-resolves path 3 times. | `fs.promises.open(filePath, 'r')` + `fileHandle.stat()` + `fileHandle.createReadStream()` binds `stat` and stream reads to the single kernel file descriptor. |
| **6. Zero-Byte File Edge Case** | Empty payload (`0` bytes) never calls `_transform`, or naive `end: size - 1` (`end: -1`) breaks `createReadStream`. | We do NOT pass `end: size - 1`; `_flush` handles `byteCount === 0` (`e3b0c442...`) and `expectedSize === 0` cleanly (empirically verified on Node `v24.10.0`). Note Multer/magic-byte check already rejects 0-byte uploads earlier at `line 457`, while `StorageService` handles 0-byte buffers/streams safely. |
| **7. `TypedArray` / Non-`Buffer` / String Chunks** | Hashing raw string vs UTF-8 bytes or allocating extra copies on `Uint8Array`. | `_transform` converts strings with explicit encoding and creates zero-copy `Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength)` for `ArrayBufferView`s, ensuring `hash.update(buf)` and downstream `buf` share the exact bytes and `byteLength`. |
| **8. Caller/Disconnect Abort (`AbortSignal`) Mid-Upload** | `uploadAbortController.abort()` destroys HTTP socket (`NodeHttpHandler` calls `req.destroy()`), potentially leaving `fs.ReadStream` FD open in Node event loop. | `S3StorageProvider` / `NodeHttpHandler` rejects `client.send` -> `StorageService` catch calls `digestStream.destroy(err)` -> `_destroy` invokes `onCleanup` -> destroys `readStream` and closes `FileHandle`. `responseController.js` `finally` additionally invokes `singlePass.close()`. |
| **9. Pre-Upload Validation vs Upload Read Window** | `fileTypeFromFile(file.path)` (`line 455`) and `validateDocxZip(file.path)` (`line 487`) read the Multer temp file during Step 1 validation before reservation acquisition and staging upload (`line 660`). | If `/tmp/upload-*.tmp` is mutated between validation (`line 455`) and upload (`line 660`), single-pass hashing guarantees provenance matches the uploaded bytes (not stale bytes), and `singlePass.contentLength !== item.file.size` catches size changes. However, same-size byte tampering between validation and upload remains theoretically possible unless validation and upload share one inode/read; mitigated in production by private `0700` `TMPDIR` permissions and single-container temp isolation. |
| **10. Early Metadata Snooping / Double Consume** | Calling code reading digest early, or calling `consumeVerifiedProvenance` twice or after partial failure. | `#stagedProvenance` is private ECMAScript `#` state; `consumeVerifiedProvenance({ uploadSucceeded: true })` enforces `uploadSucceeded === true`, `!#failed`, `#flushed`, `this.readableEnded`, and single-consumption `#provenanceConsumed`. |
| **11. `S3_MAX_ATTEMPTS > 1` Stream Replay** | Retrying an HTTP PUT whose `Transform` stream was already partially read corrupts object or hangs. | `S3StorageProvider.js:79` defaults `maxAttempts = 1`, and `@smithy/core` `retryMiddleware.js:37-40` refuses retries for `isStreamingPayload(request)`. |
| **12. Unknown-Length Streams Without `@aws-sdk/lib-storage`** | Caller passes arbitrary `Readable` without `ContentLength` against real S3/MinIO. | Rejecting fail-closed with `CONTENT_LENGTH_REQUIRED` in `StorageService.uploadFile` preserves Requirement 8 (never fall back to `Buffer.concat`). Adding `@aws-sdk/lib-storage` `Upload` is the clean path if arbitrary HTTP proxy streams ever need support. |

---

## 7. Existing Test Suite Impact & Migration Matrix

Careful inspection of all upload tests revealed exact mock contracts that interact with this design:

| Test File | Line(s) | Current Mock / Assertion Behavior | Compatibility / Required Test Action |
| :--- | :--- | :--- | :--- |
| `server/src/services/StorageService.test.js` | `18-32` | Passes `Buffer.from('data')` to `storageService.uploadFile`; asserts `s3Provider.uploadFile` receives `expect.any(Buffer)` and returns `'uploaded-key'`. | **100% Preserved as-is** by keeping direct `Buffer` pass-through in `StorageService.uploadFile` and default `string` return unless `returnMetadata: true`. |
| `server/src/services/StorageService.test.js` | `268-290` | Calls `provider.uploadFile(Buffer.from('data'), ...)` in `isMock` mode; expects `'mock-s3-url/test.pdf'`. | **100% Preserved as-is** (`Buffer` skips stream drain path). |
| `server/src/controllers/responseController.test.js` | `3346-3377` | Spies on `storageService.uploadFile` (unmocked implementation -> real `StorageService` -> `S3StorageProvider` `isMock`). | **100% Preserved & Strengthened**: Fixing `S3StorageProvider.isMock` to drain streams makes this test exercise full single-pass `CryptographicDigestStream` + Multer disk file hashing! |
| `server/src/controllers/durableSubmissionLifecycle.test.js` | `66-69` | `vi.spyOn(storageService, 'uploadFile').mockImplementation(async (fileStream, key, mime) => { ... return key; })` — does NOT drain `fileStream` and returns `string`. | **Requires mock update:** Drain `fileStream` if `.pipe` exists (via `CryptographicDigestStream` or `consumeVerifiedProvenance`), close via controller `finally`, and return `options?.returnMetadata ? { key, etag, payloadSize, payloadHash } : key`. |
| `server/src/controllers/durableSubmissionReplicaSet.test.js` | `142-145` | Same as above: unconsumed `fileStream`, returns `string`. | **Requires mock update** (same helper pattern). |
| `server/src/controllers/durableS3OrphanRecovery.test.js` | `75-78`, `768`, `926` | Same as above: unconsumed `fileStream`, returns `string`. | **Requires mock update** (same helper pattern). |
| `server/src/controllers/storageJournalIntegration.test.js` | `74-125` | `faultAdapter.uploadFile` DOES drain `streamOrBuffer` (`lines 85-90`), computes SHA-256 (`line 105`), and stores `entry.hash` & `entry.size`, but unconditionally returns `key` (`line 124`). | **Minor update (`1 line`):** Change `return key;` at `line 124` to `return options.returnMetadata ? { key, etag, payloadSize: buffer.length, payloadHash: hash } : key;` (and avoid breaking existing tests calling `faultAdapter` without `returnMetadata`). |
| `server/src/controllers/responseController.test.js` | `4840-4842` | `mockResolvedValue('forms/test/key.pdf')` — request aborts with 409 before `uploadFile` is reached. | **Preserved as-is** (`uploadFile` never called). |

> **Challenge Conclusion on Mock Compatibility:** `responseController.js` MUST NOT include a silent fallback accepting bare `string` returns from `storageService.uploadFile(..., { returnMetadata: true })` in production, because doing so would allow a misconfigured or buggy storage wrapper to skip cryptographic provenance entirely (violating Requirements 6 and 7). Updating the four test mocks/adapters to drain streams and honor `options.returnMetadata` keeps production fail-closed and tests realistic.

---

## 8. Additional Integrity Observations for Implementation

1. **`StorageService.uploadFile` `DISPATCHED` vs `CONFIRMED` in `StorageJournal`:**
   `StorageJournal` schema (`server/src/models/storageJournal.js:84-92`) already allows `payloadSize: null` and `payloadHash: null`. Writing `null`/`null` at `DISPATCHED` and populating `{ payloadSize, payloadHash, status: CONFIRMED }` only in Step 5 guarantees that crashed/aborted/in-flight `PutObject` journal rows never present unverified hashes as provenance, while `recoveryVerifier.js:1180-1250` only requires verified `payloadSize`/`payloadHash` on terminal `COMMITTED` records (which originate from `CopyObject` for user uploads).
2. **`CopyObject` Optimistic Precondition (`CopySourceIfMatch`) & `x-amz-meta-payload-hash`:**
   Passing `stagingEtag` from `uploadFile` into `copyFile` allows optional `CopySourceIfMatch` on `CopyObjectCommand`, and forwarding `metadata: { 'operation-id': operationId, 'payload-hash': payloadHash }` into `S3StorageProvider.copyFile` ensures canonical S3 objects retain immutable cryptographic metadata (`MetadataDirective: 'REPLACE'`) even without sending premature `x-amz-meta-payload-hash` on staging `PutObject`.
3. **Caller Ergonomics Check:**
   All existing direct callers (`storageService.uploadFile(buf, key, mime)` -> `Promise<string>`, `storageService.uploadFile(stream, key, mime, { contentLength })` -> `Promise<string>`) retain identical signatures and default return types; callers needing verified provenance opt in cleanly with `returnMetadata: true`.
