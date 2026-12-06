# Runtime and SDK Version Verification — Phase 2D.1K.14.1.7.5

## 1. Runtime Environment

- **Node.js Runtime:** `v24.10.0`
- **V8 Version:** `13.6.233.10-node.19`
- **Host OS:** macOS (Darwin arm64)
- **Monorepo Architecture:** Root contains shared developer tooling (ESLint, Prettier, Vitest); `server/` contains backend Express API.

## 2. Dependencies & SDK Versions

Inspection of `/Users/anurag/Developer/paperless/server/package.json` confirms:

| Dependency | Specified Version | Installed Version | Purpose |
| :--- | :--- | :--- | :--- |
| `@aws-sdk/client-s3` | `^3.1146.0` | `3.1146.0` | S3 API Client (`PutObjectCommand`, `CopyObjectCommand`, `HeadObjectCommand`, etc.) |
| `@aws-sdk/s3-request-presigner` | `^3.1146.0` | `3.1146.0` | S3 Presigned URL Generation |
| `multer` | `^2.5.0` | `2.5.0` | Multipart/form-data middleware |
| `mongoose` | `^8.24.10` | `8.24.10` | MongoDB ODM & Session Transactions |
| `express` | `^4.22.3` | `4.22.3` | Web framework |
| `uuid` | `^14.0.2` | `14.0.2` | UUID generation (`v4`) |
| `mongodb-memory-server` | `^11.3.0` | `11.3.0` | In-memory replica-set testing |
| `vitest` | `^5.0.3` | `5.0.3` | Test runner |

## 3. S3 SDK Capabilities and Streaming Behavior

1. **`@aws-sdk/client-s3` Version 3.1146.0:**
   - Standard Modular AWS SDK v3.
   - `PutObjectCommand` accepts `Body` as `Buffer`, `Uint8Array`, `Blob`, `string`, or Node.js `Readable` stream.
   - Node.js runtime HTTP handler (`@smithy/node-http-handler`) consumes `Readable` streams via standard chunked pipe or content-length streaming.
   - Client retry configuration is governed by `maxAttempts` parameter in `S3Client` options (set to `1` by default in `S3StorageProvider.js`, with fallback to `process.env.S3_MAX_ATTEMPTS`).

2. **Stream Consumption Mechanics:**
   - When `PutObjectCommand.Body` is a Node.js `Readable` stream, the SDK attaches stream listeners (`data`, `end`, `error`) and writes chunks to the HTTP request socket.
   - An unconsumed or transformed stream can be passed directly, provided the stream conforms to the standard Node.js `Readable` stream interface and respects backpressure.
