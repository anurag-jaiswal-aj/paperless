# Phase 2D.1K.14.1.7.6.1: Deliverable 06 — Runtime & SDK Version Verification

## 1. Verified Runtime & Core Dependencies

The Node.js runtime and dependency tree were independently verified through package manifests and runtime introspection:

- **Node.js Runtime**: `v24.10.0` (Darwin arm64)
- **AWS SDK Client S3**: `@aws-sdk/client-s3@3.1146.0` (`server/package.json:20`, `server/node_modules/@aws-sdk/client-s3/package.json:3`)
- **Smithy HTTP Handler**: `@smithy/node-http-handler@4.12.1` (`server/node_modules/@smithy/node-http-handler/package.json:3`)
- **Smithy Core Middleware**: `@smithy/core@3.35.1` (`server/node_modules/@smithy/core/package.json:3`)
- **AWS SDK Checksums**: `@aws-sdk/checksums@3.1001.1` (`server/node_modules/@aws-sdk/checksums/package.json:3`)
- **MongoDB Driver**: `mongodb@6.12.0` / `mongoose@8.9.2`
- **Test Harness**: `vitest@5.0.3` / `supertest@7.0.0` / `mongodb-memory-server@10.1.3`

## 2. Invariant Verification

1. `@aws-sdk/client-s3@3.1146.0` declares `Body?: StreamingBlobTypes | undefined` where `StreamingBlobTypes` resolves to `stream.Readable` on Node.js runtimes.
2. `@smithy/node-http-handler@4.12.1` natively routes streaming bodies via `body.pipe(httpRequest)` in `write-request-body.js:36`.
3. `@smithy/core@3.35.1` retry middleware detects non-replayable streams via `isStreamingPayload(request)` and immediately disables automated retries on failure.
