# Agent B Report — TTL Index Behavior

**Agent ID:** `2de6921f-b088-41a1-9d91-7cea5088aba9`
**Mode:** Strictly Read-Only Inspection

- Only BSON `Date` (type 9) or an array containing at least one BSON `Date` (using the earliest date) is eligible for TTL expiration under `idx_storage_journal_ttl_vacuum` (`expireAfterSeconds: 0`).
- `null`, missing fields, Strings, Numbers, Booleans, Objects, `[]`, and non-Date arrays are **never** expired by `TTLMonitor`.
