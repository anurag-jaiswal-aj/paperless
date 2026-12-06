# Phase 2D.1K.14.1.7.5: Deliverable 17 — Remaining Assumptions & Limitations

## 1. System Assumptions

1. **Storage Provider Stream Behavior**:
   - `S3StorageProvider.js` and mock providers consume readable streams sequentially from start to end without rewinding.
   - The stream provided to `uploadFile()` is read only once by the provider pipeline.

2. **Operating System Disk Semantics**:
   - Multer saves multipart upload files to temporary disk storage (`os.tmpdir()`) with unique, random filenames before dispatching the request to the controller.
   - The file at `file.path` is opened once by `fs.createReadStream()` and streamed into `StorageService.uploadFile()`.
   - File deletion in `finally` blocks via `fs.unlink()` operates after all streams have finished or errored.

3. **Cryptographic Primitives**:
   - Node.js native `crypto.createHash('sha256')` is deterministic, collision-resistant, and thread-safe.
   - Hex-encoded digests conform strictly to lowercase 64-character SHA-256 strings.

---

## 2. Operational Limitations

1. **Stream Rewindability**:
   - Standard Node.js `fs.ReadStream` instances cannot be rewound after error or completion. If an upload fails mid-transfer, retrying requires opening a fresh stream from the source file. The application adheres to this constraint by failing the HTTP request and requiring the user or client to re-submit.

2. **Unexecuted Migration Script**:
   - As mandated by PROH-01 and phase authorization instructions, the historical storage journal TTL retention migration (`migrateHistoricalStorageJournalRetention.js`) remains strictly unexecuted against any production or staging database. It is validated as a dry-run operational script only.

3. **Multipart Threshold Boundaries**:
   - Files under the standard upload limit (5MB by default, configurable up to 10MB) are uploaded via standard S3 `PutObjectCommand`. For extremely large multi-gigabyte files requiring multipart upload managers, additional chunk-level hashing mechanisms would be required if multipart chunk retries are used. Under the current application limits, single-pass `PutObjectCommand` satisfies all requirements.
