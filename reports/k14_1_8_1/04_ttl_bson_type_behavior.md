# TTL BSON Type Behavior

- **Eligible:** BSON `Date` (type 9) and arrays containing at least one BSON `Date` (using the earliest `Date` element).
- **Ineligible (Never Expired):** `null`, missing field, String, Number, Boolean, Object, `[]`, and arrays without a BSON `Date`.
- **`expireAfterSeconds: 0`:** Documents expire when `vacuumAt <= now` (processed asynchronously by `TTLMonitor` ~every 60s).
