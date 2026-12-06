# Agent E Report — Independent Red-Team Review (Phase K.14.1.8)

**Agent Role:** Independent Red-Team Reviewer  
**Mode:** Strictly Read-Only Audit (zero DB connections, zero migrations executed, zero source/test/config edits)  
**Target Migration:**  
```js
db.storage_operations.updateMany(
  { status: 'COMMITTED', vacuumAt: { $ne: null } },
  { $set: { vacuumAt: null } }
)
```

---

## Verdict

**`CONDITIONALLY READY — OPERATIONAL FACTS REQUIRED`**

The proposed predicate, target collection, and index semantics are sound and idempotent, and the migration directly addresses the F-04 historical retention bug. However, authorization for production execution should be conditioned on obtaining live runtime counts/index state, confirming no pre-K.14.1.7 writers remain active, using bounded batching instead of an unbounded `updateMany`, and capturing a pre-migration export if change-control requires rollback.

---

## Red-Team Challenge & Verification

### 1. Collection & Index Identity — **VERIFIED**
- **Model & Collection:** `StorageJournal` (`server/src/models/storageJournal.js:468-469`) maps to collection `storage_operations` (`server/src/models/storageJournal.js:146`).
- **TTL Index:** `idx_storage_journal_ttl_vacuum` on `{ vacuumAt: 1 }` with `{ expireAfterSeconds: 0 }` (`server/src/models/storageJournal.js:195-198`).
- **Null Semantics:** `vacuumAt` is defined as `{ type: Date, default: null }` (`lines 136-139`). In MongoDB, TTL indexes do not expire documents where the indexed field is `null` or missing.

### 2. Predicate Safety (`{ status: 'COMMITTED', vacuumAt: { $ne: null } }`) — **VERIFIED SAFE**
- **Unsafe records:** Does **not** touch `CONFIRMED` deletion records (e.g., `StorageService.js:643, 742`, which intentionally arm a 7-day `vacuumAt`), nor `COMPENSATED`/`ABANDONED` records that should be vacuumed.
- **Missed states:** `StorageJournal.commitInTransaction` (`server/src/models/storageJournal.js:324-350`) transitions records to `COMMITTED` with `vacuumAt = null` in K.14.1.7+. No other terminal live-attachment state requires `vacuumAt: null`.

### 3. Idempotency — **VERIFIED**
- Setting `vacuumAt: null` on `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` is strictly idempotent: once updated, a document no longer matches the predicate on subsequent runs.

### 4. Concurrency & Timing Races — **RISK IDENTIFIED**
- **TTLMonitor Deletion Race (~60s):** MongoDB's `TTLMonitor` runs roughly every 60 seconds and deletes any document where `vacuumAt <= now`. Any pre-K.14.1.7 `COMMITTED` document whose `vacuumAt` has already elapsed (or elapses before migration) can be permanently deleted before the migration runs.
- **Pre-Fix App Write Race:** If any pre-K.14.1.7 application instance is still running during or after the migration, it can continue writing `COMMITTED` records with a non-null `vacuumAt`. All writers must be on K.14.1.7+ before declaring the migration final (otherwise a post-deploy re-run is required).

### 5. Bounded Batching vs. Unbounded `updateMany` — **PREFER BOUNDED BATCHING**
- An unbounded `updateMany` on a large production `storage_operations` collection risks replication lag, WiredTiger cache pressure, and prolonged write-ticket contention.
- **Recommendation:** Execute in bounded `_id`-ordered batches (e.g., 500–1,000 documents per batch with a brief pause) rather than a single unbounded `updateMany`.

### 6. Reversibility / Rollback — **IRREVERSIBLE WITHOUT EXPORT**
- Overwriting `vacuumAt` with `null` destroys the original `Date` value; it cannot be reconstructed post-hoc.
- While rolling back to a finite `vacuumAt` would re-introduce the data-loss bug, if operational change-control requires rollback capability, a pre-migration export/ledger of matching `(_id, vacuumAt)` pairs must be captured first.

### 7. Recovery Evidence Loss (`recoveryVerifier.js`) — **VERIFIED**
- `server/src/utils/recoveryVerifier.js:1278-1317` cross-checks committed `Response` attachments against `StorageJournal` (`status === 'COMMITTED'`). If `TTLMonitor` deletes a `COMMITTED` journal entry, `recoveryVerifier.js` fails closed with `DIAGNOSTIC_CODES.UNJOURNALED_OBJECT_DETECTED` (a false-positive `FAIL` on an otherwise valid committed response).
- Note also the `MAX_MONGO_BYTES = 100 * 1024 * 1024` (100 MB) resource limit in `recoveryVerifier.js:92, 429`.

### 8. Production Unknowns — **`NOT VERIFIED` (Read-Only Audit)**
The following runtime facts cannot be verified without production DB access:
1. Exact count of `storage_operations` documents matching `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` (and how many already have `vacuumAt <= now`).
2. Live index state of `idx_storage_journal_ttl_vacuum` in production.
3. Current `TTLMonitor` status and whether any `COMMITTED` records have already been vacuumed.
4. Confirmation that zero pre-K.14.1.7 app instances remain active.
