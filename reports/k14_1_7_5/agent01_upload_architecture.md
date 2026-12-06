# Phase 2D.1K.14.1.7.5 — Agent A Report: Existing Upload Architecture and SDK Semantics

## Executive Summary

- **Upload Mechanism & SDK**: Production uploads use `@aws-sdk/client-s3@3.1146.0` (exact locked version) via single-request **`PutObjectCommand`** (`PUT /{Key+}?x-id=PutObject`), built on `@smithy/node-http-handler@4.12.1` and `multer@2.5.0`. **`@aws-sdk/lib-storage` is not installed**, and no production upload path uses multipart upload (`CreateMultipartUpload` / `UploadPart` / `CompleteMultipartUpload`).
- **Triple-Read / Double-Buffer Reality**: Although [`responseController.js`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L641-L664) opens an `fs.ReadStream` and passes it to [`StorageService.uploadFile()`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L126-L248), the controller first reads the entire temp file via `fs.promises.readFile()` in [`computeUploadedFileMeta()`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L127-L174), and `StorageService.uploadFile()` then drains the entire `Readable` via [`normalizePayload()`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L20-L52) (`for await` + `Buffer.concat(chunks)`) before calling [`S3StorageProvider.uploadFile()`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L124-L159). Consequently, `PutObjectCommand` **always receives an in-memory `Buffer` today, never a stream**.
- **Retries**: Both SDK retries (`S3_MAX_ATTEMPTS` defaults to `1` in [`S3StorageProvider.init()`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L79-L88)) and streaming retries (disabled unconditionally by `isStreamingPayload` in `@smithy/core` [`retryMiddleware.js`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/retry/middleware-retry/retryMiddleware.js#L37-L40)) allow **0 retries**.
- **Safety of Moving Hashing Transform into `StorageService.uploadFile()`**: Technically feasible, **but unsafe as a drop-in change** due to six coupled constraints: (1) write-ahead `StorageJournal.create()` expecting `payloadSize` and `payloadHash` pre-dispatch, (2) `x-amz-meta-payload-hash` S3 HTTP header sent before body bytes, (3) `Transform` streams lacking `Content-Length` triggering broken/un-sized `aws-chunked` framing under `flexibleChecksumsMiddleware`, (4) missing stream error propagation in both `responseController.js:647` (`fileStream.on('error', () => {})`) and SDK `NodeHttpHandler` (`body.pipe(httpRequest)` + unmonitored `getAwsChunkedEncodingStream`), (5) zero stream retryability, and (6) breaking return contract + test mock assumptions across `StorageService` and `responseController` test suites.

---

## 1. Exact Production Upload Call Chain (Multer → S3)

```
HTTP POST /api/responses/:formId (multipart/form-data)
  │
  ├─► Global Express Pipeline [server/src/server.js:174-201, 358, 363]
  │     requestCorrelation → createIngressGate() → httpAccessLogger → helmet → cors
  │     → express.json(100kb) → express.urlencoded(100kb) → cookieParser → csrfProtection
  │     → quiescenceGate → router ('/api/responses')
  │     (Trailing: notFound → errorHandler [errorHandler.js:87 calls cleanupRequestTempFiles])
  │
  ├─► Route Middleware [server/src/routes/responseRoutes.js:419-426]
  │     validateObjectId('formId')
  │     → submissionLimiter (50 req/hr/IP+form; 1000 in test)
  │     → preValidateSubmissionForm (Form exists, not deleting/delete_failed, status === 'published')
  │     → handleMultipartUpload [createMultipartUploadHandler, lines 311-368]
  │         • multer.diskStorage writes each part to os.tmpdir()/upload-<uuid>.tmp
  │         • tracks path in req._trackedTempFiles (Set)
  │         • limits: MAX_FILE_SIZE (5MB default), files: 10, fields: 50, parts: 60
  │         • req 'aborted' / incomplete 'close' / error → cleanupRequestTempFiles(req) + HTTP 400
  │     → withMutationScope(submitResponse)
  │
  ├─► Controller Validation & Reservation [server/src/controllers/responseController.js:181-623]
  │     • Idempotency key extraction, Form re-check, Question/answer validation
  │     • Per-file validation: MIME allowlist, size <= maxSizeBytes, magic bytes (fileTypeFromFile),
  │       DOCX ZIP validation (validateDocxZip), safeExt + key = forms/<formId>/responses/<uuid>.<ext>
  │     • computePayloadHash() + fast-path idempotency check
  │     • SubmissionReservationManager.acquire() → { leaseId, fenceToken, barrierGeneration }
  │     • Registers req 'close'/'aborted' + heartbeat timer (HEARTBEAT_INTERVAL_MS) → uploadAbortController.abort()
  │
  ├─► Sequential Per-File Staging Upload Loop [responseController.js:631-685]
  │     For each item in filesToUpload:
  │       1. Abort check (uploadAbortController.signal.aborted)
  │       2. stagingKey = staging/forms/<formId>/<leaseId>/<fileId>.<safeExt>
  │       3. computeUploadedFileMeta(item.file) → fs.promises.readFile(file.path) [Full read #1]
  │       4. fs.createReadStream(item.file.path) + fileStream.on('error', () => {}) [line 647]
  │       5. SubmissionReservationManager.recordStagedKey(leaseId, fenceToken, stagingKey)
  │       6. await storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, {
  │            formId, reservationLeaseId: leaseId, abortSignal: uploadAbortController.signal
  │          })  // return value ignored!
  │       7. Post-upload SubmissionReservationManager.renew() + abort signal check
  │
  ├─► StorageService.uploadFile() [server/src/services/StorageService.js:126-248]
  │     1. assertStorageMutationAllowed(options) (mutation admission, instance lease, quiescence)
  │     2. trackStorageOperation(...)
  │     3. await normalizePayload(fileBuffer) [Full stream drain #2 + Buffer.concat + SHA-256]
  │     4. await StorageJournal.create({ operationId, type: 'PutObject', status: 'DISPATCHED',
  │          payloadSize, payloadHash, ... }, { session: null })
  │     5. await s3Provider.uploadFile(buffer, path, mimeType, {
  │          ...options,
  │          metadata: { 'operation-id': operationId, 'payload-hash': payloadHash },
  │          returnMetadata: true
  │        })
  │     6. On throw → StorageJournal.updateOne(AMBIGUOUS, quarantinedUntil = +40000ms); rethrow
  │     7. Optional headObject if options.verifyObject (false in production)
  │     8. StorageJournal.updateOne(CONFIRMED, { etag }) [errors swallowed via logger.warn]
  │     9. Returns returnKey (string)
  │
  ├─► S3StorageProvider.uploadFile() [server/src/services/S3StorageProvider.js:124-159]
  │     1. If !this.client: mock fallback in dev/test (destroys stream if any), throw initError in prod/staging
  │     2. createTimeoutSignal(timeoutMs || 30000, parentSignal)
  │     3. new PutObjectCommand({ Bucket, Key, Body: fileBuffer, ContentType, Metadata })
  │     4. await this.client.send(command, { abortSignal: signal })
  │     5. Return { key: path, etag: response?.ETag } (when returnMetadata: true)
  │
  └─► Promotion, Transaction Commit & Cleanup [responseController.js:688-1052]
        • copyFile(stagingKey → finalKey, { payloadSize, payloadHash, contentType, abortSignal })
        • completeFilePromotion() + completeBatchPromotion()
        • withRequiredTransaction: Form lock → markCommitting → Response.create → finalize
          → StorageJournal.commitInTransaction(promotedFinalKeys)
        • Post-commit: trackDeletionTask(performStagingCleanup) (arms 7d vacuumAt on PutObject staging journal records)
        • Pre-commit failure: SubmissionReservationManager.release()
        • finally: remove listeners, clear heartbeatTimer, unreleased lease cleanup, cleanupRequestTempFiles(req)
```

---

## 2. AWS SDK / S3-Compatible SDK Version & Client Initialization

| Package | `server/package.json` | Installed / `package-lock.json` Exact Version | Role |
|---|---|---|---|
| `@aws-sdk/client-s3` | `^3.1146.0` | **`3.1146.0`** | Core S3 client & commands (`PutObjectCommand`, etc.) |
| `@aws-sdk/s3-request-presigner` | `^3.1146.0` | Declared `^3.1146.0` | Presigned URLs (`GetObjectCommand`) |
| `@smithy/node-http-handler` | Transitive | **`4.12.1`** | Node HTTP/HTTPS transport & request streaming |
| `@aws-sdk/lib-storage` | **Not installed** | **Not installed** | High-level multipart `Upload` helper is absent |
| `multer` | `^2.5.0` | **`2.5.0`** | Multipart ingress parsing to `os.tmpdir()` |

- **S3 Client Initialization** ([`S3StorageProvider.js:65-108`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L65-L108)):
  - Instantiates `new S3Client({ region, credentials: { accessKeyId, secretAccessKey }, maxAttempts, ...(this.endpoint ? { endpoint: this.endpoint, forcePathStyle: true } : {}) })`.
  - `maxAttempts` defaults to `parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1`.
  - When `S3_ENDPOINT` is configured (e.g., MinIO or Cloudflare R2), `forcePathStyle: true` is automatically enabled.
  - Default `S3Client` runtime config ([`runtimeConfig.js`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/client-s3/dist-es/runtimeConfig.js#L15-L54), [`s3Configuration.js`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/middleware-sdk-s3/dist-es/submodules/s3/middleware-s3-configuration/s3Configuration.js#L2-L16)):
    - `requestChecksumCalculation`: `WHEN_SUPPORTED`
    - `expectContinueHeader`: `2_097_152` bytes (2 MiB)
    - `followRegionRedirects`: `false`
    - `requestHandler`: `NodeHttpHandler` (keepAlive `true`, `maxSockets: 50`)

---

## 3. Upload Mechanism (`PutObject` vs. Multipart / `Upload`)

- Production and application uploads use **exclusively single-request `PutObjectCommand`** (`PUT /{Key+}?x-id=PutObject` in [`schemas_0.js:3382-3384`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/client-s3/dist-es/schemas/schemas_0.js#L3382-L3384)).
- Neither `@aws-sdk/lib-storage` `Upload` nor `CreateMultipartUploadCommand` / `UploadPartCommand` / `CompleteMultipartUploadCommand` are imported or invoked in production upload code.
- Multipart SDK commands in the codebase are limited to:
  - [`S3StorageProvider.js:11-12, 589-699`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L589-L699): `ListMultipartUploadsCommand` and `AbortMultipartUploadCommand` for orphan cleanup/reconciliation (`listMultipartUploads`, `abortMultipartUpload`).
  - [`storageJournal.js:31`](file:///Users/anurag/Developer/paperless/server/src/models/storageJournal.js#L31): passive enum `STORAGE_OPERATION_TYPE.MULTIPART_UPLOAD = 'MultipartUpload'`, checked by [`recoveryVerifier.js`](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.js#L950) and [`quiescenceService.js`](file:///Users/anurag/Developer/paperless/server/src/services/quiescenceService.js#L1262).
  - Test conformance suites (`S3StorageProviderMinioConformance.test.js:230`, `minioIntegration.test.js:203`) directly invoking `CreateMultipartUploadCommand` to test orphan abortion.

---

## 4. Stream Acceptance & Consumption Semantics

### 4.1 Application Layer (`StorageService` & `S3StorageProvider`)

- **`StorageService.uploadFile()`** accepts `Buffer | Readable | string`, **but immediately buffers streams in [`normalizePayload()`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L20-L52)**:
  - `if (filePayload && typeof filePayload.pipe === 'function')` drains every chunk with `for await (const chunk of filePayload)`, hashes SHA-256 incrementally, collects chunks into an array, and returns `Buffer.concat(chunks)`.
  - Even though `responseController.js:644` passes an `fs.ReadStream` into `StorageService.uploadFile()`, `s3Provider.uploadFile()` **never receives a stream in production** — it receives the concatenated `Buffer`.
  - Combined with `computeUploadedFileMeta()` (`fs.promises.readFile`), each uploaded file is currently read from disk twice and held in memory twice in `responseController` + `StorageService`.
- **`S3StorageProvider.uploadFile()`** (`Buffer | Readable` parameter) forwards `Body: fileBuffer` straight to `PutObjectCommand` (or in mock mode calls `fileBuffer.destroy?.()`). [`uploadBuffer()`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L171-L182) normalizes `(key, buffer)` vs `(buffer, key)` argument order and delegates directly to `this.uploadFile()`.

### 4.2 Underlying AWS SDK `PutObjectCommand` Middleware Stack (If Passed a Stream Directly)

If `S3StorageProvider.uploadFile()` / `PutObjectCommand` were invoked directly with a `Readable` (or `Transform`) stream:

1. **Protocol Serialization** ([`PutObjectRequest$`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/client-s3/dist-es/schemas/schemas_0.js#L2600-L2604), [`HttpBindingProtocol.js:60-74`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/protocols/HttpBindingProtocol.js#L60-L74)): `Body` is a `StreamingBlob`, so `serializeRequest` sets `request.body = inputMemberValue` untouched (zero buffering).
2. **`contentLengthMiddleware`** (`step: "build"`, [`contentLengthMiddleware.js:3-30`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/protocols/middleware-content-length/contentLengthMiddleware.js#L3-L30), [`calculateBodyLength.js:2-27`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/serde/util-body-length/calculateBodyLength.js#L2-L27)):
   - Computes `content-length` for `Buffer`/TypedArray (`.byteLength`), objects with `.size` or `.start+.end`, or `fs.ReadStream` (via `lstatSync(body.path)` / `fstatSync(body.fd)`).
   - For generic `Readable` or `Transform` streams lacking `.size` / `.byteLength`, `calculateBodyLength` **throws `Body Length computation failed...`, which `contentLengthMiddleware` silently ignores**, leaving `headers["content-length"]` `undefined`.
3. **`flexibleChecksumsMiddleware`** (`step: "build"`, [`flexibleChecksumsMiddleware.js:18-97`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/checksums/dist-es/submodules/flexible-checksums/flexibleChecksumsMiddleware.js#L18-L97)):
   - Because default `requestChecksumCalculation === 'WHEN_SUPPORTED'` and default algorithm is `CRC32`, when `isStreaming(requestBody)` is `true` (all streams; `false` for `Buffer`), it wraps `requestBody` via [`getAwsChunkedEncodingStream()`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/serde/util-stream/getAwsChunkedEncodingStream.js#L4-L53).
   - `getAwsChunkedEncodingStream` attaches **two simultaneous consumers**: [`readableStreamHasher`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/checksum/hash-stream-node/readableStreamHasher.js#L2-L19) (`readable.pipe(hashCalculator)` — throws if `readable.readableFlowing !== null`, i.e., stream already flowing) and `readable.on("data", ...)` emitting `aws-chunked` frames plus a trailing CRC32 trailer.
   - It deletes `headers["content-length"]`, sets `content-encoding: aws-chunked`, `transfer-encoding: chunked`, `x-amz-content-sha256: "STREAMING-UNSIGNED-PAYLOAD-TRAILER"`, `x-amz-trailer: x-amz-checksum-crc32`, and sets `"x-amz-decoded-content-length": headers["content-length"]` — **which evaluates to `undefined` if `contentLengthMiddleware` could not determine length on a `Transform` stream!**
4. **`addExpectContinueMiddleware`** (`step: "build"`, [`middleware-expect-continue.js:2-30`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/middleware-sdk-s3/dist-es/submodules/s3/middleware-expect-continue/middleware-expect-continue.js#L2-L30)):
   - Checks `Number(request.headers?.["content-length"]) >= 2_097_152`. Note that when `content-length` is missing or deleted, `Number(undefined)` is `NaN`, and `NaN ?? ...` does not fall back, so `NaN >= 2_097_152` is `false` (`Expect: 100-continue` is NOT sent).
5. **`checkContentLengthHeader`** (`step: "finalizeRequest"`, [`check-content-length-header.js:5-20`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/middleware-sdk-s3/dist-es/submodules/s3/middleware-check-content-length-header/check-content-length-header.js#L5-L20)):
   - Intended to warn `"Are you using a Stream of unknown length..."` when neither `content-length` nor `x-amz-decoded-content-length` is in `request.headers`. However, because `flexibleChecksumsMiddleware` sets property `"x-amz-decoded-content-length": undefined`, `"x-amz-decoded-content-length" in request.headers` is `true`, **suppressing the SDK warning even though the header value is `undefined`**, and [`getCanonicalHeaders.js:5-7`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/signature-v4/dist-es/getCanonicalHeaders.js#L5-L7) omits `undefined` values from SigV4 canonical headers while still sending `STREAMING-UNSIGNED-PAYLOAD-TRAILER` without decoded content length.
6. **HTTP Signing & Transport** ([`getPayloadHash.js:4-21`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/signature-v4/dist-es/getPayloadHash.js#L4-L21), [`write-request-body.js:34-38`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/node-http-handler/dist-es/write-request-body.js#L34-L38)):
   - `getPayloadHash` uses the `x-amz-content-sha256` header (`STREAMING-UNSIGNED-PAYLOAD-TRAILER`) or falls back to `UNSIGNED-PAYLOAD` for streams (never buffering streams to SHA-256 hash them).
   - `NodeHttpHandler.writeBody()` consumes `Readable` bodies via `body.pipe(httpRequest)` (versus `httpRequest.end(body)` for `Buffer`).

---

## 5. When the Upload Promise Resolves

1. **`NodeHttpHandler.handle()`** ([`node-http-handler.js:95-104, 153-161, 196-199`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/node-http-handler/dist-es/node-http-handler.js#L95-L199)):
   - `requestFunc(nodeHttpsOptions, (res) => { ... resolve({ response: httpResponse }); })` triggers when the remote server (S3 / MinIO) writes HTTP response status + headers (under HTTP/1.1 `PutObject`, after receiving the complete body and committing the object, or immediately on an early 4xx/5xx rejection).
   - `resolve` runs `await writeRequestBodyPromise`, which in `@smithy/node-http-handler` only awaits `writeRequestBody()` returning (immediately after `body.pipe(httpRequest)` is wired, or after `100-continue` resolves if `Expect: 100-continue` was sent) — `writeRequestBodyPromise` does **not** separately wait for stream `'finish'`, though S3 will not normally emit `200 OK` headers before body EOF.
2. **Response Body Consumption & XML Error Check**:
   - [`schemaDeserializationMiddleware.js:4-16`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/schema/middleware/schemaDeserializationMiddleware.js#L4-L16) → [`HttpBindingProtocol.deserializeResponse()`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/protocols/HttpBindingProtocol.js#L177-L213) and [`throw200ExceptionsMiddleware.js:8-33`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/middleware-sdk-s3/dist-es/submodules/s3/middleware-throw-200-exceptions/throw-200-exceptions.js#L8-L33) fully drain `response.body` via `streamCollector` and inspect for HTTP-200-wrapped XML `<Error>` bodies before returning `{ $metadata, ETag, ... }`.
3. **StorageService & Controller**:
   - `S3StorageProvider.uploadFile()` resolves `{ key: path, etag: response?.ETag }`.
   - `StorageService.uploadFile()` optionally runs `headObject` (only if `options.verifyObject` is truthy), updates `StorageJournal` to `CONFIRMED`, and resolves with `returnKey`.
   - `submitResponse()` resolves the submission request (HTTP `201`) only after `uploadFile()`, post-upload `renew()`, `copyFile()`, replica-set transaction commit (`withRequiredTransaction`), and `performStagingCleanup()` settle.

---

## 6. How Source Stream Errors Propagate

### 6.1 Current Production Code Behavior

1. **Error Suppression in Controller** ([`responseController.js:647`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L647)):
   - `fileStream.on('error', () => {}); // Ignore stream errors caused by async file deletion in tests`
   - Raw `'error'` events emitted asynchronously on `fileStream` (for instance during the preceding `await SubmissionReservationManager.recordStagedKey(...)` at lines 650–654 before `uploadFile` starts reading) are silently discarded so they do not crash Node with `ERR_UNHANDLED_ERROR`.
2. **During `normalizePayload()` Consumption** ([`StorageService.js:32`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L32)):
   - `for await (const chunk of filePayload)` rejects if `filePayload` emits `'error'` while iterating (or is already destroyed/errored when iteration starts). Because `normalizePayload()` executes **before** `StorageJournal.create()` (`line 137`), a failure here rejects `storageService.uploadFile()` before creating a `StorageJournal` entry or dispatching to S3.
   - Note: the fallback stream branch in [`computeUploadedFileMeta()`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L160-L165) catches stream errors and resolves `{ payloadSize, payloadHash: null }` rather than rejecting.

### 6.2 Direct SDK Streaming Behavior (`PutObjectCommand` with `Readable` / `Transform`, Without Buffering)

If a `Readable` or `Transform` stream is passed straight into `PutObjectCommand`:
- **`NodeHttpHandler` does NOT monitor stream errors**: [`write-request-body.js:35-38`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/node-http-handler/dist-es/write-request-body.js#L35-L38) uses `body.pipe(httpRequest)` rather than `stream.pipeline(...)` and attaches **no `body.on('error', ...)` handler**. In Node.js, `.pipe()` neither forwards `'error'` events nor destroys `httpRequest`.
- **`getAwsChunkedEncodingStream` creates an unhandled-error trap**: In [`getAwsChunkedEncodingStream.js:34-36`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/serde/util-stream/getAwsChunkedEncodingStream.js#L34-L36), `readable.on("error", err => awsChunkedEncodingStream.destroy(err))` forwards source errors onto the newly allocated `awsChunkedEncodingStream` — **which has zero `'error'` listeners attached by `NodeHttpHandler`**. Emitting `'error'` on `awsChunkedEncodingStream` produces an uncaught `error` event (process crash unless guarded) and leaves `httpRequest` open until the `S3_UPLOAD_TIMEOUT_MS` (30s) `AbortSignal` aborts it.
- Even when `flexibleChecksumsMiddleware` is bypassed (`WHEN_REQUIRED`), an error on a piped source stream either crashes the process (if unhandled) or stalls `httpRequest` until timeout/abort (if swallowed like line 647).

---

## 7. How Upload Retries Work

- **SDK Layer**:
  - `S3Client` registers `getRetryPlugin` ([`S3Client.js:38`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/client-s3/dist-es/S3Client.js#L38)) → `retryMiddleware` (`step: "finalizeRequest"`, `priority: "high"`), backed by [`StandardRetryStrategy`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/retry/util-retry/StandardRetryStrategy.js#L50-L97) (standard mode, 500 initial tokens, cost 5 / 10 on timeout, base backoff 100ms/500ms capped at 20s per [`constants.js`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/retry/util-retry/constants.js#L1-L9)).
  - However, [`S3StorageProvider.js:79, 86`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L79-L88) sets `maxAttempts: parseInt(process.env.S3_MAX_ATTEMPTS, 10) || 1` (and [`minioTestHelper.js:354`](file:///Users/anurag/Developer/paperless/server/src/testUtils/minioTestHelper.js#L354) sets `S3_MAX_ATTEMPTS = '1'`).
  - `StandardRetryStrategy.retryCode()` checks `attempts < maxAttempts` where `attempts = tokenToRenew.getRetryCount() + 1` starts at `1`. With `maxAttempts === 1`, `1 < 1` is `false` → **0 SDK retries are ever attempted by default**.
  - Additionally, `followRegionRedirects` defaults to `false` ([`s3Configuration.js:9`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/middleware-sdk-s3/dist-es/submodules/s3/middleware-s3-configuration/s3Configuration.js#L9)), so `regionRedirectMiddleware` does not retry 301/400 bucket-region redirects.
  - Note: If `S3_MAX_ATTEMPTS > 1` is set with a non-streaming (`Buffer`) payload, `retryMiddleware` retries `'THROTTLING'` and `'TRANSIENT'` failures, and `httpSigningMiddleware` (running `"after"` `retryMiddleware`) re-signs each attempt with updated `amz-sdk-request: attempt=N; max=M`.
- **Application / Recovery Layer**:
  - `StorageService.uploadFile()` has **no retry loop**; any S3 error marks `StorageJournal` `AMBIGUOUS` (40s quarantine) and rethrows.
  - `StorageReconciliationService` probes (`HeadObject`) and compensates/confirms; it never re-uploads payloads.
  - Submission retries are solely client-driven via `Idempotency-Key` ([`responseController.js:542-570, 949-984`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L542-L570)).

---

## 8. Can the SDK Retry Using an Already-Consumed Stream?

**No — strictly impossible and explicitly blocked by the SDK.**

1. **SDK Middleware Guard**: [`retryMiddleware.js:37-40`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/retry/middleware-retry/retryMiddleware.js#L37-L40) calls [`isStreamingPayload(request)`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/retry/middleware-retry/isStreamingPayload/isStreamingPayload.js#L1-L3) (`request?.body instanceof Readable || ReadableStream`). Whenever `true`, `retryMiddleware` logs `"An error was encountered in a non-retryable streaming request."` and immediately rethrows `lastError`, never calling `refreshRetryTokenForRetry()` even when `maxAttempts > 1`.
   - Because `flexibleChecksumsMiddleware` (`step: "build"`) runs before `retryMiddleware` (`step: "finalizeRequest"`), a stream wrapped in `getAwsChunkedEncodingStream` (`new Readable(...)`) also triggers `isStreamingPayload === true`.
2. **Single-Pass Consumption**: Once `NodeHttpHandler` pipes a `Readable` (and `readableStreamHasher` pipes it to `HashCalculator`, which rejects if `readable.readableFlowing !== null`), the stream cannot be rewound or re-hashed.
3. **Production Distinction**: Today `normalizePayload()` converts streams into a reusable `Buffer` before `PutObjectCommand` sees them — so SDK retryability is currently gated by `S3_MAX_ATTEMPTS=1`, whereas switching to direct stream pass-through would permanently disable SDK retries regardless of `S3_MAX_ATTEMPTS`.

---

## 9. How Multipart Upload Completion Is Represented

- **In `@aws-sdk/client-s3@3.1146.0` (Unused in App Uploads)**:
  - Defined by `CompleteMultipartUploadCommand` ([`CompleteMultipartUploadRequest$`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/client-s3/dist-es/schemas/schemas_0.js#L1350-L1354) and [`CompleteMultipartUploadOutput$`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/client-s3/dist-es/schemas/schemas_0.js#L1345-L1349)): requires `{ Bucket, Key, UploadId, MultipartUpload: { Parts: [{ PartNumber, ETag, ... }] } }` and returns `{ Location, Bucket, Key, ETag, ... }`.
  - `throw200ExceptionsMiddleware` explicitly flags `THROW_IF_EMPTY_BODY.CompleteMultipartUploadCommand = true` ([`throw-200-exceptions.js:3-7, 20-31`](file:///Users/anurag/Developer/paperless/server/node_modules/@aws-sdk/middleware-sdk-s3/dist-es/submodules/s3/middleware-throw-200-exceptions/throw-200-exceptions.js#L3-L31)) to throw a retryable 503 `InternalError` if S3 closes an HTTP 200 completion response with an empty body or embedded `</Error>` XML.
- **In Paperless Today**:
  - Multipart uploads are **not implemented or initiated anywhere** in production upload flows (`uploadFile` / `uploadBuffer`).
  - Completion of a single-request `PutObjectCommand` is represented by `PutObjectOutput` (`{ ETag, $metadata: { httpStatusCode: 200 } }`) → `S3StorageProvider` returning `{ key, etag }` → `StorageService` updating the `PUT_OBJECT` `StorageJournal` record from `DISPATCHED` to `CONFIRMED` with `etag` (and subsequent promoted `CopyObject` journal records transitioning to `COMMITTED` inside the MongoDB transaction).

---

## 10. Is Upload Completion Confirmed Before the Caller Receives Success?

- **S3 HTTP Confirmation**: **Yes.** `await this.client.send(PutObjectCommand)` resolves only after S3 returns HTTP response headers (`200 OK`) and `HttpBindingProtocol.deserializeResponse` + `throw200ExceptionsMiddleware` collect the response body and extract `ETag`.
- **Optional `HeadObject` Size Verification**: `StorageService.uploadFile()` supports post-PUT `headObject()` size checks gated on `if (options.verifyObject)` ([`StorageService.js:199-222`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L199-L222)). However, **`responseController.js:660-664` does NOT pass `verifyObject: true`**, so no `HeadObject` verification occurs after staging upload in production (relying solely on `PutObject` 200 + `ETag`).
- **Journal Confirmation Gap**: [`StorageService.uploadFile()` lines 225–242](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L225-L242) catch `StorageJournal.updateOne(CONFIRMED)` failures and **only log `logger.warn('storage.journal_update_confirmed_failed')`** without throwing — unlike [`copyFile()` lines 321–340](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L321-L340), which checks `matchedCount === 0` and rethrows `journalErr`. (Staging `PutObject` journal records remain `CONFIRMED` and have a 7-day `vacuumAt` TTL armed during post-commit `performStagingCleanup` at [`submissionReservationManager.js:1378-1392`](file:///Users/anurag/Developer/paperless/server/src/utils/submissionReservationManager.js#L1378-L1392).)
- **Controller Confirmation**: `submitResponse()` only returns HTTP `201` after `uploadFile()`, post-upload `renew()`, `copyFile()`, and `withRequiredTransaction` (`Form` lock, `Response.create`, `finalize`, `StorageJournal.commitInTransaction(promotedFinalKeys)`) all succeed.

---

## 11. Can `StorageService.uploadFile()` Safely Own the Hashing Transform and Return `{ key, payloadSize, payloadHash, etag }`?

Moving SHA-256 hashing + byte counting into a single-pass `Transform` owned by `StorageService.uploadFile()` and returning `{ key, payloadSize, payloadHash, etag }` would eliminate both the redundant `fs.promises.readFile()` in `responseController.js` and full `Buffer.concat()` buffering in `normalizePayload()`. **However, it is NOT safe without addressing six architectural and SDK blockers:**

1. **Write-Ahead `StorageJournal.create()` Timing Conflict** ([`StorageService.js:135-155`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L135-L155)):
   - Currently `StorageJournal.create()` runs *before* S3 dispatch and records `payloadSize` and `payloadHash` on the `DISPATCHED` document.
   - If a hashing `Transform` computes size and SHA-256 on the fly during transmission, both values are unavailable pre-dispatch. `StorageJournal.create()` would have to write `payloadSize: null, payloadHash: null` initially (permitted by [`storageJournalSchema`](file:///Users/anurag/Developer/paperless/server/src/models/storageJournal.js#L84-L92)) and update `{ payloadSize, payloadHash, etag, status: CONFIRMED }` after upload succeeds — **and** stop swallowing confirmation errors at lines 236–241 so `payloadSize`/`payloadHash` cannot silently fail to persist.
2. **Pre-Upload `x-amz-meta-payload-hash` Metadata Header Conflict** ([`StorageService.js:162-165`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L162-L165), [`storageReconciliationService.js:308-317`](file:///Users/anurag/Developer/paperless/server/src/services/storageReconciliationService.js#L308-L317)):
   - `StorageService.uploadFile()` currently sets `Metadata: { 'operation-id': operationId, 'payload-hash': payloadHash }`, which must be sent in HTTP request headers **before the body streams**.
   - An inline hashing `Transform` cannot populate `x-amz-meta-payload-hash` upfront. Note `StorageReconciliationService` inspects `metadata['payload-hash']` vs `op.payloadHash` on ambiguous keys (though staging keys still have `operation-id` and `responseController` could write `payload-hash` on promotion via `CopyObject` with `MetadataDirective: 'REPLACE'` using the returned `payloadHash`).
3. **Unknown Content-Length + `aws-chunked` Failure on `Transform` Streams**:
   - Replacing `Buffer` / `fs.ReadStream` with a `Transform` causes [`calculateBodyLength`](file:///Users/anurag/Developer/paperless/server/node_modules/@smithy/core/dist-es/submodules/serde/util-body-length/calculateBodyLength.js#L26) to fail, leaving `headers["content-length"]` missing.
   - Under default SDK config (`WHEN_SUPPORTED`), `flexibleChecksumsMiddleware` (`lines 67-89`) then wraps the `Transform` in `getAwsChunkedEncodingStream`, deletes `content-length`, sets `x-amz-content-sha256: "STREAMING-UNSIGNED-PAYLOAD-TRAILER"`, and writes `"x-amz-decoded-content-length": undefined` (suppressed by `getCanonicalHeaders.js:5-7` and bypassed by `checkContentLengthHeader.js:9`).
   - **Mitigation requirement**: If passing a `Transform` to `PutObjectCommand`, the known byte length (e.g. `options.contentLength` from Multer `file.size` or `fstat`) **must** be forwarded explicitly via `PutObjectCommand` `ContentLength` (or `body.size`), **or** `@aws-sdk/lib-storage` `Upload` must be adopted, **or** streams of unknown length must fall back to buffering. Note also that if `getAwsChunkedEncodingStream` is triggered on any stream, `Transform` must remain **paused (`readableFlowing === null`)** before `client.send()` or `readableStreamHasher` (`readableStreamHasher.js:3-5`) will throw `"Unable to calculate hash for flowing readable stream"`.
4. **Source & Transform Stream Error Propagation / Abort Cleanup**:
   - `responseController.js:647` (`fileStream.on('error', () => {})`) masks `fs.ReadStream` read failures.
   - `NodeHttpHandler` uses raw `body.pipe(httpRequest)` (no error propagation) and `getAwsChunkedEncodingStream` leaves an unhandled `'error'` emitter on `awsChunkedEncodingStream`.
   - `StorageService.uploadFile()` (and/or `S3StorageProvider`) must wire `stream.pipeline` / explicit `'error'` listeners + stream destruction on abort (`abortSignal`) and reject cleanly before `client.send()` hangs until `S3_UPLOAD_TIMEOUT_MS` (30s).
5. **Streaming Disables SDK Retries**:
   - Once `PutObjectCommand` receives a `Transform` stream, `isStreamingPayload === true` permanently disables SDK retries even if `S3_MAX_ATTEMPTS > 1` is configured later (currently `1`).
6. **Return Type Breakage & Mock Compatibility**:
   - Changing `Promise<string>` → `Promise<{ key, payloadSize, payloadHash, etag }>` breaks existing unit tests and spy mocks unless all consumers/tests are updated or staged behind explicit callers, and `S3StorageProvider` mock mode / fault test adapters must handle `Transform` streams consistently.

---

## 12. Exhaustive Inventory of Affected Callers, Adapters, and Tests

### 12.1 Production Callers

| Location | Current Call / Pattern | Impact of `{ key, payloadSize, payloadHash, etag }` Return or Stream/Hashing Changes |
|---|---|---|
| [`responseController.js:660-664`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.js#L660-L664) | Sole production caller of `storageService.uploadFile(...)`; ignores return value; separately calls `computeUploadedFileMeta()` at `line 641` and feeds `payloadSize`/`payloadHash` to `copyFile` at `lines 715-716`. | **Direct beneficiary / required update**: Can consume `{ payloadSize, payloadHash, key, etag }` directly, eliminate `computeUploadedFileMeta()` (removing full `fs.promises.readFile()` pass), and remove `fileStream.on('error', () => {})` suppression (`line 647`). |
| [`StorageService.js:160-167`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.js#L160-L167) | Sole production caller of `s3Provider.uploadFile(...)`; already passes `returnMetadata: true` and reads `{ key, etag }`. | If `StorageService` passes a `Transform` stream instead of `Buffer` to `s3Provider.uploadFile()`, `s3Provider` (and its mock adapters) must accept streams, enforce error/abort handling, and receive `ContentLength` when known. |
| [`S3StorageProvider.js:171-182`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProvider.js#L171-L182) | `uploadBuffer()` normalizes arg order and delegates to `this.uploadFile()`. | Unaffected if `S3StorageProvider.uploadFile()` preserves `{ key, etag }` when `returnMetadata: true` and `string` otherwise. |

### 12.2 Test Files, Fault Adapters, and Mock Harnesses

| File & Lines | Current Mock / Assertion Pattern | Impact Assessment |
|---|---|---|
| [`StorageService.test.js:18-32, 236, 261, 279, 627`](file:///Users/anurag/Developer/paperless/server/src/services/StorageService.test.js#L18-L32) | Mocks `s3Provider.uploadFile` returning `'uploaded-key'`; asserts **`expect(spy).toHaveBeenCalledWith(expect.any(Buffer), ...)`** and **`expect(result).toBe('uploaded-key')`**. | **Breaks on both** changed return type (`{ key, ... }` vs `'uploaded-key'`) and if `StorageService` passes a `Transform` stream rather than a `Buffer` to `s3Provider`. (Direct `S3StorageProvider` tests at `236, 261, 279, 627` expect `uploadFile` string `'mock-s3-url/test.pdf'` unless `returnMetadata: true`). |
| [`remoteRaceFaultInjection.test.js:64-103, 315-317, 333`](file:///Users/anurag/Developer/paperless/server/src/controllers/remoteRaceFaultInjection.test.js#L64-L103) | Spies `s3Provider.uploadFile` → `DeterministicFaultStorageAdapter.uploadFile`; `lines 71-76` run `Buffer.isBuffer(streamOrBuffer) ? streamOrBuffer : Buffer.from(streamOrBuffer \|\| '')`. | **Breaks if `StorageService` forwards a `Transform`/stream to `s3Provider`** (`Buffer.from(stream)` throws `TypeError`). Also `line 333` awaits `storageService.uploadFile` without inspecting return value. |
| [`responseController.test.js:2383, 3346-3367, 4841`](file:///Users/anurag/Developer/paperless/server/src/controllers/responseController.test.js#L4840-L4843) | `line 4841` stubs `.mockResolvedValue('forms/test/key.pdf')` (string); `line 3346` spies real `uploadFile` checking call args; `line 2383` asserts not called. | Mock at `line 4841` returns a `string` (only safe if `submitResponse` stays compatible or test mock is updated; note Batch B1 aborts at 409 before `uploadFile` runs). |
| [`durableSubmissionLifecycle.test.js:66-69, 1163-1170, 1274-1291`](file:///Users/anurag/Developer/paperless/server/src/controllers/durableSubmissionLifecycle.test.js#L66-L70) | Spies `storageService.uploadFile` with mock returning `key` (string) without draining `fileStream`. | **Breaks if `submitResponse` relies solely on `storageService.uploadFile` return object for `payloadSize`/`payloadHash`** without updating these mocks to return `{ key, payloadSize, payloadHash, etag }` (or keeping fallback). |
| [`durableSubmissionReplicaSet.test.js:142-145, 727-733`](file:///Users/anurag/Developer/paperless/server/src/controllers/durableSubmissionReplicaSet.test.js#L142-L145) | Same pattern: mocks `storageService.uploadFile` returning string `key` without draining `fileStream`. | Same mock-update requirement if `submitResponse` consumes `{ payloadSize, payloadHash }` from `uploadFile`. |
| [`durableS3OrphanRecovery.test.js:75-78, 768-771, 926-937`](file:///Users/anurag/Developer/paperless/server/src/controllers/durableS3OrphanRecovery.test.js#L75-L78) | Same pattern: mocks `storageService.uploadFile` returning string `key` without draining `fileStream`. | Same mock-update requirement if `submitResponse` consumes `{ payloadSize, payloadHash }` from `uploadFile`. |
| [`storageJournalIntegration.test.js:74-103, 469-471, 619, 874`](file:///Users/anurag/Developer/paperless/server/src/controllers/storageJournalIntegration.test.js#L74-L103) | Proxies `storageService.uploadFile` to `DeterministicStorageFaultAdapter.uploadFile` (supports streams, returns string `key` when `options.returnMetadata` is falsy). | Affected if callers or assertions expect `{ key, payloadSize, payloadHash, etag }` from `storageService.uploadFile` (or if adapter returns string when `submitResponse` expects object). |
| [`formController.test.js:2893`](file:///Users/anurag/Developer/paperless/server/src/controllers/formController.test.js#L2893) | `vi.spyOn(storageService, 'uploadFile')` asserting `not.toHaveBeenCalled()`. | Unaffected. |
| [`recoveryVerifier.test.js:1366, 1702, 1726`](file:///Users/anurag/Developer/paperless/server/src/utils/recoveryVerifier.test.js#L1695-L1730) | Calls `storageService.uploadFile(Buffer.from('test'), ...)` expecting 503 barrier rejection (`MUTATION_ADMISSION_CLOSED`, `INSTANCE_FENCED`). | Unaffected (rejects in `assertStorageMutationAllowed` before payload handling). |
| [`S3StorageProviderMinioConformance.test.js:81, 137, 305, 309, 320`](file:///Users/anurag/Developer/paperless/server/src/services/S3StorageProviderMinioConformance.test.js#L297-L314)<br>[`minioTestHelper.test.js:109`](file:///Users/anurag/Developer/paperless/server/src/testUtils/minioTestHelper.test.js#L109)<br>[`minioIntegration.test.js:83, 105...`](file:///Users/anurag/Developer/paperless/server/src/controllers/minioIntegration.test.js#L83-L106)<br>[`storageLifecycleMinioE2E.test.js:201, 321...`](file:///Users/anurag/Developer/paperless/server/src/controllers/storageLifecycleMinioE2E.test.js#L201-L215) | Direct tests of `S3StorageProvider.uploadFile()` and `uploadBuffer()` (`Conforms` checks `expect(resA).toBe(keyA)` when `returnMetadata` is omitted, and checks `{ key, etag }` when `returnMetadata: true`). | Unaffected **provided** `S3StorageProvider` retains its existing `returnMetadata` conditional return contract (`string` by default, `{ key, etag }` when `returnMetadata: true`). |
