# TTLMonitor and Race Analysis

- **TTLMonitor:** MongoDB's background `TTLMonitor` runs ~every 60s on `idx_storage_journal_ttl_vacuum` (`expireAfterSeconds: 0`) and deletes documents where `vacuumAt <= now`. Setting `vacuumAt: null` makes documents permanently immune.
- **TTL Race:** Any `COMMITTED` record whose `vacuumAt` is already expired or expires before the migration reaches it can be deleted by `TTLMonitor` during the window.
- **Concurrent App Write Race:** Pre-fix app instances writing `COMMITTED` with non-null `vacuumAt` could race with the migration; upgrade all app instances first.
