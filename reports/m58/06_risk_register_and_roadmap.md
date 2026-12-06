# M58 — Risk Register & Prioritized Roadmap

## Risk Register
| ID | Severity | Evidence | Failure Scenario | Mitigation / Remediation |
| :--- | :--- | :--- | :--- | :--- |
| **R-M58-01** | **HIGH** | `migrationRunner.js:121-133, 173-206, 351-357` | Crash between lock acquisition and `SchemaMigration.create`, or after `applied` before lock release, leaves singleton lock with no `recoverMigrationLock` path. | Allow `recover-lock` (with `--confirm-quiescence`) to inspect/recover orphan locks or `applied`-but-locked states safely. |
| **R-M58-02** | **MEDIUM** | `migrationRunner.js:105-133` | Pre-lock `evaluateState()` TOCTOU causes concurrent `runMigrations` to fail with `HISTORY_FAILED` instead of re-evaluating. | Move `evaluateState()` inside the acquired `MigrationLock` in `runMigrations`. |
| **R-M58-03** | **MEDIUM** | `migrationRunner.js:152-170` | `verify()` runs outside `session.withTransaction()` after commit; failure leaves committed data with `failed` status. | Document or run `verify()` inside transaction when `requiresTransaction: true`. |
| **R-M58-04** | **MEDIUM** | `self-hosting-runbook.md:135, 156-160` | Live production DR, zero-downtime upgrade, and post-restore `schema_migration_locks` checks are unvalidated. | Add post-restore lock/checkpoint check to runbook; execute authorized staging DR drill. |
| **R-M58-05** | **LOW** | `migrationCheckpointRepository.js:52-86` | `saveCheckpoint` checks `MigrationLock` separately from `findOneAndUpdate`. | Minor TOCTOU if quiescence is violated; document or use `MigrationLock` check in transaction if needed. |

## Prioritized Roadmap
1. **M59 — Runner Lock-Boundary & Pre-Lock TOCTOU Hardening**: Move `evaluateState()` inside `acquireMigrationLock` in `runMigrations` (`R-M58-02`) and handle orphan-lock / `applied`-before-release recovery (`R-M58-01`). No infra auth needed (unit/replSet tests).
2. **M60 — Authorized Staging Managed-Index & DR Validation**: Execute `000001_baseline_indexes` and `INDEX_MANAGEMENT_MODE=managed` transition + `restore.mjs` drill in disposable staging (`R-M58-04`). Requires separate operator authorization.
