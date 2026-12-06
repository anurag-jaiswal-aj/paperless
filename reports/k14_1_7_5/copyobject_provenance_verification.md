# CopyObject Provenance Verification — Phase 2D.1K.14.1.7.5

## 1. CopyObject Call Chain Integration

In `server/src/controllers/responseController.js:submitResponse`:
1. **Staging Upload Phase:**
   ```javascript
   const uploadResult = await storageService.uploadFile(fileStream, stagingKey, item.canonicalMime, {
     formId: form._id,
     reservationLeaseId: leaseId,
     abortSignal: uploadAbortController.signal,
     returnMetadata: true
   });
   
   stagedFiles.push({
     item,
     stagingKey,
     finalKey,
     payloadSize: uploadResult.payloadSize,
     payloadHash: uploadResult.payloadHash
   });
   ```
2. **Canonical Promotion Phase (`CopyObject`):**
   ```javascript
   await storageService.copyFile(staged.stagingKey, staged.finalKey, {
     formId: form._id,
     reservationLeaseId: leaseId,
     responseId,
     payloadSize: staged.payloadSize,
     payloadHash: staged.payloadHash,
     contentType: staged.item.canonicalMime,
     abortSignal: uploadAbortController.signal
   });
   ```

## 2. Invariant Satisfaction (Proof Obligation PO-08)

1. **Exact Metadata Binding:**
   The `payloadSize` and `payloadHash` passed into `copyFile()` originate directly from the single-pass upload of `stagingKey`. No second read of disk, no recalculation, and no reliance on file size headers.
2. **Destination Journal Record Integrity:**
   `StorageService.copyFile()` creates a write-ahead `StorageJournal` record of type `COPY_OBJECT` containing:
   - `destinationKey: staged.finalKey`
   - `sourceKey: staged.stagingKey`
   - `payloadSize: staged.payloadSize`
   - `payloadHash: staged.payloadHash`
   - `responseId: responseId`
   - `status: DISPATCHED -> CONFIRMED`
3. **Recovery Verifier Decoupling:**
   Because destination `COPY_OBJECT` journal records hold the cryptographic `payloadSize` and `payloadHash`, `recoveryVerifier.js` (lines 1200–1249) verifies the destination inventory directly against the journal. When post-commit staging cleanup purges `staged.stagingKey`, offline recovery verification continues to PASS without requiring deleted staging objects in inventory.
