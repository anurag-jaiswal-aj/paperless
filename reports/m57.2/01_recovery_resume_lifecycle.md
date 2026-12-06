# M57.2 — Recovery-to-Resume Lifecycle

1. **Crash**: `SchemaMigration` remains `status: 'running'` with `ownerId`; `MigrationLock` (`_id: 'singleton'`) remains held by `ownerId`; `MigrationCheckpoint` preserves last saved cursor.
2. **`recover-lock`**: `recoverMigrationLock` (`migrationRunner.js:323-399`) requires `operatorQuiescenceConfirmed`, validates `running`/`failed` state, checksum match, `rec.ownerId === expectedOwnerId`, and `lock.ownerId === expectedOwnerId`, then executes atomic `MigrationLock.deleteOne({ _id: 'singleton', ownerId: expectedOwnerId })` while preserving `MigrationCheckpoint`.
3. **Crash between `recover-lock` and `resume`**: Safe and recoverable (`SchemaMigration` remains `running`/`failed`, `runMigrations` remains blocked, `resumeMigration` can acquire a new lock).
4. **`resume`**: `resumeMigration` (`migrationRunner.js:216-321`) acquires a fresh lock with a new `ownerId`, validates checksums, updates `SchemaMigration.ownerId`, runs `m.up` + `m.verify`, marks `applied`, clears checkpoint, and releases only its own lock in `finally`.
5. **Limitation**: `operatorQuiescenceConfirmed` is an operational precondition, not cryptographic proof that a remote process has terminated.
