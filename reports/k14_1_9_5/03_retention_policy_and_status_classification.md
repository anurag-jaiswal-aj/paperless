# 03 — Retention Policy and Status Classification

**Phase:** K.14.1.9.5  
**Source:** `server/src/models/storageJournal.js`, `server/src/services/StorageService.js`, `server/src/services/storageJournalRetentionMigrationService.js`

---

## 1. Status Classification Matrix

| Status | Migration-Eligible? | Retention Policy | Target `vacuumAt` | Worker-Mutable? |
|---|---|---|---|---|
| `COMMITTED` (historical `Date` `vacuumAt`) | **Yes** | Permanent | `null` | No (`claimForReconciliation` excludes `COMMITTED`) |
| `COMMITTED` (`vacuumAt: null`) | No | Permanent | `null` | No |
| `COMMITTED` (malformed non-Date `vacuumAt`) | No (reported in `malformedCount`) | Escalate | Unchanged | No |
| `PENDING`, `CREATED`, `DISPATCHED`, `AMBIGUOUS`, `RECONCILING` | No | Permanent until terminal | `null` | Yes (reconciler) |
| `CONFIRMED` (deletions in `StorageService.js:643, 742`) | No | Finite (7 days) | `Date` | Terminal |
| `COMPENSATED` | No | Finite (24h default) | `Date` | Terminal |
| `ABANDONED` | No | Finite (24h default) | `Date` | Terminal |

## 2. Verdict

Source-verified: only `COMMITTED` records with BSON `Date` `vacuumAt` are migrated; legitimate finite-retention records (`CONFIRMED` deletes, `COMPENSATED`, `ABANDONED`) remain eligible for `TTLMonitor` cleanup.
