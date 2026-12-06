# Schema and TTL Index Audit

- **Mongoose Model:** `'StorageJournal'` (`server/src/models/storageJournal.js:468-469`)
- **Collection Name:** `'storage_operations'` (`storageJournal.js:146`)
- **TTL Index:** `idx_storage_journal_ttl_vacuum` on `{ vacuumAt: 1 }` with `{ expireAfterSeconds: 0 }` (`storageJournal.js:195-198`)
- **Schema Default:** `vacuumAt: { type: Date, default: null }` (`lines 136-139`)
- **Runtime Production Index / Counts:** `NOT VERIFIED` (read-only local audit).
