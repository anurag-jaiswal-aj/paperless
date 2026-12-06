# M63.1 Performance, Scale & Failure Modes Report

## Resource & Concurrency Controls
- **Upload Admission Control**: `UPLOAD_ADMISSION_MAX_CONCURRENT` (default `10`), `UPLOAD_ADMISSION_MAX_QUEUE_SIZE` (default `50`), `UPLOAD_ADMISSION_QUEUE_TIMEOUT_MS` (default `30000`), `MAX_FILE_SIZE` (default `5242880`).
- **Node Heap Bound**: `NODE_OPTIONS=--max-old-space-size=256` configured in `docker-compose.yml`.
- **Durable Submission & Drain**: Covered by `durableDrainVerification.test.js`, `durableSubmissionLifecycle.test.js`, `quiescenceDisconnectDrain.test.js`, and `quiescenceShutdownOrder.test.js`.
- **Webhook Delivery**: `webhookWorker.js` enforces request timeouts and response body size limits (`webhookWorker.test.js` 4/4 passing).
