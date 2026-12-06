# M58 — End-to-End Lifecycle Matrix

## A. Installation Lifecycle
| Stage | Classification | Notes |
| :--- | :--- | :--- |
| New installation (`managed`) | IMPLEMENTED BUT NOT LIVE-VALIDATED | `migrate.js migrate` + `INDEX_MANAGEMENT_MODE=managed`; tested in `MongoMemoryReplSet`. |
| Existing legacy installation | IMPLEMENTED AND TESTED | Default `legacy` mode preserves `autoIndex: true`. |
| Legacy-to-managed transition | IMPLEMENTED BUT NOT LIVE-VALIDATED | Documented in runbook Section 11; not tested against live staging/prod. |
| Baseline index application | IMPLEMENTED AND TESTED | `000001_baseline_indexes.mjs` (25 indexes, 12 collections) tested in `indexMigration.test.js`. |
| Normal application startup | IMPLEMENTED AND TESTED | `checkSchemaCompatibility` is read-only; tested in `server.test.js` & `schemaCompatibilityGate.test.js`. |
| Application upgrade / rollback | DOCUMENTED ONLY (live) / IMPLEMENTED (gate) | Single-instance stop -> backup -> migrate -> start; pre-M57 rollback requires `restore.mjs`. |

## B. Execution & Operator Lifecycle
| Stage | Classification | Notes |
| :--- | :--- | :--- |
| Discovery, plan, status, lock, history | IMPLEMENTED AND TESTED | Tested in `migrationFramework.test.js` (11/11). |
| Transactional & resumable execution | IMPLEMENTED AND TESTED | `MongoMemoryReplSet` tests cover both, plus `verify()` and `saveCheckpoint`. |
| Stale-lock recovery & resume | IMPLEMENTED AND TESTED | `recoverMigrationLock` + `resumeMigration` tested; crash before history/after applied requires manual DB intervention. |
| Quiescence confirmation | DOCUMENTED ONLY | Operational precondition (`--confirm-quiescence`), not cryptographic proof. |
