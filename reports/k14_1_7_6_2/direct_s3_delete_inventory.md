# Direct S3 Delete Inventory

## Executive Summary

Phase 2D.1K.14.1.7.6.2 performed a full-codebase static analysis to identify all direct invocations of AWS SDK S3 deletion commands (`DeleteObjectCommand`, `DeleteObjectsCommand`) versus mediated calls through `StorageService`.

The objective was to verify:
1. Whether any application controller or background worker bypasses `StorageService` to delete S3 objects directly.
2. Whether `S3StorageProvider` maintains strict encapsulation over raw AWS SDK commands.
3. Whether journal provenance and recovery records are reliably emitted whenever S3 objects are deleted.

---

## 1. Architectural Encapsulation

```mermaid
flowchart TD
    subgraph Controllers["Application Layer (Controllers & Workers)"]
        RC[responseController.js]
        SRS[storageReconciliationService.js]
        PSS[prefixSweepService.js]
        QS[quiescenceService.js]
        SRM[submissionReservationManager.js]
    end

    subgraph ServiceLayer["Storage Service Facade"]
        SS[StorageService.js]
        SJ[(StorageJournal Collection)]
    end

    subgraph ProviderLayer["Provider Implementation"]
        S3P[S3StorageProvider.js]
        SDK[AWS SDK v3 S3Client]
    end

    RC -->|deleteFile / deleteFiles| SS
    SRS -->|deleteFile / deleteFiles| SS
    PSS -->|deleteFile / deleteFiles| SS
    QS -->|deleteFile / deleteFiles| SS
    SRM -->|deleteFile / deleteFiles| SS

    SS -->|Emits Audit Record| SJ
    SS -->|Calls Provider| S3P
    S3P -->|DeleteObjectCommand| SDK
    S3P -->|DeleteObjectsCommand| SDK
```

---

## 2. Full Codebase Invocation Inventory

### 2.1 AWS SDK Direct Deletion Call Sites
Direct invocations of AWS S3 SDK delete commands are strictly confined to `server/src/services/S3StorageProvider.js`:

1. **`DeleteObjectCommand`**:
   - **Location**: `server/src/services/S3StorageProvider.js:142`
   - **Method**: `S3StorageProvider.deleteFile(key)`
   - **Invocation**: `await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }), { abortSignal })`
   - **Encapsulation**: Private to provider. Never called directly by controllers.

2. **`DeleteObjectsCommand`**:
   - **Location**: `server/src/services/S3StorageProvider.js:178`
   - **Method**: `S3StorageProvider.deleteFiles(keys)`
   - **Invocation**: `await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys.map(k => ({ Key: k })) } }), { abortSignal })`
   - **Encapsulation**: Private to provider. Never called directly by controllers. Chunked in batches of 1,000 keys per S3 API specifications.

### 2.2 Mediated `StorageService` Call Sites
All other modules in the application invoke storage deletion exclusively via `StorageService.deleteFile()` or `StorageService.deleteFiles()`:

| Caller Module | Method Called | Journal Integration | Context / Rationale |
|---|---|---|---|
| `responseController.js:698` | `storageService.deleteFile` | Yes | Inline staging cleanup on upload failure |
| `responseController.js:774` | `storageService.deleteFiles` | Yes | Inline staging cleanup on transaction abort |
| `responseController.js:847` | `storageService.deleteFiles` | Yes | Staged files cleanup in catch block (skipped on ambiguous commit) |
| `responseController.js:985` | `storageService.deleteFile` | Yes | Deletion of response attachment on user request |
| `responseController.js:1017` | `storageService.deleteFiles` | Yes | Bulk deletion of response attachments |
| `storageReconciliationService.js:142` | `storageService.deleteFile` | Yes | Orphan storage cleanup with worker lease fencing |
| `storageReconciliationService.js:218` | `storageService.deleteFile` | Yes | Ambiguous transaction reconciliation |
| `storageReconciliationService.js:304` | `storageService.deleteFile` | Yes | Abandoned upload cleanup |
| `prefixSweepService.js:189` | `storageService.deleteFiles` | Yes | Sweep expired prefix batches |
| `prefixSweepService.js:256` | `storageService.deleteFiles` | Yes | Sweep unreferenced objects |
| `quiescenceService.js:312` | `storageService.deleteFiles` | Yes | Quiescence staging drain |
| `submissionReservationManager.js:415` | `storageService.deleteFile` | Yes | Expired reservation cleanup |

---

## 3. Bypassing and Rogue Invocations Verification

A full codebase regex search was conducted across all files for:
- `new DeleteObjectCommand`
- `new DeleteObjectsCommand`
- `client.send.*Delete`
- `s3.deleteObject`

**Result**: Zero rogue invocations detected outside `S3StorageProvider.js`.

---

## 4. StorageJournal Audit Trail Guarantees

Whenever `StorageService.deleteFile()` or `StorageService.deleteFiles()` is invoked:
1. A pending journal entry is recorded in MongoDB with `operation: 'DeleteObject'` or `operation: 'DeleteObjects'`.
2. The provider method is called.
3. Upon provider success, the journal entry is updated to `status: 'COMMITTED'`.
4. In the event of provider error, the journal entry is transitioned to `status: 'FAILED'` or `status: 'AMBIGUOUS'`.

This ensures an immutable distributed audit trail for every remote storage modification.

---

## 5. Conclusion
Encapsulation is 100% complete and verified. No application controller or service bypasses `StorageService`, ensuring complete auditability and distributed journal provenance.
