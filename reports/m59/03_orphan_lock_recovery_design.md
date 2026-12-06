# M59 — Orphan-Lock Recovery Design

`recoverMigrationLock` (`migrationRunner.js:329-434`) classifies recovery into 4 states:
1. **State 1 (`interrupted_with_history`)**: `running`/`failed` history + matching `ownerId`, `migrationId`, `checksum`. Clears lock, preserves checkpoints.
2. **State 2 (`lock_only`)**: No history record; requires matching `lock.migrationId` and `lock.checksum`. Legacy locks missing metadata fail closed (`LOCK_CONFLICT`).
3. **State 3 (`applied_stale_lock`)**: `applied` history + stale lock; clears lock without rerunning migration.
4. **State 4 (Mismatched/Ambiguous)**: Fails closed without deleting lock or modifying history/checkpoints.
