# Historical Record Lifecycle

| Journal State | Retention Requirement | TTL Eligible? | Evidence |
|---|---|---|---|
| `COMMITTED` | **Permanent (`vacuumAt: null`)** | **No** | `storageJournal.js:326-343`, `recoveryVerifier.js:1287-1320`, `prefixSweepService.js:125-146` |
| `PENDING` / `CREATED` | Permanent until transitioned | No | `storageJournal.js:214`, `quiescenceService.js:1253-1272` |
| `DISPATCHED` | Permanent until transitioned | No | `storageJournal.js:222-243` |
| `AMBIGUOUS` | Permanent until reconciled | No | `storageJournal.js:294-322` |
| `RECONCILING` | Permanent until terminal | No | `storageJournal.js:352-398` |
| `CONFIRMED` (Additions) | Permanent until `COMMITTED` | No | `storageJournal.js:245-292` |
| `CONFIRMED` (Deletions) | 7 days | Yes (7d) | `StorageService.js:643, 742` |
| `COMPENSATED` | 24h (or `null` for 404) | Yes (24h) | `storageJournal.js:400-432`, `storageReconciliationService.js:219-223, 444-447` |
| `ABANDONED` | 24h | Yes (24h) | `storageJournal.js:434-466`, `storageReconciliationService.js:320-323, 499-502` |
