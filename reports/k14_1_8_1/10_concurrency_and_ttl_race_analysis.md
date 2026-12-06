# Concurrency and TTL Race Analysis

- **Pre-K.14.1.7 App Instances:** Must be drained/upgraded before final migration verification so old instances cannot re-introduce `COMMITTED` records with finite `vacuumAt`.
- **TTLMonitor Race:** `TTLMonitor` (~60s) can delete already-expired `COMMITTED` records concurrently with migration; bounded `_id` batching reduces lock contention and enables resumability.
