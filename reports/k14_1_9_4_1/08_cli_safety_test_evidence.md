# 08 — CLI Safety Test Evidence

**Audit Phase:** K.14.1.9.4.1  
**Baseline HEAD:** `48fe0c7037abc255cd0daf498a40c19e8bb11ede`  
**Target Test File:** `server/src/services/migrateHistoricalStorageJournalRetentionCli.test.js`  
**Target Source File:** `scripts/migrateHistoricalStorageJournalRetention.js`

---

## 1. Test Execution Summary

All 6 unit tests in `server/src/services/migrateHistoricalStorageJournalRetentionCli.test.js` passed in the verified run (`104/104` total focused tests in `2.93s`).

## 2. Test-by-Test Verification

| # | Test Case | Verified Behavior |
|---|---|---|
| 1 | Unknown flag rejection | Unknown flags (e.g., `--unknown-flag`) throw `CliArgumentError` before any MongoDB connection is attempted. |
| 2 | Conflicting mode flags | Passing both `--dry-run` and `--apply` throws `CliArgumentError`. |
| 3 | Missing option value | Flags requiring a value (e.g., `--batch-size` without a value) throw `CliArgumentError`. |
| 4 | Invalid numeric / non-positive values | Non-integer or `<= 0` values for numeric flags (e.g., `--batch-size`, `--lease-ttl-ms`, `--max-batches`) throw `CliArgumentError`. |
| 5 | Unexpected positional arguments | Extra positional arguments throw `CliArgumentError`. |
| 6 | Valid flag parsing | Valid combinations of `--dry-run`, `--apply`, `--batch-size`, `--confirm-production`, etc., parse deterministically into the expected options object. |

## 3. Fail-Closed Ordering

Agent C (`CLI and Operational Safety Verification Auditor`) verified that `parseCliArgs` is invoked in `main()` prior to `mongoose.connect(mongoUri)`, ensuring malformed invocations exit immediately without opening any database connection.

## 4. Verdict

**PASS** — F-05 CLI argument validation is strictly fail-closed and covered by 6/6 passing unit tests.
