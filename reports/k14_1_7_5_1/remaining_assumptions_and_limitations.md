# Phase 2D.1K.14.1.7.5.1: Deliverable 16 — Remaining Assumptions & Limitations

## 1. Architectural Assumptions & Boundaries

1. **Ingress Size Ceilings as Memory Guardrails**:
   - The system's memory safety relies entirely on upstream Multer limits (`maxUploadFileSize = 5 MB`, `maxUploadFiles = 10`) configured in `responseRoutes.js`.
   - `StorageService.normalizePayload()` operates without internal size limits, assuming all callers have validated or bounded stream length before calling `uploadFile()`.

2. **Sequential File Processing Assumption**:
   - `responseController.js:submitResponse` processes multi-file uploads sequentially in a loop (`for (const item of filesToUpload)`).
   - This prevents multiple 5 MB buffers from being simultaneously materialized for a single multi-file form submission.

3. **Storage Provider Sizing Ceiling**:
   - `S3StorageProvider.js` relies on `PutObjectCommand`, which AWS S3 limits to a maximum payload size of 5 GB for single-part uploads. Because application uploads are capped at 5 MB (or 10 MB), single-part uploads remain well within S3 limits.

---

## 2. Unresolved Subsystems & Operational Limitations

1. **Finding F-04 Historical StorageJournal Retention**:
   - **Status**: **OPERATIONALLY BLOCKED BY EXTERNAL MIGRATION REQUIREMENT**.
   - As mandated by prompt Section 8, the historical TTL migration script `migrateHistoricalStorageJournalRetention.js` was **not executed**.
   - Historical documents in `storage_operations` retaining `vacuumAt: Date` values remain exposed to TTL deletion until a live migration is separately authorized and executed.

2. **True Bounded-Memory Streaming**:
   - True bounded-memory streaming (Category A) where chunk-level backpressure directly throttles disk reads to S3 upload speed is **not implemented**.
   - To achieve Category A in a future phase, a genuine `stream.Transform` or pass-through hashing pipeline that pipes directly into an S3 multipart or chunked stream uploader without `Buffer.concat()` will be required.
