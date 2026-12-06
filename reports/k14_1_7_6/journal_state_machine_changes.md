# Phase 2D.1K.14.1.7.6: Deliverable 09 — StorageJournal State Machine Changes

## 1. Schema Permissibility and Compatibility

In `server/src/models/storageJournal.js`:
- `payloadSize`: `type: Number, default: null, min: 0`.
- `payloadHash`: `type: String, default: null`.

Neither field is marked `required: true`. Therefore, write-ahead records created prior to remote stream completion can store `payloadSize: null` and `payloadHash: null` without violating schema constraints or triggering validation errors.

## 2. Decoupled Lifecycle Implementation

### Step 1: `DISPATCHED` Phase
Prior to initiating remote transmission, `StorageService.uploadFile()` creates the write-ahead journal record outside any business session:
- If `fileBuffer` is a stream: `payloadSize: null`, `payloadHash: null`.
- If `fileBuffer` is an in-memory `Buffer` or `string`: `payloadSize` and `payloadHash` are known immediately and recorded.
- Immutable identity: `operationId: crypto.randomUUID()` and `destinationKey: path`.

### Step 5: `CONFIRMED` Phase
Upon verified remote completion of `s3Provider.uploadFile()`:
- `HashingByteCounterTransform` has emitted `_flush()`, sealing `this.digestHex` and `this.bytesCounted`.
- `StorageService` atomically updates the record in MongoDB:
  ```javascript
  await StorageJournal.updateOne(
    { operationId },
    {
      $set: {
        status: STORAGE_JOURNAL_STATUS.CONFIRMED,
        etag: etag || null,
        payloadSize: finalPayloadSize,
        payloadHash: finalPayloadHash
      }
    }
  );
  ```

### Static CAS Helper Adaptation
`StorageJournal.confirmOperation` was enhanced to support optional `payloadSize` and `payloadHash` parameters:
```javascript
storageJournalSchema.statics.confirmOperation = async function (
  operationId,
  expectedEpoch,
  { etag = null, lockedBy = null, payloadSize = null, payloadHash = null } = {}
) {
  // Sets payloadSize and payloadHash atomically when transitioning to CONFIRMED
  // Increments epoch monotonically via CAS
}
```

## 3. Recovery Verifier Compatibility

`recoveryVerifier.js` operates exclusively offline on quiesced backup archives:
- **Stage C**: Validates that all journal operations in the backup archive are in terminal states (`COMMITTED` or `COMPENSATED`). In-flight `DISPATCHED` or `AMBIGUOUS` operations cause a fail-closed rejection.
- **Stage D**: Validates `payloadSize` and `payloadHash` against MinIO inventory *strictly* for operations in `COMMITTED` status.
Because in-flight unconfirmed operations are never evaluated by Stage D, decoupling metadata collection from the initial `DISPATCHED` write introduces zero regressions into the recovery verifier.
