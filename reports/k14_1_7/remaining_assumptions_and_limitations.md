# Deliverable: remaining_assumptions_and_limitations.md
# Phase 2D.1K.14.1.7 — Remaining Assumptions & Scope Boundaries

**Document ID:** `remaining_assumptions_and_limitations.md`  
**Phase:** 2D.1K.14.1.7 (Causal Write Fence & Transaction Atomicity Implementation)  
**Author:** Principal Software Architect & Reliability Engineer  
**Baseline Commit:** `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`  
**Status:** COMPLETE  

---

## 1. Scope & Execution Boundary Adherence

Phase 2D.1K.14.1.7 was strictly authorized to implement the Causal Write Fence and Transaction Atomicity remediations resolving counterexamples CE-F01 through CE-F05.
- **Unauthorized Scopes Respected:** No offline backup capture, no live database volume restores, no manifest Ed25519 keyring re-provisioning (reserved for subsequent phase K.14.2).
- **Git Invariant:** Strictly 0 git mutations performed (`git commit`, `git add`, `git reset`, `git checkout` were NOT executed). HEAD remains anchored at `16a9b91f7e5e99c111a065b58f2d5cdd7b51b870`.
- **Protected File:** `PROJECT_CONTEXT_HANDOVER.md` remained strictly untouched and untracked.

---

## 2. Explicit System Assumptions & Operational Preconditions

The mathematical and algorithmic safety proofs established in this phase rely upon the following explicit environmental preconditions:

### 1. Replica Set Topology Precondition
- Multi-document transactions (`withRequiredTransaction`) require a functional MongoDB replica set (`rs0`) with WiredTiger storage engine.
- Standalone MongoDB instances (`isReplicaSet === false`) are rejected fail-closed with `ReplicaSetRequiredError` (HTTP 503). In development or testing, `MongoMemoryReplSet` or a single-node replica set (`count: 1`) must be utilized.

### 2. Transaction Lifetime Precondition
- WiredTiger server-side transaction lifetime is configured to 15 seconds (`--setParameter transactionLifetimeLimitSeconds=15` in `docker-compose.yml:4`).
- Publication transactions strictly execute in-memory BSON operations ($< 5\text{ms}$ execution time). In accordance with the SAGA decoupling architecture, distributed S3 network transfers MUST NEVER be moved inside the transaction boundary.

### 3. Object Storage Consistency Model
- The storage layer assumes standard S3 read-after-write consistency (as guaranteed by AWS S3 since December 2020 and MinIO).
- Atomic S3 conditional writes (`PutObject` with `If-None-Match: *`) are utilized where supported by the underlying provider.

### 4. Clock Synchronization Bounds
- System monotonic and wall clocks across application containers and MongoDB replica nodes are assumed to have a bounded NTP drift of $\le 2000\text{ms}$.
- Safety margins in leases (2000ms buffer) and quarantine windows (40,000ms duration) provide substantial headroom absorbing clock skew up to 20x nominal drift.

---

## 3. Residual Architectural Limitations & Future Recommendations

1. **Recovery Verifier Detached Keyring Verification (Phase K.14.2):**  
   The verification of offline backup archives, tarball digests, and detached Ed25519 signatures resides in `recoveryVerifier.js` and belongs to the upcoming Recovery Verifier Closure phase.
2. **Dynamic Slot Scaling:**  
   The current OCC fencing uses a fixed 16-slot partition space (`slot_0` through `slot_15`). This provides optimal write collision guarantees for the current cluster throughput. Future high-throughput scaling can expand slot pools dynamically if partition contention exceeds 10%.
3. **Automated Prometheus Alerting for HTTP 503 Ambiguities:**  
   When ambiguous commits trigger non-destructive quarantine, the application returns HTTP 503. Prometheus metrics (`submission_commit_ambiguous_total`) should be monitored to detect underlying replica-set network instability.
