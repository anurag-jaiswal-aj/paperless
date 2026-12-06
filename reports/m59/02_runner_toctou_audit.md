# M59 — Runner TOCTOU Audit (Agent B)

- **Prior Defect (`R-M58-02`)**: `runMigrations()` previously called `SchemaMigration.find` + `evaluateState` before `acquireMigrationLock`, allowing two concurrent runners to both see `pending` and race into `SchemaMigration.create` (`HISTORY_FAILED`).
- **M59 Fix (`migrationRunner.js:104-125`)**: `runMigrations()` now calls `discoverMigrations`, then `acquireMigrationLock`, and then reads `SchemaMigration` + calls `evaluateState` *inside* the lock's `try ... finally` block. `status` and `plan` remain lock-free and read-only.
