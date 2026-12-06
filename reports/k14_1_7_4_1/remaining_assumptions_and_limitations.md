# Phase 2D.1K.14.1.7.4.1 — Deliverable 15: Remaining Assumptions & Production Limitations

**Document Identifier:** `reports/k14_1_7_4_1/remaining_assumptions_and_limitations.md`  
**Phase:** 2D.1K.14.1.7.4.1 (Independent Closure Audit)  
**Execution Mode:** Strictly Read-Only Audit  
**Audit Timestamp:** 2026-11-25T11:05:00+05:30  

---

## 1. Remaining Assumptions

1. **Separately Authorized Operational Migration:**
   - The operational migration script targeting `storage_operations` and `idx_storage_journal_ttl_vacuum` is mathematically verified as safe and idempotent.
   - However, until a production DBA executes this migration against live replica sets, historical committed records created under K.14.1.7 or earlier remain at risk of deletion by `TTLMonitor`.

2. **Filesystem Concurrency in Multer Temp Directory:**
   - In production deployments, disk-backed uploads rely on Multer writing to `/tmp`. While the random UUID filename restricts exposure, the current double-read pattern (`fs.promises.readFile` followed by `fs.createReadStream`) leaves a theoretical TOCTOU gap under Section 3 PO-A.

---

## 2. Production Limitations & Scope Boundaries

1. **Storage Deletion Tombstone Lifespan:**
   - Deletion records (`deleteFile`/`deleteFiles`) legitimately expire after 7 days via the TTL index. This is intentional to prevent unbounded tombstone growth.

2. **Offline Recovery Artifact Trust Boundary:**
   - `recoveryVerifier.js` verifies cross-store referential and cryptographic consistency between the MongoDB dump and the MinIO inventory manifest. It does not issue live HTTP GET requests to S3 objects.
