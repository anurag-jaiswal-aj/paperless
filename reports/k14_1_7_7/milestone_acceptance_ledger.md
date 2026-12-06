# Milestone Acceptance Ledger

| # | Subsystem | Implementation Phase | Latest Independent Audit | Current Status | Remaining Limitation |
|---:|---|---|---|---|---|
| 1 | Transactional fencing | K.14.1.x | K.14.1.7.7 | Accepted | Requires replica-set MongoDB |
| 2 | Form/question writes | K.14.1.x | K.14.1.7.7 | Accepted | None |
| 3 | StorageJournal | K.14.1.x | K.14.1.7.7 | Accepted | F-04 historical migration blocked |
| 4 | Worker ownership | K.14.1.x | K.14.1.7.7 | Accepted | None |
| 5 | Cold storage barrier | K.14.1.x | K.14.1.7.7 | Accepted | None |
| 6 | MinIO integration | K.14.1.x | K.14.1.7.7 | Accepted | Requires live MinIO for E2E |
| 7 | Quiescence | K.14.1.x | K.14.1.7.7 | Accepted | Historical test suite flakes |
| 8 | Recovery verifier | K.14.1.x | K.14.1.7.7 | Accepted | Offline-only verification |
| 9 | Causal write barrier | K.14.1.6.x | K.14.1.7.7 | Accepted | Requires replica-set MongoDB |
| 10 | Reservation generation | K.14.1.6.x | K.14.1.7.7 | Accepted | None |
| 11 | Ambiguous MongoDB commit | K.14.1.6.x | K.14.1.7.7 | Accepted | Finite quarantine, no oracle |
| 12 | Permanent journal retention | K.14.1.7.4 | K.14.1.7.7 | **Blocked by external migration** | F-04 unexecuted |
| 13 | CopyObject provenance | K.14.1.7.4 | K.14.1.7.7 | Accepted | None |
| 14 | Single-read upload streaming | K.14.1.7.5 | K.14.1.7.7 | Accepted | None |
| 15 | Bounded-memory streaming | K.14.1.7.6 | K.14.1.7.7 | Accepted | 64 KiB `highWaterMark` |
| 16 | Upload admission | K.14.1.7.6.3–5 | K.14.1.7.7 | Accepted | Single-active-mutating-node |
| 17 | Queue capacity | K.14.1.7.6.5.2 | K.14.1.7.7 | Accepted | Capped at 50 |
| 18 | Primary/staging resource profile | K.14.1.7.6.5 | K.14.1.7.7 | Accepted with observations | Live host `docker stats` needed |
| 19 | Staging security posture | K.14.1.7.6.5.2 | K.14.1.7.7 | Accepted | None |
| 20 | Regression coverage | K.14.1.7.6.5.2 | K.14.1.7.7 | Accepted with observations | 41 historical source regressions |
