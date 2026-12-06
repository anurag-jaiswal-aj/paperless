# Agent A Report — Schema and TTL Index Audit

**Agent ID:** `3ab44500-48e9-4c57-9375-a8dcb9e2232b`
**Mode:** Strictly Read-Only Inspection

- **Model Name:** `'StorageJournal'` (`server/src/models/storageJournal.js:468-469`)
- **Collection Name:** `'storage_operations'` (`storageJournal.js:146`)
- **TTL Index:** `idx_storage_journal_ttl_vacuum` (`{ vacuumAt: 1 }, { expireAfterSeconds: 0 }`, `storageJournal.js:195-198`)
- **Default & Null Semantics:** `vacuumAt: { type: Date, default: null }` (`lines 136-139`). `null` = permanent TTL-immune retention.
- **Historical Deletion Risk:** Pre-K.14.1.7 `COMMITTED` records with non-null `vacuumAt` will still be deleted by `TTLMonitor` once `vacuumAt <= now`.
