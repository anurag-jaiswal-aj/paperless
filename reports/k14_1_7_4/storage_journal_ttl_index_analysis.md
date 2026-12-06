# Phase 2D.1K.14.1.7.4 — Deliverable 5: StorageJournal TTL Index & BSON Semantics Analysis

**Document Identifier:** `reports/k14_1_7_4/storage_journal_ttl_index_analysis.md`  
**Phase:** 2D.1K.14.1.7.4 (CopyObject Recovery Provenance & Historical Journal Retention Remediation)  
**Execution Mode:** Production Implementation & Forensic Closure  
**Timestamp:** 2026-11-25T10:55:00+05:30  

---

## 1. Physical Index Specification

The `StorageJournal` model is persisted in the underlying MongoDB collection `storage_operations`.

In `server/src/models/storageJournal.js:196-198`, the index is defined as:
```javascript
storageJournalSchema.index(
  { vacuumAt: 1 },
  { name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 }
);
```

### Physical Index Properties:
- **Collection Name:** `storage_operations`
- **Index Name:** `idx_storage_journal_ttl_vacuum`
- **Key Pattern:** `{ vacuumAt: 1 }`
- **Options:** `{ expireAfterSeconds: 0 }`
- **Partial Filter:** None (non-sparse, universal coverage)

---

## 2. WiredTiger TTLMonitor Mechanics

MongoDB runs a background thread called `TTLMonitor` once every 60 seconds on the primary node of a replica set:

1. `TTLMonitor` issues an internal index scan on `{ vacuumAt: 1 }`.
2. It queries for documents where `vacuumAt <= ISODate(currentTime)`.
3. Matches are removed asynchronously in batches.

---

## 3. BSON Null Semantics & Permanent TTL Immunity

A critical property of MongoDB's BSON type system governs TTL evaluation:

- **BSON Type 9 (UTC Datetime):** The TTL index monitor evaluates only fields that contain a BSON date type (`Date` object).
- **BSON Type 10 (Null):** When `vacuumAt` is `null` (BSON Type 10), the `TTLMonitor` **completely ignores the document**.
- **Missing Field (Undefined):** If `vacuumAt` is absent or undefined, it is indexed as null or omitted depending on index sparsity; it is never evaluated by the TTL expiration comparator.

### Architectural Deduction:
Setting `vacuumAt: null` grants **perpetual immunity** from MongoDB's `TTLMonitor`. The document will remain in `storage_operations` indefinitely unless explicitly deleted by application code.

---

## 4. Evaluation of Alternative Index Strategies

| Strategy | Proposed Mechanism | Evaluation | Verdict |
| :--- | :--- | :--- | :--- |
| **Strategy A** | Drop `idx_storage_journal_ttl_vacuum` | Leaks ephemeral tombstones (e.g. 7-day deletion records, 24-hr abandoned reservations); violates Mongoose schema synchronization. | **REJECTED** |
| **Strategy B** | Replace with partial TTL index (`status: { $ne: 'COMMITTED' }`) | High-risk production DDL operation; causes schema drift with Mongoose; heavy IOPS during rebuild. | **REJECTED** |
| **Strategy C** | Clear `vacuumAt: null` in-place on committed records | Zero schema drift; 100% compliant with existing code; preserves tombstone pruning; immediate TTL immunity. | **ACCEPTED** |
