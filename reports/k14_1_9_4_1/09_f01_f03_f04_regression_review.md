# 09 — F-01, F-03, and F-04 Regression Review

**Audit Phase:** K.14.1.9.4.1  
**Baseline HEAD:** `48fe0c7037abc255cd0daf498a40c19e8bb11ede`

---

## 1. Scope

Verify that previously closed findings from K.14.1.9.1 / K.14.1.9.3 remain closed after the K.14.1.9.4 changes (`txFenceSeq`, conditional `updateOne`, and strict `parseCliArgs`).

## 2. Findings Status

| Finding | Description | Current Status | Verification Basis |
|---|---|---|---|
| **F-01** | TTLMonitor race and false `VERIFIED` migration outcomes | **CLOSED (No Regression)** | Evidence preservation & verification logic intact; `storageJournalRetentionMigrationService.test.js` (9/9) passes on `MongoMemoryReplSet`. |
| **F-03** | Non-atomic journal and migration-ledger verification | **CLOSED (No Regression)** | Journal and ledger mutations execute inside `runLeaseFencedTransaction` with atomic MongoDB transaction guarantees. |
| **F-04** | Missing adversarial lease and TTL deletion tests | **CLOSED (No Regression)** | Adversarial lease takeover, stale-worker fencing, and TTL preservation tests all execute and pass on `MongoMemoryReplSet`. |

## 3. Related Regression Suites

- `server/src/utils/recoveryVerifier.test.js`: **72/72** passed.
- `server/src/utils/dbTransaction.test.js`: **17/17** passed.

## 4. Verdict

**PASS** — No regressions introduced to F-01, F-03, F-04, or core recovery/transaction utilities.
