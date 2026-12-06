# Phase 2D.1K.14.1.2 — Finding OBS-6: Bucket and Prefix Scope Verification

**Status:** CLOSED & VERIFIED  
**Author:** Principal Distributed Systems Engineer & Recovery Protocol Lead  
**Governing Codebase:** `/Users/anurag/Developer/paperless`  
**Date:** 2026-11-24  

---

## 1. Finding Overview & Problem Statement

In Phase 2D.1K.14.1.1, Observation **OBS-6** identified a serious security and validation bypass in Stage D of `recoveryVerifier.js`:

```javascript
// Previous K.14.1 flawed line 753:
for (const j of mongoData.storageJournals) {
  if (!j || typeof j !== 'object') continue;

  // Flawed silent skip:
  if (j.bucket && manifest.storage?.bucket && j.bucket !== manifest.storage.bucket) {
    continue; // SILENT SKIP!
  }
  ...
}
```

### Vulnerability & Failure Modes
1. **Silent Foreign Bucket Bypass:** If a rogue or misconfigured journal operation targeted an unexpected bucket (e.g. `bucket: 'evil-tenant-bucket'` or `bucket: 'unfenced-staging-bucket'`), the verifier silently skipped it. The operation received zero inventory verification, zero cross-store consistency check, and zero diagnostic logging.
2. **Adversarial Bucket Smuggling:** An attacker could craft a recovery manifest targeting bucket $A$ while the journal contained mutating operations directed at bucket $B$. The bundle would pass verification despite cross-bucket contamination.

---

## 2. Scope Architecture: Bucket Boundaries and Storage Prefixes

In Paperless's multi-tenant object storage architecture:
1. **Authoritative Bucket Scope:** The recovery bundle's manifest declares the authoritative bucket (`manifest.storage.bucket`). Every storage journal entry included in the recovery bundle's MongoDB dump must belong strictly to this declared bucket.
2. **Storage Prefix Scope:** The manifest declares the storage prefix (`manifest.storage.prefix`, typically `'forms/'`). Every object listed in the MinIO inventory must reside strictly within this prefix.
3. **Out-of-Scope Staging Isolation:** Staging uploads (e.g. `staging/...`) before response promotion are either promoted to `forms/...` or cleaned up prior to quiescence drain.

---

## 3. Implemented Remediation

### 3.1 Strict Foreign Bucket Rejection in Stage D
In `server/src/utils/recoveryVerifier.js:Stage D` (lines 855–865), the silent `continue;` was replaced with an explicit, fail-closed diagnostic check:

```javascript
// server/src/utils/recoveryVerifier.js:855-865
if (j.bucket && manifest.storage?.bucket && j.bucket !== manifest.storage.bucket) {
  addFailure(
    DIAGNOSTIC_CODES.UNEXPECTED_STORAGE_BUCKET,
    `StorageJournal operation "${j.operationId || idx}" specifies bucket "${j.bucket}" which does not match manifest storage bucket "${manifest.storage.bucket}"`
  );
  continue;
}
```

If any journal record targets an unexpected bucket, verification **fails closed to `FAIL`** with diagnostic code `UNEXPECTED_STORAGE_BUCKET`.

### 3.2 Prefix Boundary Enforcement
In Stage D (lines 833–838), the verifier enforces that all inventory records match `manifest.storage.prefix`:

```javascript
if (declaredPrefix && !entry.key.startsWith(declaredPrefix)) {
  addFailure(
    DIAGNOSTIC_CODES.UNEXPECTED_INVENTORY_OBJECT,
    `Object "${entry.key}" does not match declared storage prefix "${declaredPrefix}"`
  );
}
```

---

## 4. Test Evidence & Verification

| Test Case | Scenario | Expected Decision | Observed Diagnostic Codes |
| :--- | :--- | :--- | :--- |
| **Case 46** | Journal record contains `bucket: 'foreign-isolated-bucket'` while manifest declares `paperless` | `FAIL` | `UNEXPECTED_STORAGE_BUCKET` |
| **Case 13** | Inventory contains object key `outside/forbidden.txt` outside declared prefix `forms/` | `FAIL` | `UNEXPECTED_INVENTORY_OBJECT` |
| **Case 1** | Standard recovery set where all journal records and inventory keys match bucket and prefix | `PASS` | None (Clean Pass) |

OBS-6 is closed and verified.
