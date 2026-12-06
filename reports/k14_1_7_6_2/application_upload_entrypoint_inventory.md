# Phase 2D.1K.14.1.7.6.2: Deliverable 06 — Application Upload Entrypoint Inventory

## 1. Exhaustive Inventory of Production Upload Call Sites

An exhaustive inspection of the entire codebase was conducted to identify every path that triggers file uploads to storage:

| Entry Point Location | Ingress Route / Caller | Mechanism | Concurrency Controls | Target S3 Key Pattern |
|:---|:---|:---|:---|:---|
| `responseController.js:659` | `POST /api/responses/:formId` | HTTP Form submission with Multer disk staging | IP-based rate limiter (`submissionLimiter`: 50 req/hr). Sequential per-file loop ($N_{\text{req}} = 1$). No admission gate. | `staging/forms/:formId/:leaseId/:fileId.:ext` |
| `responseController.js:730` | `POST /api/responses/:formId` | Promotion of staged files via `copyFile()` | Strictly sequential within submission request. | `forms/:formId/responses/:fileId.:ext` |
| Direct Unit & Integration Tests | Test suites (e.g. `uploadToctouAndProvenance.test.js`) | Direct invocation of `storageService.uploadFile()` | Isolated to test runner (`MongoMemoryReplSet` / mock S3). | `test/:uuid.ext` |

## 2. Ingress & Admission Pipeline Flow

```
[Client HTTP Request]
        │
        ▼
[Express Rate Limiter: submissionLimiter (50 req/hr per IP+form)]
        │
        ▼
[Multer Middleware: Disk Staging (/tmp/upload-*.tmp), maxUploadFileSize: 5MB]
        │
        ▼
[responseController.submitResponse]
        │
        ▼
[Sequential File Loop: for (const item of filesToUpload)]
        │
        ▼
[fs.createReadStream(item.file.path)]
        │
        ▼
[StorageService.uploadFile(stream, stagingKey, ...)]
        │
        ▼
[HashingByteCounterTransform] -> [PutObjectCommand] -> [@smithy/node-http-handler]
                                                               │
                                                               ▼
                                                  [maxSockets = 50 Socket Pool]
```

## 3. Key Findings

1. **Only One Production HTTP Upload Path**: `responseController.submitResponse` is the exclusive production route that ingests file uploads.
2. **Sequential Multi-File Ingestion**: If a user submits multiple files in a single form response, they are uploaded strictly sequentially via a `for` loop. At no point does a single request upload multiple files concurrently.
3. **No Direct Background Ingestion**: Background jobs (reconcilers, sweepers) only perform reads, metadata CAS operations, and prophylactic deletes; they never upload user files.
