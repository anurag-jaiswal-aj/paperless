# Fixture Execution Results

- **Command:** `node reports/k14_1_8_1/verify_predicates_disposable.mjs`
- **Exit Code:** `0`
- **MongoDB Version:** `8.2.6`
- **P2 (`{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }`):** `matchedCount: 4`, `matchedIds: ["F01","F02","F03","F11"]`, `run1Modified: 4`, `run2Matched: 0`, `run2Modified: 0`.
- **TTL Index:** Created `idx_storage_journal_ttl_vacuum` (`{ vacuumAt: 1 }`, `expireAfterSeconds: 0`) on `test_ttl_index`.
