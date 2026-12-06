# 01 — Test Architecture

Selected architecture:
- Real `StorageService` (`server/src/services/StorageService.js`).
- Real `StorageJournal` persistence and CAS transitions (`server/src/models/storageJournal.js`).
- `MongoMemoryReplSet` for replica-set transactions.
- Deterministic in-memory `s3Provider` spies (`uploadFile`, `copyFile`, `deleteFile`, `deleteFiles`, `headObject`) at the provider boundary instead of mocking `storageService` directly.
