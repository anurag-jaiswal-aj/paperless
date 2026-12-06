# Deliverable 7: `storage_journal_ttl_audit.md`
# Domain 4: `StorageJournal` TTL Index, BSON Semantics & Historical Data Audit

**Phase:** Phase 2D.1K.14.1.7.3 (Independent Implementation Closure & Production Safety Audit)  
**Audit Timestamp:** 2026-11-25T10:45:00+05:30  
**Auditor:** Agent D (StorageJournal Retention and Recovery Completeness Auditor — Strictly Read-Only)  
**Audit Status:** Complete & Verified  

---

## 1. Existing MongoDB TTL Index Definition

The `StorageJournal` model defines a TTL index on the `vacuumAt` field in `server/src/models/storageJournal.js`:

```javascript
// server/src/models/storageJournal.js:195-198
storageJournalSchema.index(
  { vacuumAt: 1 },
  { name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 }
);
```

- **Exact Index Name:** `idx_storage_journal_ttl_vacuum`
- **Indexed Field Specification:** `{ vacuumAt: 1 }`
- **Expiration Setting:** `expireAfterSeconds: 0`
- **Engine Behavior:** MongoDB's background `TTLMonitor` thread wakes up periodically (by default every 60 seconds) and purges documents where `vacuumAt <= new Date()`.

---

## 2. BSON Semantics of `vacuumAt: null` in MongoDB TTL Indexes

Under official MongoDB WiredTiger engine specifications:
> *"TTL indexes expire documents after the specified number of seconds has passed since the indexed field value; that is, the expiration threshold is the field's value plus the specified number of seconds. If the field in a document is not a date or an array that contains a date, the document will not expire. If the field does not exist in a document, the document will not expire."*

When a document has `vacuumAt: null` or the field is absent:
1. The BSON type of `null` is `BSON Type 10 (0x0A: Null)`.
2. The BSON type of a Date is `BSON Type 9 (0x09: UTC Datetime)`.
3. The `TTLMonitor` ignores non-date fields, including BSON Null, strings, booleans, and numbers.
4. Therefore, documents with `vacuumAt: null` **never expire** and are completely immune to TTL deletion by MongoDB's `TTLMonitor`.

---

## 3. Comprehensive Inventory of All Code Paths Assigning `vacuumAt`

Every occurrence of `vacuumAt` across `server/src/` was forensically audited:

| Source File & Line | Invoking Method | Status / Operation | `vacuumAt` Value Assigned | Retention Horizon | Audit Assessment |
|---|---|---|---|---|---|
| `server/src/models/storageJournal.js:214` | `recordIntent()` | `PENDING` | `null` | Indefinite until settled | **SAFE** |
| `server/src/models/storageJournal.js:335` | `commitInTransaction()` | `COMMITTED` | `vacuumAt` parameter (default `null`) | **Permanent (TTL-immune)** | **REMEDIATED (for new records)** |
| `server/src/models/storageJournal.js:411-414` | `markCompensated()` | `COMPENSATED` | `(typeof vacuumHours === 'number' && vacuumHours > 0) ? new Date(now + vacuumHours*3600*1000) : null` | Caller-dependent (default 24h) | **CONDITIONAL** |
| `server/src/models/storageJournal.js:445` | `markAbandoned()` | `ABANDONED` | `new Date(now.getTime() + vacuumHours * 3600 * 1000)` | 24 Hours default | **EPHEMERAL (Purged after 24h)** |
| `server/src/services/storageReconciliationService.js:221` | `reconcileUploadOrCopy()` | `COMPENSATED_404` | `null` (explicitly passes `vacuumHours: null`) | **Permanent (TTL-immune)** | **REMEDIATED & SAFE** |
| `server/src/services/storageReconciliationService.js:444` | `reconcileUploadOrCopy()` | `COMPENSATED` (Zombie blob) | `new Date(now + 24*3600*1000)` (`vacuumHours` omitted, defaults to 24) | 24 Hours | **DEFECT / EPHEMERAL: Purged after 24h** |
| `server/src/services/storageReconciliationService.js:320` | `reconcileUploadOrCopy()` | `ABANDONED` (Collision) | `new Date(now + 24*3600*1000)` (defaults to 24h) | 24 Hours | **EPHEMERAL: Purged after 24h** |
| `server/src/services/storageReconciliationService.js:499` | `reconcileDelete()` | `ABANDONED` (Response exists) | `new Date(now + 24*3600*1000)` (defaults to 24h) | 24 Hours | **EPHEMERAL: Purged after 24h** |
| `server/src/services/StorageService.js:410` | `deleteFile()` | `CONFIRMED` | `new Date(Date.now() + 7 * 24 * 3600 * 1000)` | 7 Days | **EPHEMERAL: Purged after 7 days** |
| `server/src/services/StorageService.js:509` | `deleteFiles()` | `CONFIRMED` | `new Date(Date.now() + 7 * 24 * 3600 * 1000)` | 7 Days | **EPHEMERAL: Purged after 7 days** |
| `server/src/utils/submissionReservationManager.js:1387` | `performStagingCleanup()` | `CONFIRMED` (Original `PUT_OBJECT`) | `new Date(postCleanupNow.getTime() + 7 * 24 * 3600 * 1000)` | 7 Days | **EPHEMERAL: Purged after 7 days** |

---

## 4. Verification of `vacuumHours: null` Behavior

In `server/src/models/storageJournal.js:411-414`:
```javascript
vacuumAt:
  typeof vacuumHours === 'number' && vacuumHours > 0
    ? new Date(now.getTime() + vacuumHours * 3600 * 1000)
    : null
```
- When `vacuumHours === null`, `typeof vacuumHours === 'number'` evaluates to `false`. Therefore, `vacuumAt` is set to `null` (permanent retention).
- When `vacuumHours === 0`, `vacuumHours > 0` evaluates to `false`. Therefore, `vacuumAt` is set to `null`.
- **However**, in `markAbandoned()` (`storageJournal.js:445`):
  ```javascript
  vacuumAt: new Date(now.getTime() + vacuumHours * 3600 * 1000)
  ```
  `markAbandoned()` does **not** check `typeof vacuumHours === 'number'`. If `vacuumHours: null` were passed, JavaScript computes `null * 3600 * 1000 === 0`, resulting in `new Date(now.getTime())`, triggering immediate expiration!

---

## 5. Architectural Distinction: Application Code vs Existing Database State

A strict architectural distinction must be maintained across four tiers:

### Tier 1: Application Code Retention Logic
- New live submissions committing via `commitInTransaction()` receive `vacuumAt: null`.
- 404 prophylactic compensation records receive `vacuumAt: null`.
- However, all deletion tombstones (`deleteFile`, `deleteFiles`), staging cleanup records, zombie compensations, and abandoned records still have active TTL timers (24 hours to 7 days) armed by application code.

### Tier 2: Existing Database Index Behavior
- The index `idx_storage_journal_ttl_vacuum` on `{ vacuumAt: 1 }` with `expireAfterSeconds: 0` remains actively defined in the Mongoose schema.
- As long as this index exists, MongoDB's `TTLMonitor` background thread scans the index every 60 seconds and deletes every document whose `vacuumAt` is a Date less than or equal to `new Date()`.

### Tier 3: Historical Record State
- Documents written prior to the K.14.1.7.2 remediation (under Phase K.14.1.7 where `commitInTransaction` armed `vacuumAt: now + 7 days`) have absolute dates stored in MongoDB.
- Code changes in application source files have **zero retroactive effect** on data already stored in MongoDB collections.
- Without database migration, existing historical committed records will continue to be deleted as their 7-day deadlines expire.

### Tier 4: Required Deployment Migration
To prevent permanent data loss of historical evidence, every production deployment or upgrade must execute an operational migration script:
```javascript
// Migration: Strip vacuumAt from all COMMITTED records
db.storage_operations.updateMany(
  { status: 'COMMITTED', vacuumAt: { $ne: null } },
  { $set: { vacuumAt: null } }
);

// Optional: Retain compensation and deletion tombstones permanently
db.storage_operations.updateMany(
  { status: { $in: ['COMPENSATED', 'CONFIRMED'] }, vacuumAt: { $ne: null } },
  { $set: { vacuumAt: null } }
);
```

---

## 6. Audit Verdict

1. **`vacuumAt: null` TTL Immunity:** **VERIFIED**. BSON Null does not expire under MongoDB TTL specification.
2. **New Committed Records:** **VERIFIED**. `commitInTransaction()` sets `vacuumAt: null` by default.
3. **Historical Records:** **VULNERABLE WITHOUT MIGRATION**. Historical records in MongoDB retain their expiration dates and will be deleted by `TTLMonitor` unless an operational migration script is executed.
4. **Deletions & Compensations:** **PARTIALLY EPHEMERAL**. Deletion tombstones (7 days) and zombie blob compensations (24 hours) continue to be purged under active application code paths.
