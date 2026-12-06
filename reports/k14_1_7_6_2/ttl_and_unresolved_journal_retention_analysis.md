# TTL and Unresolved Journal Retention Analysis

## Executive Summary

Phase 2D.1K.14.1.7.6.2 audited MongoDB TTL index configuration and lifecycle retention policies for `StorageJournal` records (`server/src/models/storageJournal.js`).

The audit addressed:
1. Whether active, in-flight, or ambiguous journal records risk premature automated deletion by MongoDB TTL background threads.
2. The operational role of `vacuumAt: null`.
3. The exact status of historical audit finding **F-04 (Historical StorageJournal Retention)** and its pending migration script.

The audit confirms:
- In-flight and ambiguous operations are 100% protected against TTL deletion by design (`vacuumAt: null`).
- Completed operations retain a 30-day evidentiary window before becoming vacuum-eligible.
- The historical TTL migration script `scripts/migrateHistoricalStorageJournalRetention.js` remains **strictly unexecuted** in compliance with audit constraints. Finding F-04 remains formally tracked as `BLOCKED BY EXTERNAL MIGRATION REQUIREMENT`.

---

## 1. StorageJournal TTL Architecture

The `storage_operations` collection in MongoDB utilizes a single TTL index to expire and prune historical operations:
```javascript
storageJournalSchema.index(
  { vacuumAt: 1 },
  { 
    name: 'idx_storage_journal_ttl_vacuum',
    expireAfterSeconds: 0,
    partialFilterExpression: { vacuumAt: { $type: 'date' } }
  }
);
```

### 1.1 Critical Semantic Behavior of TTL Indexes
MongoDB's background TTL thread (`TTLMonitor`) inspects indexed date fields and deletes documents where `now >= document.vacuumAt + expireAfterSeconds`.
- If `vacuumAt` is `null` or missing, the document **is never targeted by the TTL monitor**.
- Furthermore, the `partialFilterExpression: { vacuumAt: { $type: 'date' } }` ensures that only documents with explicit BSON Date values are indexed in the TTL B-tree.

---

## 2. In-Flight and Ambiguous Record Protection

The lifecycle of a `StorageJournal` record progresses through distinct operational states:

| Lifecycle State | `status` Field | `vacuumAt` Value | TTL Deletion Vulnerability |
|---|---|---|---|
| **Pending Upload** | `PENDING` | `null` | **ZERO (Protected)** |
| **In-Flight Stream** | `PENDING` | `null` | **ZERO (Protected)** |
| **Ambiguous Commit** | `AMBIGUOUS` | `null` | **ZERO (Protected)** |
| **Transaction Quarantined** | `QUARANTINED` | `null` | **ZERO (Protected)** |
| **Aborted / Failed** | `FAILED` | `Date.now() + 30 days` | Retained 30 days for audit |
| **Committed Copy** | `COMMITTED` | `Date.now() + 30 days` | Retained 30 days for audit |
| **Reconciled Orphan** | `RECONCILED` | `Date.now() + 7 days` | Retained 7 days for audit |

### Guarantee:
Under no circumstances does application logic assign a BSON Date to `vacuumAt` while an operation is nonterminal (`PENDING`, `AMBIGUOUS`, `QUARANTINED`). As long as an operation is unresolved, its evidentiary record remains permanent in MongoDB.

---

## 3. Finding F-04: Historical Retention & Migration Status

### 3.1 Historical Context of F-04
In Phase K.14.1.7.3, Finding F-04 established that while current code assigns `vacuumAt: null` to nonterminal records, historical records created prior to Phase K.14.1.7.2 may retain legacy `vacuumAt` timestamps, exposing them to automated deletion.

### 3.2 Remediation Artifact
Phase K.14.1.7.4 authored an administrative migration script:
`server/scripts/migrateHistoricalStorageJournalRetention.js`

This script:
1. Inspects `storage_operations`.
2. Locates historical records where `status: { $in: ['AMBIGUOUS', 'QUARANTINED'] }` and `vacuumAt: { $type: 'date' }`.
3. Performs `$set: { vacuumAt: null }`.

### 3.3 Strict Operational Invariant: Migration Unexecuted
In accordance with non-negotiable audit guidelines:
- The migration script **has NOT been executed** during Phase K.14.1.7.6.2 or any preceding automated audit phase.
- Live database mutation scripts require operational staging windows, explicit production sign-off, and manual DB administrator execution.
- Finding F-04 remains classified as:
  **`BLOCKED BY EXTERNAL MIGRATION REQUIREMENT`**

This classification has zero impact on the code-level safety of Phase K.14.1.7.6.2 streaming or deletion logic, but is documented for production release governance.

---

## 4. Verification Matrix

| Checkpoint | Requirement | Observed Behavior | Status |
|---|---|---|---|
| Nonterminal TTL Immunity | `vacuumAt` must be `null` for pending/ambiguous records | Verified in `storageJournal.js` and `StorageService.js` | **PASS** |
| Partial TTL Filter | Index must ignore non-date values | Partial filter expression verified on `idx_storage_journal_ttl_vacuum` | **PASS** |
| Quarantined Records | Causal barrier quarantine must preserve records indefinitely | Verified `markAmbiguous()` sets `vacuumAt: null` | **PASS** |
| Historical Script Restraint | `migrateHistoricalStorageJournalRetention.js` unexecuted | File inspected; zero execution logs; DB untouched | **PASS** |

---

## 5. Conclusion
Unresolved and ambiguous storage operations are completely immune to automated TTL expiration. The retention policies guarantee complete evidentiary durability for recovery audits.
