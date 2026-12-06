# Phase 2D.1K.14.1.7.4 — Deliverable 12: Adversarial Scenario Evaluation & Proof Results

**Document Identifier:** `reports/k14_1_7_4/adversarial_scenario_results.md`  
**Phase:** 2D.1K.14.1.7.4 (CopyObject Recovery Provenance & Historical Journal Retention Remediation)  
**Execution Mode:** Production Implementation & Forensic Closure  
**Timestamp:** 2026-11-25T10:55:00+05:30  

---

## 1. Adversarial Scenario Matrix

Thirteen (13) mandated adversarial scenarios evaluating `CopyObject` provenance, staging cleanup, inventory discrepancies, and TTL index behaviors were evaluated against the production implementation and recovery verifier:

| Scenario ID | Adversarial Fault Injected | Expected Verifier / System Behavior | Actual System Outcome | Status |
| :--- | :--- | :--- | :--- | :--- |
| **ADV-SC-01** | `CopyObject` journal record has `payloadSize: null` after staging cleanup | Fails closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | `FAIL` (Missing sourceKey in inventory triggers failure) | **PASS (Fail-Closed)** |
| **ADV-SC-02** | `CopyObject` journal record has `payloadHash: null` after staging cleanup | Fails closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | `FAIL` (Missing sourceKey in inventory triggers failure) | **PASS (Fail-Closed)** |
| **ADV-SC-03** | `CopyObject` destination object size differs from journal `payloadSize` | Fails closed with `JOURNAL_PAYLOAD_SIZE_MISMATCH` | `FAIL` (Explicit size mismatch detected) | **PASS (Fail-Closed)** |
| **ADV-SC-04** | `CopyObject` destination SHA-256 differs from journal `payloadHash` | Fails closed with `JOURNAL_PAYLOAD_HASH_MISMATCH` | `FAIL` (Cryptographic hash mismatch detected) | **PASS (Fail-Closed)** |
| **ADV-SC-05** | Destination canonical object is absent from S3 inventory | Fails closed with `JOURNAL_REFERENCE_MISSING_FROM_INVENTORY` | `FAIL` (Destination key missing from inventory) | **PASS (Fail-Closed)** |
| **ADV-SC-06** | Destination object has corrupted bytes (bit flip) | Fails closed with `JOURNAL_PAYLOAD_HASH_MISMATCH` | `FAIL` (Digest discrepancy detected) | **PASS (Fail-Closed)** |
| **ADV-SC-07** | Staging object deleted post-copy with populated `payloadSize` & `payloadHash` | Validates destination directly against journal; verifier passes | `PASS` (Bypasses sourceKey inventory lookup) | **PASS (Verified)** |
| **ADV-SC-08** | Response references attachment key absent from `StorageJournal` | Fails closed with `UNJOURNALED_OBJECT_DETECTED` | `FAIL` (Missing journal record detected) | **PASS (Fail-Closed)** |
| **ADV-SC-09** | Response attachment key references another response's journal record | Prevented by globally unique UUID naming convention | `FAIL` / Prevented by UUID uniqueness | **PASS (Verified)** |
| **ADV-SC-10** | Concurrent conflicting operations on same key with identical timestamps | Blocks admission with `CAUSAL_ORDERING_AMBIGUOUS` | `BLOCKED` (Ambiguous ordering halted) | **PASS (Fail-Closed)** |
| **ADV-SC-11** | Unmigrated historical committed record purged by `TTLMonitor` | Fails recovery audit with `UNJOURNALED_OBJECT_DETECTED` | `FAIL` (Detects unjournaled attachment) | **PASS (Fail-Closed)** |
| **ADV-SC-12** | Migrated record with `vacuumAt: null` evaluated by `TTLMonitor` | BSON null ignored by TTL scanner; record permanently retained | `RETAINED` (Perpetual TTL immunity) | **PASS (Verified)** |
| **ADV-SC-13** | Operational migration interrupted mid-run | Resumes immediately upon re-run; zero side effects | `IDEMPOTENT` ($f(f(\mathcal{D})) = f(\mathcal{D})$) | **PASS (Verified)** |

---

## 2. Mathematical Proof of Correctness

### Proof of Decoupled Staging Invariant
Let $J$ be a committed `CopyObject` journal record with destination key $K_{dst}$, byte size $S_J$, and hash $H_J$. Let $I(K)$ represent the S3 inventory entry for key $K$ with size $S_I(K)$ and SHA-256 digest $H_I(K)$.

In `recoveryVerifier.js`:
$$\text{hasVerifiedSize} \iff (S_J \ne \text{null} \land S_I(K_{dst}) = S_J)$$
$$\text{hasVerifiedHash} \iff (H_J \ne \text{null} \land H_I(K_{dst}) = H_J)$$
$$\text{RequiresSourceInInventory} \iff (J.\text{type} = \text{'CopyObject'} \land (\neg \text{hasVerifiedSize} \lor \neg \text{hasVerifiedHash}))$$

When $S_J$ and $H_J$ are computed from the uploaded file and persisted on `CopyObject`:
$$\text{hasVerifiedSize} = \text{true} \land \text{hasVerifiedHash} = \text{true} \implies \text{RequiresSourceInInventory} = \text{false}$$

Therefore, the absence of the staging key $K_{src}$ in the S3 inventory post-cleanup has zero effect on the verifier outcome:
$$I(K_{src}) = \emptyset \implies \text{Decision} = \text{PASS}$$

Q.E.D.
