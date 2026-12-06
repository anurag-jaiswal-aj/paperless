import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { discoverMigrations } from './migrationRegistry.js';
import { SchemaMigration } from './migrationHistoryRepository.js';
import {
  MigrationLock,
  acquireMigrationLock,
  releaseMigrationLock
} from './migrationLockRepository.js';
import {
  loadCheckpoint,
  saveCheckpoint,
  clearCheckpoint
} from './migrationCheckpointRepository.js';
import { MigrationError, MIGRATION_ERROR_CODES } from './migrationErrors.js';

function createCheckpointContext({ migrationId, checksum, ownerId }) {
  return {
    load: () => loadCheckpoint({ migrationId, checksum }),
    save: ({ checkpointKey = 'default', cursor, processedCount = 0 }) =>
      saveCheckpoint({ migrationId, checksum, checkpointKey, cursor, processedCount, ownerId })
  };
}

async function verifyReplicaSetForTransaction(connection) {
  const hello = await connection.db.admin().command({ hello: 1 });
  if (!hello?.setName) {
    throw new MigrationError(
      'Migration requires a MongoDB replica set for transactions, but connected topology is standalone',
      { code: MIGRATION_ERROR_CODES.TRANSACTION_UNAVAILABLE, exitCode: 4 }
    );
  }
}

function evaluateState(migrations, historyDocs) {
  const byId = new Map(historyDocs.map((d) => [d.id, d]));
  const blocking = [];
  const applied = [];
  const pending = [];

  for (const doc of historyDocs) {
    if (doc.status === 'running' || doc.status === 'failed') {
      blocking.push({
        id: doc.id,
        status: doc.status,
        reason: `Migration '${doc.id}' is in '${doc.status}' state (manual intervention required)`
      });
    }
  }

  for (const m of migrations) {
    const rec = byId.get(m.id);
    if (!rec) {
      pending.push(m);
      continue;
    }
    if (rec.status === 'applied') {
      if (rec.checksum !== m.checksum) {
        blocking.push({
          id: m.id,
          status: 'checksum_mismatch',
          reason: `Checksum mismatch for applied migration '${m.id}': expected ${rec.checksum}, got ${m.checksum}`
        });
      } else {
        applied.push({ id: m.id, version: m.version, name: m.name, checksum: m.checksum });
      }
    }
  }

  return { applied, pending, blocking };
}

export async function getMigrationStatus({ migrationsDir }) {
  const migrations = await discoverMigrations(migrationsDir);
  const historyDocs = await SchemaMigration.find({}).sort({ version: 1 }).lean();
  const { applied, pending, blocking } = evaluateState(migrations, historyDocs);
  return {
    totalDiscovered: migrations.length,
    applied,
    pending: pending.map((m) => ({
      id: m.id,
      version: m.version,
      name: m.name,
      checksum: m.checksum,
      requiresTransaction: m.requiresTransaction
    })),
    blocking
  };
}

export async function planMigrations({ migrationsDir }) {
  const status = await getMigrationStatus({ migrationsDir });
  return {
    ...status,
    blocked: status.blocking.length > 0
  };
}

export async function runMigrations({
  migrationsDir,
  connection = mongoose.connection,
  ownerId = crypto.randomUUID()
}) {
  const migrations = await discoverMigrations(migrationsDir);
  await acquireMigrationLock({ ownerId, operationType: 'run', operationId: ownerId });
  const appliedIds = [];
  let mainError = null;

  try {
    const historyDocs = await SchemaMigration.find({}).sort({ version: 1 }).lean();
    const { pending, blocking } = evaluateState(migrations, historyDocs);

    if (blocking.length > 0) {
      const first = blocking[0];
      const code =
        first.status === 'checksum_mismatch'
          ? MIGRATION_ERROR_CODES.CHECKSUM_MISMATCH
          : MIGRATION_ERROR_CODES.RUNNING_OR_INTERRUPTED;
      throw new MigrationError(first.reason, { code, exitCode: 5 });
    }

    if (pending.length === 0) {
      return { appliedCount: 0, appliedIds: [] };
    }

    for (const m of pending) {
      if (m.requiresTransaction) {
        await verifyReplicaSetForTransaction(connection);
      }

      const startedAt = new Date();
      try {
        await SchemaMigration.create({
          id: m.id,
          version: m.version,
          name: m.name,
          checksum: m.checksum,
          status: 'running',
          startedAt,
          ownerId,
          phase: m.phase,
          backwardCompatible: m.backwardCompatible
        });
      } catch (err) {
        throw new MigrationError(
          `Failed to persist running state for '${m.id}': ${err?.message || String(err)}`,
          { code: MIGRATION_ERROR_CODES.HISTORY_FAILED, exitCode: 6, cause: err }
        );
      }

      try {
        if (m.requiresTransaction) {
          const session = await connection.startSession();
          try {
            await session.withTransaction(async () => {
              await m.up({ db: connection.db, mongoose, session });
            });
          } finally {
            await session.endSession();
          }
        } else {
          const checkpoint = m.resumable
            ? createCheckpointContext({ migrationId: m.id, checksum: m.checksum, ownerId })
            : null;
          await m.up({ db: connection.db, mongoose, session: null, checkpoint });
        }

        if (typeof m.verify === 'function') {
          await m.verify({ db: connection.db, mongoose, session: null });
        }

        const completedAt = new Date();
        await SchemaMigration.updateOne(
          { id: m.id, ownerId, status: 'running' },
          {
            $set: {
              status: 'applied',
              completedAt,
              executionDurationMs: completedAt.getTime() - startedAt.getTime()
            }
          }
        );
        if (m.resumable) {
          await clearCheckpoint({ migrationId: m.id });
        }
        appliedIds.push(m.id);
      } catch (err) {
        await SchemaMigration.updateOne(
          { id: m.id, ownerId, status: 'running' },
          { $set: { status: 'failed', error: err?.message || String(err) } }
        ).catch(() => {});
        throw new MigrationError(`Migration '${m.id}' failed: ${err?.message || String(err)}`, {
          code: MIGRATION_ERROR_CODES.EXECUTION_FAILED,
          exitCode: 7,
          cause: err
        });
      }
    }

    return { appliedCount: appliedIds.length, appliedIds };
  } catch (err) {
    mainError = err;
    throw err;
  } finally {
    try {
      await releaseMigrationLock({ ownerId });
    } catch (releaseErr) {
      if (!mainError) {
        // eslint-disable-next-line no-unsafe-finally
        throw releaseErr;
      }
    }
  }
}

export async function resumeMigration({
  migrationId,
  migrationsDir,
  connection = mongoose.connection,
  ownerId = `resume-${process.pid}-${crypto.randomUUID()}`
}) {
  if (!migrationId) {
    throw new MigrationError('resumeMigration requires a migrationId', {
      code: MIGRATION_ERROR_CODES.INVALID_DEFINITION,
      exitCode: 1
    });
  }

  const migrations = await discoverMigrations(migrationsDir);
  const m = migrations.find((item) => item.id === migrationId);
  if (!m) {
    throw new MigrationError(`Migration '${migrationId}' not found in '${migrationsDir}'`, {
      code: MIGRATION_ERROR_CODES.INVALID_DEFINITION,
      exitCode: 1
    });
  }

  if (!m.resumable || m.requiresTransaction) {
    throw new MigrationError(
      `Migration '${m.id}' is not a resumable nontransactional migration and cannot be resumed`,
      { code: MIGRATION_ERROR_CODES.INVALID_DEFINITION, exitCode: 1 }
    );
  }

  await acquireMigrationLock({
    ownerId,
    operationType: 'resume',
    migrationId: m.id,
    checksum: m.checksum,
    operationId: ownerId
  });
  let mainError = null;
  try {
    const rec = await SchemaMigration.findOne({ id: m.id }).lean();
    if (!rec || (rec.status !== 'running' && rec.status !== 'failed')) {
      throw new MigrationError(
        `Migration '${m.id}' is not in 'running' or 'failed' state (current: ${rec?.status ?? 'none'})`,
        { code: MIGRATION_ERROR_CODES.RUNNING_OR_INTERRUPTED, exitCode: 5 }
      );
    }

    if (rec.checksum !== m.checksum) {
      throw new MigrationError(
        `Checksum mismatch for '${m.id}': history has ${rec.checksum}, file has ${m.checksum}`,
        { code: MIGRATION_ERROR_CODES.CHECKSUM_MISMATCH, exitCode: 5 }
      );
    }

    // Validate checkpoint checksum if a checkpoint exists
    await loadCheckpoint({ migrationId: m.id, checksum: m.checksum });

    const startedAt = new Date();
    await SchemaMigration.updateOne(
      { id: m.id },
      { $set: { status: 'running', ownerId, error: null, startedAt } }
    );

    try {
      const checkpoint = createCheckpointContext({
        migrationId: m.id,
        checksum: m.checksum,
        ownerId
      });
      await m.up({ db: connection.db, mongoose, session: null, checkpoint });

      if (typeof m.verify === 'function') {
        await m.verify({ db: connection.db, mongoose, session: null });
      }

      const completedAt = new Date();
      await SchemaMigration.updateOne(
        { id: m.id, ownerId, status: 'running' },
        {
          $set: {
            status: 'applied',
            completedAt,
            executionDurationMs: completedAt.getTime() - startedAt.getTime()
          }
        }
      );
      await clearCheckpoint({ migrationId: m.id });
      return { resumedId: m.id, status: 'applied' };
    } catch (err) {
      await SchemaMigration.updateOne(
        { id: m.id, ownerId, status: 'running' },
        { $set: { status: 'failed', error: err?.message || String(err) } }
      ).catch(() => {});
      throw new MigrationError(`Resume of '${m.id}' failed: ${err?.message || String(err)}`, {
        code: MIGRATION_ERROR_CODES.EXECUTION_FAILED,
        exitCode: 7,
        cause: err
      });
    }
  } catch (err) {
    mainError = err;
    throw err;
  } finally {
    try {
      await releaseMigrationLock({ ownerId });
    } catch (releaseErr) {
      if (!mainError) {
        // eslint-disable-next-line no-unsafe-finally
        throw releaseErr;
      }
    }
  }
}

export async function recoverMigrationLock({
  migrationId,
  expectedOwnerId,
  migrationsDir,
  operatorQuiescenceConfirmed = false
}) {
  if (!operatorQuiescenceConfirmed) {
    throw new MigrationError(
      'Refusing stale-lock recovery without explicit operator quiescence confirmation',
      { code: MIGRATION_ERROR_CODES.TARGET_INVALID, exitCode: 1 }
    );
  }
  if (!migrationId || !expectedOwnerId) {
    throw new MigrationError('recoverMigrationLock requires migrationId and expectedOwnerId', {
      code: MIGRATION_ERROR_CODES.TARGET_INVALID,
      exitCode: 1
    });
  }

  const migrations = await discoverMigrations(migrationsDir);
  const m = migrations.find((item) => item.id === migrationId);
  if (!m) {
    throw new MigrationError(`Migration '${migrationId}' not found in '${migrationsDir}'`, {
      code: MIGRATION_ERROR_CODES.INVALID_DEFINITION,
      exitCode: 1
    });
  }

  const lock = await MigrationLock.findById('singleton').lean();
  if (!lock) {
    throw new MigrationError('No active singleton migration lock found to recover', {
      code: MIGRATION_ERROR_CODES.LOCK_RELEASE_FAILED,
      exitCode: 3
    });
  }
  if (lock.ownerId !== expectedOwnerId) {
    throw new MigrationError(
      `Lock owner mismatch: expected '${expectedOwnerId}', found '${lock.ownerId}'`,
      { code: MIGRATION_ERROR_CODES.LOCK_CONFLICT, exitCode: 2 }
    );
  }

  if (lock.migrationId && lock.migrationId !== m.id) {
    throw new MigrationError(
      `Lock migrationId mismatch: expected '${m.id}', found '${lock.migrationId}'`,
      { code: MIGRATION_ERROR_CODES.LOCK_CONFLICT, exitCode: 2 }
    );
  }
  if (lock.checksum && lock.checksum !== m.checksum) {
    throw new MigrationError(
      `Lock checksum mismatch for '${m.id}': lock has ${lock.checksum}, file has ${m.checksum}`,
      { code: MIGRATION_ERROR_CODES.CHECKSUM_MISMATCH, exitCode: 5 }
    );
  }

  const rec = await SchemaMigration.findOne({ id: migrationId }).lean();
  let recoveryState = null;

  if (!rec) {
    // State 2: Lock-only (crash after lock acquisition, before history creation)
    // Require unambiguous lock metadata matching migrationId and checksum
    if (!lock.migrationId || !lock.checksum) {
      throw new MigrationError(
        `Ambiguous lock-only state for '${migrationId}': lock is missing operation metadata (migrationId/checksum)`,
        { code: MIGRATION_ERROR_CODES.LOCK_CONFLICT, exitCode: 2 }
      );
    }
    recoveryState = 'lock_only';
  } else if (rec.status === 'running' || rec.status === 'failed' || rec.status === 'applied') {
    // State 1 (running/failed + lock) or State 3 (applied + stale lock)
    if (rec.checksum !== m.checksum) {
      throw new MigrationError(
        `Checksum mismatch for '${migrationId}': history has ${rec.checksum}, file has ${m.checksum}`,
        { code: MIGRATION_ERROR_CODES.CHECKSUM_MISMATCH, exitCode: 5 }
      );
    }
    if (rec.ownerId !== expectedOwnerId) {
      throw new MigrationError(
        `History owner mismatch for '${migrationId}': expected '${expectedOwnerId}', found '${rec.ownerId}'`,
        { code: MIGRATION_ERROR_CODES.LOCK_CONFLICT, exitCode: 2 }
      );
    }
    recoveryState = rec.status === 'applied' ? 'applied_stale_lock' : 'interrupted_with_history';
  } else {
    throw new MigrationError(
      `Migration '${migrationId}' is in unsupported state '${rec.status}' for lock recovery`,
      { code: MIGRATION_ERROR_CODES.RUNNING_OR_INTERRUPTED, exitCode: 5 }
    );
  }

  // Atomic compare-and-delete: concurrent recovery attempts cannot both succeed
  const del = await MigrationLock.deleteOne({ _id: 'singleton', ownerId: expectedOwnerId });
  if (del.deletedCount !== 1) {
    throw new MigrationError(
      `Concurrent or failed stale-lock recovery for owner '${expectedOwnerId}'`,
      { code: MIGRATION_ERROR_CODES.LOCK_CONFLICT, exitCode: 2 }
    );
  }

  return {
    recoveredMigrationId: migrationId,
    recoveredOwnerId: expectedOwnerId,
    recoveryState,
    checkpointPreserved: true
  };
}
