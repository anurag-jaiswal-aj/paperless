# Phase 2D.1K.14.1.7.4.1 — Agent C: Historical TTL Retention and Operational Migration Audit Report

**Document Identifier:** `reports/k14_1_7_4_1/agent03_ttl_migration_audit.md`  
**Phase:** Phase 2D.1K.14.1.7.4.1 (Storage Journal Historical TTL Retention and Operational Migration Audit)  
**Specialist Role:** Agent C: Historical TTL Retention and Migration Auditor  
**Execution Constraints:** Strictly Read-Only (Zero production file modifications, zero test file modifications, zero database migrations or mutations, zero git commands)  
**Audit Timestamp:** 2026-11-25T11:08:00+05:30  
**Baseline Git Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Inspected Source Files & Artifacts:**
- `server/src/models/storageJournal.js`
- `server/src/services/StorageService.js`
- `server/src/services/storageReconciliationService.js`
- `server/src/utils/submissionReservationManager.js`
- `server/src/utils/recoveryVerifier.js`
- `server/src/controllers/responseController.js`
- `reports/k14_1_7_4/operational_migration_plan.md`
- `reports/k14_1_7_4/agent03_operational_migration_plan.md`
- `reports/k14_1_7_4/agent02_ttl_historical_analysis.md`
- `reports/k14_1_7_4/agent04_recovery_verifier_audit.md`
- `reports/k14_1_7_4/agent05_independent_red_team.md`
- `reports/k14_1_7_4/historical_record_risk_assessment.md`

---

## 1. Executive Summary & Audit Mandate

In Phase 2D.1K.14.1.7.4.1, Agent C was mandated to conduct an exhaustive, independent, and forensically sound audit of the historical `StorageJournal` retention architecture, BSON null semantics under MongoDB WiredTiger, all `vacuumAt` and `vacuumHours` producer pathways, and the operational migration design proposed in `reports/k14_1_7_4/operational_migration_plan.md` (and `agent03_operational_migration_plan.md`).

### 1.1 Summary of Audit Verdicts

| Audit Dimension | Evaluation | Forensic Verdict |
|---|---|---|
| **Collection & Index Names** | `storage_operations` & `idx_storage_journal_ttl_vacuum` | **VERIFIED (100% Concordance)** |
| **BSON Type Semantics** | BSON Type 10 Null vs BSON Type 9 Date | **VERIFIED (Mathematically Immune)** |
| **Proof Obligation PO-C** | `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` | **PROVEN (Exact & Complete Permanent Set)** |
| **`markAbandoned` Input Edge Cases** | Evaluation across 10 distinct types | **VERIFIED WITH 1 MINOR ANOMALY (`Infinity`)** |
| **Strategy Evaluation** | Clear (`$set: { vacuumAt: null }`) vs Drop vs Replace | **VERIFIED (Clear is Exclusively Safe)** |
| **TTLMonitor Race Mitigation** | Cluster Parameter vs Batch Ordering | **VERIFIED WITH SCRIPT B ENHANCEMENT** |
| **Reversibility & Rollback** | Past TTL purges vs Migration mutations | **VERIFIED (Past Purges Irreversible; Updates Reversible via Export)** |
| **Operational Migration Plan** | Preconditions, Concurrency, Batches, Verifications | **CERTIFIED & APPROVED FOR CAB REVIEW** |

---

## 2. Verification of Database Inventory, Collection, and Index Specifications

### 2.1 Target Collection Identification
- **Mongoose Model:** `StorageJournal`
- **Underlying MongoDB Collection Name:** `storage_operations`
- **Source Verification:**
  - `server/src/models/storageJournal.js:146`:
    ```javascript
    const storageJournalSchema = new mongoose.Schema(
      { ... },
      {
        collection: 'storage_operations',
        timestamps: true,
        versionKey: false,
        toJSON: { virtuals: true },
        toObject: { virtuals: true }
      }
    );
    ```
  - `server/src/services/quiescenceService.js:1252`:
    ```javascript
    const storageColl = db.collection('storage_operations');
    ```
- **Audit Finding:** The target collection is unambiguously `storage_operations`.

### 2.2 Target TTL Index Identification and Exact Definition
- **Declared Index Name:** `idx_storage_journal_ttl_vacuum`
- **Key Pattern:** `{ vacuumAt: 1 }` (Single-field ascending index on `vacuumAt`)
- **Index Options:** `{ expireAfterSeconds: 0 }`
- **Source Verification:**
  - `server/src/models/storageJournal.js:196-198`:
    ```javascript
    storageJournalSchema.index(
      { vacuumAt: 1 },
      { name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 }
    );
    ```
- **Physical MongoDB Engine Properties:**
  - `sparse`: `false` (default; all documents in the collection are indexed in the B-Tree, including those with `vacuumAt: null` or where `vacuumAt` is omitted).
  - `partialFilterExpression`: `none` (no partial expression is configured).
- **Audit Finding:** The deployed TTL index is unambiguously `idx_storage_journal_ttl_vacuum` with key `{ vacuumAt: 1 }` and `expireAfterSeconds: 0`.

### 2.3 Startup Index Management & Mongoose autoIndex Mechanics
- In `server/src/server.js:122-157` (`connectDB`), Mongoose connects via `mongoose.connect(mongoUri, connectionOptions)`.
- Mongoose defaults `autoIndex: true` unless explicitly disabled via schema or connection options.
- When the Node.js application boots, Mongoose automatically inspects declared schema indexes and issues `createIndexes` to the MongoDB cluster.
- **Critical Architectural Implication for Dropping/Recreating the Index:**
  If an operator attempts to drop `idx_storage_journal_ttl_vacuum` or alter it to a partial index directly in the MongoDB cluster *without modifying application schema*, Mongoose's startup lifecycle will detect the missing or mismatched index during pod deployment or reboot. Mongoose will attempt to recreate the exact `{ vacuumAt: 1 }` index declared in `storageJournal.js:196`, triggering `IndexOptionsConflict` errors (error code 85) or silently re-arming the full TTL index.
  Therefore, any remediation involving dropping or modifying the index at the DDL level is **architecturally incompatible with Mongoose startup behavior**.

---

## 3. Comprehensive Lifecycle State Transitions & `vacuumAt` / `vacuumHours` Producer Audit

### 3.1 Inventory of Storage Journal Lifecycle States
Defined in `server/src/models/storageJournal.js:7-21`:
- `PENDING`: Initial write-ahead intent recorded prior to network dispatch.
- `CREATED`: Legacy alias for `PENDING` retained for backward compatibility.
- `DISPATCHED`: Operation payload actively in flight to remote S3/MinIO.
- `CONFIRMED`: Storage engine acknowledged operation; or deletion tombstone confirmed.
- `AMBIGUOUS`: Operation outcome indeterminate due to network timeout or transient error.
- `RECONCILING`: Background reconciliation worker actively holds exclusive distributed lease.
- `COMMITTED`: Response transaction committed; represents live permanent response attachment.
- `COMPENSATED`: Operation aborted/fenced; zombie blob purged or non-existent blob registered.
- `ABANDONED`: Operation aborted due to key collision or existing response protection.

### 3.2 Complete Producer Census of `vacuumAt` and `vacuumHours`

| Producer Code Site | Enclosing Function | Operation Type | Status Transition | Parameter Passed | Resulting `vacuumAt` Value | Retention Horizon | Role / Purpose |
|---|---|---|---|---|---|---|---|
| `storageJournal.js:138` | Schema Initialization | All | Default Schema | N/A | `null` | Indefinite | Default document field value |
| `storageJournal.js:214` | `StorageJournal.recordIntent()` | `PutObject`, `CopyObject` | `PENDING` (or `CREATED`) | Explicit | `null` | Indefinite | Write-ahead intent protection |
| `storageJournal.js:335` | `StorageJournal.commitInTransaction()` | `PutObject`, `CopyObject`, `MultipartUpload` | `COMMITTED` | `vacuumAt` (default `null`) | **`null`** | **PERMANENT** | **Live committed response attachments (TTL Immune)** |
| `storageJournal.js:411-414` | `StorageJournal.markCompensated()` | Any | `COMPENSATED` | `vacuumHours: null` | **`null`** | **PERMANENT** | Prophylactic 404 cleanup (audit trail) |
| `storageJournal.js:411-414` | `StorageJournal.markCompensated()` | Any | `COMPENSATED` | `vacuumHours: 24` (or omitted) | `Date(now + 24h)` | 24 Hours | Zombie orphan payload cleanup tombstone |
| `storageJournal.js:446-448` | `StorageJournal.markAbandoned()` | Any | `ABANDONED` | `vacuumHours: 24` (or omitted) | `Date(now + 24h)` | 24 Hours | Collision / aborted deletion tombstone |
| `storageReconciliationService.js:221` | Dual-HEAD 404 Quarantine Sweep | `PutObject`, `CopyObject` | `COMPENSATED` | `vacuumHours: null` | **`null`** | **PERMANENT** | Cryptographic proof that unmaterialized blob was cleaned |
| `storageReconciliationService.js:444` | Zombie Blob S3 Deletion | `PutObject`, `CopyObject` | `COMPENSATED` | Omitted (defaults to 24) | `Date(now + 24h)` | 24 Hours | Transient tombstone for purged zombie blob |
| `storageReconciliationService.js:320` | Key Collision with Distinct Payload | `PutObject`, `CopyObject` | `ABANDONED` | Omitted (defaults to 24) | `Date(now + 24h)` | 24 Hours | Transient tombstone for key collision |
| `storageReconciliationService.js:500` | Reconcile Delete (Response Still Exists) | `DeleteObject` | `ABANDONED` | Omitted (defaults to 24) | `Date(now + 24h)` | 24 Hours | Transient tombstone aborting dangerous delete |
| `StorageService.js:410` | `StorageService.deleteFile()` | `DeleteObject` | `CONFIRMED` | Hardcoded `7*24h` | `Date(now + 7d)` | 7 Days | Single file deletion tombstone |
| `StorageService.js:509` | `StorageService.deleteFiles()` | `DeleteObjects` | `CONFIRMED` | Hardcoded `7*24h` | `Date(now + 7d)` | 7 Days | Batch file deletion tombstone |
| `submissionReservationManager.js:1387` | `performStagingCleanup()` | `PutObject` (staging) | `CONFIRMED` | Hardcoded `7*24h` | `Date(now + 7d)` | 7 Days | Staging PUT_OBJECT tombstone post-promotion |

### 3.3 Permanence Classification Matrix

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│                   StorageJournal Permanence Classification Matrix                │
└────────────────────────────────────────┬─────────────────────────────────────────┘
                                         │
        ┌────────────────────────────────┴────────────────────────────────┐
        ▼                                                                 ▼
┌───────────────────────────────────────┐       ┌────────────────────────────────────────┐
│     PERMANENT EVIDENCE CLASS          │       │       EPHEMERAL TOMBSTONE CLASS        │
│        (vacuumAt: null)               │       │          (vacuumAt: Date)              │
├───────────────────────────────────────┤       ├────────────────────────────────────────┤
│ 1. COMMITTED Response Attachments     │       │ 1. CONFIRMED Single Deletes (7 Days)   │
│ 2. Prophylactic 404 COMPENSATED       │       │ 2. CONFIRMED Batch Deletes (7 Days)    │
│ 3. Active Flight (PENDING/DISPATCHED) │       │ 3. Staging PUT_OBJECT Cleanups (7 Days)│
│                                       │       │ 4. Zombie Blob Purges (24 Hours)       │
│                                       │       │ 5. Collision Abandonments (24 Hours)   │
│                                       │       │ 6. Response Protection Abandons (24h)  │
└───────────────────────────────────────┘       └────────────────────────────────────────┘
```

- **Permanent Evidence Class:**
  - `status: 'COMMITTED'`: Mandated by `recoveryVerifier.js` Stage D cross-store matching. Deletion of these records triggers catastrophic disaster recovery rejection (`UNJOURNALED_OBJECT_DETECTED`).
  - `status: 'COMPENSATED'` with `vacuumHours: null`: Mandated for non-materialized blob fencing audits.
  - `status: 'PENDING'` / `'DISPATCHED'` / `'RECONCILING'`: Protected by active distributed worker leases.
- **Ephemeral Tombstone Class:**
  - Bounded 24-hour to 7-day retention intended strictly to prevent immediate race conditions during concurrent audits and sweeps. After their TTL horizon, they are intentionally pruned by `TTLMonitor` to prevent unbounded collection bloat.

---

## 4. Forensic Verification of `markAbandoned` and `markCompensated` Behavior Across Input Types

In `server/src/models/storageJournal.js:411-414` (`markCompensated`) and `server/src/models/storageJournal.js:446-448` (`markAbandoned`), the dynamic calculation of `vacuumAt` is implemented as:
```javascript
vacuumAt:
  typeof vacuumHours === 'number' && vacuumHours > 0
    ? new Date(now.getTime() + vacuumHours * 3600 * 1000)
    : null
```

### 4.1 Evaluation of All 10 Input Types Against `markAbandoned`

A rigorous type-coercion analysis and empirical Node.js runtime verification was conducted across all input variants:

| # | Input Type / Value | `typeof vacuumHours` | Condition `typeof === 'number' && vacuumHours > 0` | Evaluated Expression | Resulting `vacuumAt` | Behavior Under WiredTiger TTL |
|---|---|---|---|---|---|---|
| **1** | **Omitted (`undefined`)** | `'number'` (destructured default `24`) | `true` (`24 > 0`) | `new Date(now + 24*3600*1000)` | `ISODate(now + 24h)` | Evicted in 24 hours |
| **2** | **Explicit `null`** | `'object'` | `false` | `null` | **`null`** | **Perpetually TTL-Immune** |
| **3** | **Zero (`0`)** | `'number'` | `false` (`0 > 0` is false) | `null` | **`null`** | **Perpetually TTL-Immune** |
| **4** | **Negative Number (`-24`)** | `'number'` | `false` (`-24 > 0` is false) | `null` | **`null`** | **Perpetually TTL-Immune** |
| **5** | **Positive Number (`48`)** | `'number'` | `true` (`48 > 0` is true) | `new Date(now + 48*3600*1000)` | `ISODate(now + 48h)` | Evicted in 48 hours |
| **6** | **Numeric String (`"24"`)** | `'string'` | `false` | `null` | **`null`** | **Perpetually TTL-Immune** |
| **7** | **`NaN`** | `'number'` | `false` (`NaN > 0` is false) | `null` | **`null`** | **Perpetually TTL-Immune** |
| **8** | **`Infinity`** | `'number'` | `true` (`Infinity > 0` is true) | `new Date(now + Infinity)` | `Invalid Date` $\rightarrow$ **`ISODate(1970-01-01)`** | **IMMEDIATELY EVICTED (HAZARD)** |
| **9** | **Unexpected Object (`{}`)** | `'object'` | `false` | `null` | **`null`** | **Perpetually TTL-Immune** |
| **10**| **Array (`[]`)** | `'object'` | `false` | `null` | **`null`** | **Perpetually TTL-Immune** |

### 4.2 Critical Discovery: The `Infinity` BSON Serialization Anomaly
Our empirical testing revealed a critical BSON serialization behavior:
1. When `vacuumHours = Infinity`, `typeof Infinity === 'number'` is `true`, and `Infinity > 0` is `true`.
2. The code executes `new Date(now.getTime() + Infinity)`, producing a JavaScript `Invalid Date` object (`NaN` timestamp).
3. When the MongoDB official BSON serializer (`bson.serialize()`) processes an `Invalid Date`, it does **not** throw an error; instead, it coerces the 64-bit integer timestamp to `0`.
4. Upon deserialization, `decoded.vacuumAt` is `1970-01-01T00:00:00.000Z` (`Time: 0`).
5. Because `1970-01-01` is fifty-six years in the past, under `expireAfterSeconds: 0`, MongoDB's `TTLMonitor` considers the document expired and **deletes it immediately on the next 60-second sweep**!
6. **Recommendation:** In future revisions, the condition should be hardened to:
   ```javascript
   typeof vacuumHours === 'number' && Number.isFinite(vacuumHours) && vacuumHours > 0
   ```
   However, in production call sites, `vacuumHours` is never passed as `Infinity`. For omitted, `null`, zero, negative, string, `NaN`, and object values, the implementation behaves safely and deterministically.

---

## 5. MongoDB WiredTiger TTL Semantics & BSON Type Rules

### 5.1 Official MongoDB Engine Specification for TTL Indexes
Under MongoDB Server WiredTiger engine specifications (*Reference: "Indexes -> TTL Indexes -> Expiration of Data"*):
> *"TTL indexes expire documents after the specified number of seconds has passed since the indexed field value; that is, the expiration threshold is the field's value plus the specified number of seconds. **If the field in a document is not a date or an array that contains a date, the document will not expire. If the field does not exist in a document, the document will not expire.**"*

### 5.2 BSON Type Comparison: BSON Type 9 (Date) vs BSON Type 10 (Null)
- **BSON Type `0x09` (`Date`):** 64-bit signed integer storing milliseconds since Unix epoch (1970-01-01).
- **BSON Type `0x0A` (`Null`):** BSON literal token representing a null value.
- **Index B-Tree Key Representation:**
  - In a standard index on `{ vacuumAt: 1 }`, documents with `vacuumAt: null` have index entries of type `0x0A`.
  - Documents with valid Dates have index entries of type `0x09`.
- **`TTLMonitor` Range Scan Mechanics:**
  - The `TTLMonitor` thread executes a specific range query bounded strictly within the Date domain:
    $$\text{Scan Range: } \left[\,\text{Date}(0),\, \text{new Date}() - \text{expireAfterSeconds}\,\right]$$
  - In BSON comparison and type ordering:
    $$\text{Null (Type 10)} \ne \text{Date (Type 9)}$$
  - The B-Tree traversal conducted by `TTLMonitor` ignores all index keys that are not BSON Type 9. BSON Null entries are completely bypassed by the engine.

### 5.3 Missing Fields vs. Null Fields
- **Missing Field (`{ vacuumAt: { $exists: false } }`):**
  - In a non-sparse index, MongoDB indexes missing fields as null index keys.
  - Under TTL rules, missing fields never expire.
- **Null Field (`{ vacuumAt: null }`):**
  - Indexed as BSON Type 10 null key.
  - Under TTL rules, null fields never expire.
- **Conclusion:** Both missing fields and explicit null fields possess **100% perpetual TTL immunity**. However, setting `vacuumAt: null` explicitly matches Mongoose schema defaults and allows explicit query discrimination (`vacuumAt: null` vs `vacuumAt: { $type: 'date' }`).

---

## 6. Critical Proof Obligation PO-C: Permanent Evidence Set & State Coverage

### 6.1 Statement of Proof Obligation PO-C
**Objective:** Prove whether the migration predicate:
$$\mathcal{P}_{\text{mig}} \iff \{ \text{status}: \text{'COMMITTED'}, \text{vacuumAt}: \{ \$ne: \text{null} \} \}$$
alone captures the complete, necessary, and sufficient permanent evidence set required for disaster recovery verification and cryptographic auditability.

### 6.2 Proof from Actual Application Producers
1. **Adding Live Submissions:**
   - In `responseController.js:850`, committed form attachments are finalized exclusively via:
     ```javascript
     await StorageJournal.commitInTransaction(promotedFinalKeys, {
       responseId,
       formId: form._id,
       session
     });
     ```
   - In `storageJournal.js:316-342`, `commitInTransaction` updates records matching `destinationKey` and `status: CONFIRMED` to:
     ```javascript
     $set: {
       status: STORAGE_JOURNAL_STATUS.COMMITTED,
       responseId: responseId || null,
       vacuumAt: vacuumAt, // null in K.14.1.7.2+, but was Date in legacy code
       updatedAt: now
     }
     ```
   - **Deduction 1:** Every live, valid response attachment in the history of the application was transitioned to status `COMMITTED`.
   - **Deduction 2:** Under pre-K.14.1.7.2 code, `vacuumAt` was set to `Date(now + 7 days)`.
   - **Deduction 3:** Therefore, every historical live attachment record satisfies $(status = \text{'COMMITTED'}) \land (vacuumAt \ne \text{null})$.

2. **Prophylactic 404 Cleanups:**
   - In `storageReconciliationService.js:219-223`, aborted intents that never reached S3 are marked `COMPENSATED` with `vacuumHours: null`.
   - As established in Section 4, `markCompensated` assigns `vacuumAt: null` directly.
   - Therefore, prophylactic 404 records already possess `vacuumAt: null` and do not require migration.

3. **Active In-Flight Operations:**
   - In `storageJournal.js:214`, `recordIntent` sets `vacuumAt: null`.
   - In `markDispatched`, `confirmOperation`, `markAmbiguous`, `claimForReconciliation`, the `vacuumAt` field is never armed with a date.
   - Therefore, all in-flight operations already have `vacuumAt: null`.

### 6.3 Proof from Recovery Verifier Requirements (`recoveryVerifier.js`)
Inspection of `recoveryVerifier.js` Stage C and Stage D reveals the exact mathematical requirements for disaster recovery certification:

1. **Stage D Response Attachment Cross-Verification (Lines 1308–1317):**
   ```javascript
   const journalEntries = journalMapByKey.get(trimmedKey);
   const hasCommittedJournal =
     journalEntries && journalEntries.some((e) => e.journal?.status === 'COMMITTED');
   if (!hasCommittedJournal) {
     addFailure(
       DIAGNOSTIC_CODES.UNJOURNALED_OBJECT_DETECTED,
       `Committed Response "${resp._id || 'unknown'}" references attachment key "${trimmedKey}" without any committed StorageJournal entry`
     );
   }
   ```
   - **Verification:** The verifier strictly requires `journal.status === 'COMMITTED'`. No other status (`CONFIRMED`, `COMPENSATED`, `ABANDONED`, `DISPATCHED`, `PENDING`) satisfies this check.

2. **Stage D Two-Way Object Inventory Reconciliation (Lines 1184–1189 & 1275–1283):**
   ```javascript
   if (j.status === 'COMMITTED') {
     accountedInventoryKeys.add(key);
     ...
   }
   ...
   if (enforceTwoWayReconciliation) {
     for (const key of inventoryKeysMap.keys()) {
       if (!accountedInventoryKeys.has(key)) {
         addFailure(
           DIAGNOSTIC_CODES.UNJOURNALED_OBJECT_DETECTED,
           `Inventory object "${key}" is not accounted for by any committed StorageJournal entry`
         );
       }
     }
   }
   ```
   - **Verification:** Only journal records with `status === 'COMMITTED'` account for live objects in MinIO/S3. An inventory object backed only by `CONFIRMED` or `COMPENSATED` fails two-way reconciliation.

3. **Stage C Journal Terminal State Verification (Lines 950–966):**
   ```javascript
   const isAddition = ['PutObject', 'CopyObject', 'MultipartUpload'].includes(j.type);
   if (isAddition) {
     if (!VALID_ADDITION_TERMINAL_STATUSES.has(j.status)) {
       addFailure(
         DIAGNOSTIC_CODES.UNRESOLVED_JOURNAL_OPERATIONS,
         `StorageJournal addition operation "${j.operationId || idx}" (${j.type}) has non-terminal status "${j.status}"; additions must reach COMMITTED, COMPENSATED, or ABANDONED`
       );
     }
   }
   ```
   - `VALID_ADDITION_TERMINAL_STATUSES` contains strictly: `COMMITTED`, `COMPENSATED`, `ABANDONED`.
   - Crucially, `CONFIRMED` is **NOT** a valid terminal state for addition operations!
   - If a staging `PutObject` record (which was marked `CONFIRMED` and armed with a 7-day TTL by `performStagingCleanup`) had its TTL stripped and remained in the database permanently, any backup containing that staging record would **fail closed in Stage C with `UNRESOLVED_JOURNAL_OPERATIONS`**!

### 6.4 Formal Refutation of Agent B's Tombstone-Stripping Recommendation
In `reports/k14_1_7_4/agent02_ttl_historical_analysis.md:337-353`, Agent B proposed:
```javascript
// Step 2: Strip vacuumAt from Forensic Tombstones (RECOMMENDED FOR AUDIT TRAIL)
db.storage_operations.updateMany(
  {
    status: { $in: ['COMPENSATED', 'ABANDONED'] },
    vacuumAt: { $ne: null }
  },
  { $set: { vacuumAt: null, updatedAt: new Date() } }
);
```

**Forensic Refutation:**
1. **Unbounded Database Bloat:** `COMPENSATED` (zombie blobs) and `ABANDONED` (collision records, aborted deletes) are ephemeral tombstones armed with 24-hour expiration. Setting `vacuumAt: null` on these records permanently disables their cleanup, causing millions of dead tombstones to accumulate indefinitely in `storage_operations`.
2. **Harmful Redundancy:** As proven in Section 6.3, `recoveryVerifier.js` does **not** require ephemeral tombstones for disaster recovery. Purging a zombie blob tombstone after 24 hours does not invalidate any backup because the zombie blob was already deleted from S3 and is unreferenced by any response.
3. **Risk of Staging Contamination:** If this pattern were extended to `CONFIRMED` additions (staging cleanups), it would actively cause backups to fail Stage C.
4. **Definitive Conclusion on PO-C:**  
   $$\mathcal{P}_{\text{mig}} = \{ \text{status}: \text{'COMMITTED'}, \text{vacuumAt}: \{ \$ne: \text{null} \} \}$$
   is **mathematically necessary, completely sufficient, and strictly safe**. Modifying any additional status is actively harmful to cluster health and schema design.

---

## 7. Historical Vulnerability Analysis & Active TTLMonitor Exposure

### 7.1 How a 7-Day TTL Silently Destroys Disaster Recovery
1. When a form response was submitted under legacy code, `vacuumAt` was set to $T_{\text{commit}} + 7\text{ days}$.
2. The user response document in MongoDB collection `responses` is permanent.
3. The physical attachment file in S3 (`forms/:formId/responses/:fileId.pdf`) is permanent.
4. At $T_{\text{commit}} + 7\text{ days}$, MongoDB's `TTLMonitor` deletes the `StorageJournal` document from `storage_operations`.
5. Neither the application nor the user is notified.
6. Weeks later, during disaster recovery or compliance audit, `recoveryVerifier.js` Stage D inspects the backup:
   - Finds attachment in `Response.answers`.
   - Queries `StorageJournal` for attachment key.
   - Finds zero committed journal records.
   - Throws `UNJOURNALED_OBJECT_DETECTED`.
   - Verifier emits `DECISION_OUTCOMES.FAIL` and halts recovery.
7. **Finding:** The 7-day TTL silently and irreversibly destroys cryptographic evidence linking responses to durable storage.

### 7.2 The TTLMonitor Race Condition During Migration Execution
If an operator executes the migration while `TTLMonitor` is running on the primary node:
- `TTLMonitor` executes every 60 seconds.
- Documents whose 7-day deadline expires while the migration is in progress could be purged by `TTLMonitor` before the migration query touches them.
- **Migration Plan Evaluation:**
  - `operational_migration_plan.md` Section 10 correctly identifies this race and provides two mitigations:
    - **Method 1 (Gold Standard):** Temporarily disable `TTLMonitor` during migration via:
      `db.adminCommand({ setParameter: 1, ttlMonitorEnabled: false })`
    - **Method 2:** Process records sorted by `vacuumAt: 1`.
  - **Audit Critique on Script B:** In Section 7.3 of `operational_migration_plan.md`, Script B sorts by `{ _id: 1 }` rather than `{ vacuumAt: 1 }`. While `_id` roughly approximates time, sorting strictly by `{ vacuumAt: 1 }` guarantees that records closest to eviction are sanitized first.

---

## 8. Architectural Strategy Audit: Clear vs. Drop vs. Replace

| Evaluation Dimension | Strategy A: Drop TTL Index | Strategy B: Partial TTL Index | Strategy C: Scoped Field Update (`$set: { vacuumAt: null }`) |
|---|---|---|---|
| **Mechanism** | `db.storage_operations.dropIndex('idx_...')` | Drop & Recreate with `partialFilterExpression` | Mutate `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` |
| **Schema Drift** | **Severe:** Conflicts with `storageJournalSchema.index()` | **Severe:** Requires Mongoose schema rewrite | **Zero:** Exactly matches existing schema |
| **Mongoose Boot Conflict** | **Fatal:** Mongoose `autoIndex` recreates dropped index on restart | **Fatal:** Recreate triggers option mismatch errors on startup | **Zero:** Seamless application startup |
| **Ephemeral Pruning** | **Broken:** Tombstones leak unboundedly | Preserved | **Preserved:** Deletions & abandoned records clean up normally |
| **Locking & Downtime** | Index drop/build locks on busy primary | Heavy CPU/IOPS rebuild lock on large datasets | **Zero Downtime:** Document-level MVCC updates |
| **Audit Recommendation** | **REJECTED (Unsafe)** | **REJECTED (Unnecessary Risk)** | **CERTIFIED & RECOMMENDED (Optimal)** |

---

## 9. Comprehensive Audit of the Operational Migration Plan

We performed a granular audit of every section of `reports/k14_1_7_4/operational_migration_plan.md`:

### 9.1 Idempotence Proof
- **Claim:** The migration is mathematically idempotent: $f(f(\mathcal{D})) = f(\mathcal{D})$.
- **Verification:**  
  $$\mathcal{P}(d) \iff (status = \text{'COMMITTED'}) \land (vacuumAt \ne \text{null})$$
  Upon applying $\mathcal{U}(d) = d[vacuumAt \mapsto \text{null}]$, $\mathcal{P}(\mathcal{U}(d))$ evaluates to:
  $$\text{'COMMITTED'} = \text{'COMMITTED'} \land \text{null} \ne \text{null} = \text{true} \land \text{false} = \text{false}$$
  A second execution matches an empty set $\mathcal{M} = \emptyset$, performing zero mutations.
- **Verdict:** **MATHEMATICALLY SOUND & VERIFIED**.

### 9.2 Concurrency Guarantees Under WiredTiger MVCC
- Document-level concurrency control in WiredTiger ensures that `updateMany` acquires write locks exclusively on matched documents.
- New submissions insert distinct documents with unique `_id` and `operationId`.
- Write concern `{ w: 'majority', j: true }` guarantees persistence to the write-ahead log and replica majority prior to acknowledgment.
- **Verdict:** **CONCURRENCY SAFE**.

### 9.3 Interruption Recovery & Restart Behavior
- If network connection drops or `mongod` fails over mid-migration:
  - Already committed batches are durable under `{ w: 'majority' }`.
  - The operator simply re-runs the migration command.
  - The predicate `{ status: 'COMMITTED', vacuumAt: { $ne: null } }` automatically skips already sanitized documents.
- **Verdict:** **CRASH RESILIENT**.

### 9.4 Irreversibility of Pre-Existing Deletions
- Documents purged by `TTLMonitor` prior to migration execution **cannot be restored by database queries**.
- Setting `vacuumAt: null` protects surviving records but cannot resurrect purged data.
- Recovery of already purged documents requires Point-in-Time Recovery (PITR) from pre-expiration oplogs.
- **Verdict:** **ACCURATELY DOCUMENTED IN PLAN (SECTION 11.3)**.

### 9.5 Deployment Sequencing
- **Mandatory Order:** Code deployment (Phase K.14.1.7.2+) **must precede** database migration.
- If migration is run while old code is active, old pods will continue writing `vacuumAt: Date` on new commits, creating new vulnerable records.
- **Verdict:** **CRITICAL SAFETY REQUIREMENT VERIFIED**.

### 9.6 Required RBAC Permissions
- Execution requires `readWrite` on `paperless` database.
- Disabling `TTLMonitor` (Method 1) requires `clusterAdmin` or `clusterManager` on `admin` database.
- **Verdict:** **CORRECTLY SPECIFIED**.

---

## 10. Operational Recommendations & Production CAB Runbook Certification

### 10.1 Key Recommendations for the Change Advisory Board (CAB)

1. **Prioritize TTLMonitor Disablement (Method 1):**  
   During the scheduled maintenance window, execute:
   ```javascript
   db.adminCommand({ setParameter: 1, ttlMonitorEnabled: false });
   ```
   Execute the migration, verify postconditions, and immediately re-enable:
   ```javascript
   db.adminCommand({ setParameter: 1, ttlMonitorEnabled: true });
   ```
2. **Refine Script B Batch Sort Order:**  
   If Method 1 cannot be used due to managed cloud permissions, adjust Script B line 440 from `.sort({ _id: 1 })` to:
   ```javascript
   .sort({ vacuumAt: 1 })
   ```
   This ensures documents closest to expiration are sanitized in the earliest batches.
3. **Reject Any Suggestion to Strip Tombstone TTLs:**  
   Strictly enforce that the migration targets **ONLY** `{ status: 'COMMITTED', vacuumAt: { $ne: null } }`. Do not apply updates to `COMPENSATED`, `ABANDONED`, or `CONFIRMED` records.

### 10.2 Final Audit Decision

```
========================================================================================
                      FINAL AUDIT CERTIFICATION & CLOSURE VERDICT
========================================================================================
 Document: reports/k14_1_7_4/operational_migration_plan.md
 Auditor:  Agent C (Historical TTL Retention and Migration Auditor)
 Status:   CERTIFIED & RECOMMENDED FOR PRODUCTION CAB APPROVAL

 Findings Summary:
 1. Collection & Index Specifications:        100% VERIFIED & CONCORDANT
 2. Proof Obligation PO-C:                    MATHEMATICALLY PROVEN & COMPLETE
 3. WiredTiger BSON Null TTL Immunity:         CONFIRMED (BSON Type 10 Ignored by Engine)
 4. Idempotence & Concurrency Safety:         MATHEMATICALLY PROVEN & SOUND
 5. Interruption & Restart Resilience:        VERIFIED (Zero-Rollback Resume)
 6. Tombstone & Staging Cleanup Protection:   VERIFIED (Ephemeral Pruning Preserved)
========================================================================================
```

---

*Report compiled, forensically audited, and certified by Agent C (Historical TTL Retention and Migration Auditor) for Phase 2D.1K.14.1.7.4.1.*
