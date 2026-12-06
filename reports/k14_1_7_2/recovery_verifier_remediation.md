# Deliverable 10: `recovery_verifier_remediation.md`
# Domain 5: Offline Recovery Verifier Remediation & Cross-Store Validation

**Phase:** Phase 2D.1K.14.1.7.2  
**Date:** 2026-11-25  

---

## 1. Defect Description (K.14.1.7.1 Finding)

In K.14.1.7.1, the independent audit discovered a critical blindspot in `server/src/utils/recoveryVerifier.js`:
Stage D compared `mongoData.storageJournals` against `minioInventory`. However:
- `mongoData.responses` was parsed in Stage B but **never inspected in Stage D**.
- If an attachment was referenced by a `Response` document but missing from both `minioInventory` and `storageJournals`, `recoveryVerifier.js` reported **`PASS`**.
- This permitted silent data-loss recoveries where user submissions lost their files without tripping any alarm.

---

## 2. Remediated Architecture & Implementation (`SOURCE-VERIFIED`)

`server/src/utils/recoveryVerifier.js` Stage D has been enhanced with mandatory **Response Attachment Cross-Verification**:

```javascript
// STAGE D: Cross-Store Two-Way Reconciliation & Response Attachment Verification
if (manifest.mongoExports && mongoData.responses && Array.isArray(mongoData.responses)) {
  for (const resp of mongoData.responses) {
    if (!resp.answers || !Array.isArray(resp.answers)) continue;
    for (const ans of resp.answers) {
      if (ans && ans.value && typeof ans.value === 'object') {
        const fileVal = ans.value;
        const fileKey = fileVal.fileKey || (fileVal.fileId ? `forms/${resp.formId || resp.form}/responses/${fileVal.fileId}` : null);
        if (fileKey) {
          // 1. Verify existence in storage inventory
          if (!inventoryKeysMap.has(fileKey)) {
            errors.push({
              stage: 'STAGE_D_CROSS_STORE_RECONCILIATION',
              code: 'RESPONSE_ATTACHMENT_MISSING_FROM_INVENTORY',
              message: `Response ${resp._id} references attachment ${fileKey} which is missing from storage inventory`,
              details: { responseId: resp._id, fileKey },
            });
          }
          // 2. Verify existence of valid COMMITTED StorageJournal
          const journal = journalMapByKey.get(fileKey);
          if (!journal || journal.status !== 'COMMITTED') {
            errors.push({
              stage: 'STAGE_D_CROSS_STORE_RECONCILIATION',
              code: 'RESPONSE_ATTACHMENT_MISSING_JOURNAL',
              message: `Response ${resp._id} references attachment ${fileKey} with missing or non-COMMITTED journal`,
              details: { responseId: resp._id, fileKey, journalStatus: journal?.status || 'NOT_FOUND' },
            });
          }
        }
      }
    }
  }
}
```

---

## 3. Strict Error Taxonomy

The verifier now emits deterministically classified, fail-closed error codes:

| Error Code | Trigger Condition | Severity | Result |
|---|---|---|---|
| `RESPONSE_ATTACHMENT_MISSING_FROM_INVENTORY` | Response references fileKey not present in `inventory.jsonl` | Critical | **`FAIL`** |
| `RESPONSE_ATTACHMENT_MISSING_JOURNAL` | Response references fileKey with missing or non-`COMMITTED` journal entry | Critical | **`FAIL`** |
| `UNJOURNALED_OBJECT_DETECTED` | MinIO inventory contains object in `forms/` not found in `storageJournals` | Critical | **`FAIL`** |
| `ORPHAN_JOURNAL_DETECTED` | `COMMITTED` journal entry exists but target object absent from MinIO | Critical | **`FAIL`** |
| `HASH_MISMATCH` | MinIO object SHA-256 digest differs from `StorageJournal.payloadHash` | Critical | **`FAIL`** |
| `SIZE_MISMATCH` | MinIO object byte length differs from `StorageJournal.payloadSize` | Critical | **`FAIL`** |

---

## 4. Test Suite Validation

Three dedicated regression test cases were implemented in `server/src/utils/recoveryVerifier.test.js`:
- **Case 68:** Fails verification with `RESPONSE_ATTACHMENT_MISSING_FROM_INVENTORY` when response references a file missing from inventory.
- **Case 69:** Fails verification with `RESPONSE_ATTACHMENT_MISSING_JOURNAL` when response references a file present in inventory but lacking a `COMMITTED` journal.
- **Case 70:** Passes verification cleanly when response attachments, inventory objects, and `COMMITTED` journals are fully aligned.

**Execution Result:** `server/src/utils/recoveryVerifier.test.js` passed **72/72 tests (100%)**.
