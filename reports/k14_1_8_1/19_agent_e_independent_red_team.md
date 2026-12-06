# Agent E — Independent Red-Team Review (Phase K.14.1.8.1)

**Verdict:** `PREDICATE VERIFIED — READY FOR SEPARATE OPERATIONAL REVIEW`

## Scope & Evidence Inspected
- `reports/k14_1_8_1/verify_predicates_disposable.mjs` (MongoDB 8.2.6 disposable fixture verification)
- `server/src/models/storageJournal.js` (lines 1–471, `storageJournalSchema`, `idx_storage_journal_ttl_vacuum`, and `commitInTransaction`)

---

## Red-Team Challenge Findings

### 1. Is any document eligible for TTL deletion missed by `{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }`?
**No.**
- In `server/src/models/storageJournal.js` (lines 195–198), `idx_storage_journal_ttl_vacuum` is defined as `{ vacuumAt: 1 }` with `expireAfterSeconds: 0`.
- MongoDB's `TTLMonitor` only expires documents where `vacuumAt` is a BSON `Date` (type 9) or an array containing at least one BSON `Date`.
- In MongoDB, `{ vacuumAt: { $type: 'date' } }` matches both scalar BSON `Date` values (`F01`, `F02`, `F03`) and arrays containing a BSON `Date` (`F11: [expiredDate]`).
- Non-`COMMITTED` documents (`F13` `COMPENSATED`, `F14` `ABANDONED`, `F15` `AMBIGUOUS`, `F16` `DISPATCHED`, `F17` `CONFIRMED`) are intentionally excluded because `COMPENSATED` and `ABANDONED` rely on `TTLMonitor` for cleanup and in-flight states must not be altered.

### 2. Does `{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }` match any document that should not be modified?
**No.**
- `P2_type_date` (`{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }`) matched **only** `F01`, `F02`, `F03`, and `F11` (`matchedCount: 4`, `run1Modified: 4`).
- It cleanly excluded `COMMITTED` documents with `vacuumAt: null` (`F04`, `F18`), missing `vacuumAt` (`F05`, `F19`), and malformed non-Date types (`F06` String, `F07` Number, `F08` Boolean, `F09` Object, `F10` `[]`, `F12` `['not-a-date']`).
- By contrast, `P1_ne_null` (`{ status: 'COMMITTED', vacuumAt: { $ne: null } }`) matched 10 documents, unnecessarily mutating malformed non-Date documents `F06–F10` and `F12`.

### 3. Are any non-Date BSON types (String, Number, Boolean, Object, `[]`, `['not-a-date']`, `null`, missing) TTL-eligible?
**No.**
- MongoDB `TTLMonitor` ignores all non-Date BSON types, including String (`F06`), Number (`F07`), Boolean (`F08`), Object (`F09`), empty array `[]` (`F10`), array of non-Dates `['not-a-date']` (`F12`), `null` (`F04`, `F18`), and missing (`F05`, `F19`). None of these are TTL-eligible.

### 4. Is `{ status: 'COMMITTED', vacuumAt: { $type: 'date' } }` strictly idempotent?
**Yes.**
- On Run 1, `updateMany({ status: 'COMMITTED', vacuumAt: { $type: 'date' } }, { $set: { vacuumAt: null } })` modified 4 documents (`F01, F02, F03, F11`).
- On Run 2, `P2_type_date` matched 0 documents and modified 0 documents (`run2Matched: 0`, `run2Modified: 0`).

### 5. Are rollback limitations and concurrent pre-K.14.1.7 app write / `TTLMonitor` races accurately stated?
**Yes.**
- **Rollback limitation:** Overwriting `vacuumAt` to `null` in-place destroys the prior `Date` (or `[Date]`) value. A pre-migration ledger capturing `{ _id, operationId, vacuumAt }` is required if rollback of `vacuumAt` values is ever needed.
- **Concurrent pre-K.14.1.7 app write race:** Any pre-K.14.1.7 application instance still running concurrently can write new `COMMITTED` documents with a `Date` `vacuumAt` after the migration pass completes. All app instances must be on K.14.1.7+ (where `commitInTransaction` defaults `vacuumAt = null`) before the final migration pass.
- **`TTLMonitor` race:** MongoDB's background `TTLMonitor` (60s default interval) can delete already-expired `COMMITTED` documents (`vacuumAt <= now`) before the migration's `updateMany` executes.
