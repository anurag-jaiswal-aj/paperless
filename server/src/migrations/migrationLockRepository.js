import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { MigrationError, MIGRATION_ERROR_CODES } from './migrationErrors.js';

const migrationLockSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'singleton' },
    ownerId: { type: String, required: true },
    acquiredAt: { type: Date, required: true },
    operationType: { type: String, enum: ['run', 'resume'], default: null },
    migrationId: { type: String, default: null },
    checksum: { type: String, default: null },
    operationId: { type: String, default: null }
  },
  {
    collection: 'schema_migration_locks',
    versionKey: false
  }
);

export const MigrationLock =
  mongoose.models.MigrationLock || mongoose.model('MigrationLock', migrationLockSchema);

/**
 * Atomically acquires the singleton migration execution lock.
 * Fails closed on contention; never steals locks based on age.
 */
export async function acquireMigrationLock({
  ownerId = crypto.randomUUID(),
  operationType = 'run',
  migrationId = null,
  checksum = null,
  operationId = null
} = {}) {
  try {
    await MigrationLock.create({
      _id: 'singleton',
      ownerId,
      acquiredAt: new Date(),
      operationType,
      migrationId,
      checksum,
      operationId: operationId || ownerId
    });
    return { ownerId };
  } catch (err) {
    if (err?.code === 11000) {
      throw new MigrationError(
        'Migration execution lock is already held by another runner (manual inspection required if abandoned)',
        { code: MIGRATION_ERROR_CODES.LOCK_CONFLICT, exitCode: 2, cause: err }
      );
    }
    throw new MigrationError(`Failed to acquire migration lock: ${err?.message || String(err)}`, {
      code: MIGRATION_ERROR_CODES.LOCK_CONFLICT,
      exitCode: 2,
      cause: err
    });
  }
}

/**
 * Atomically releases the migration lock only if owned by ownerId.
 */
export async function releaseMigrationLock({ ownerId }) {
  const res = await MigrationLock.deleteOne({ _id: 'singleton', ownerId });
  if (!res || res.deletedCount !== 1) {
    throw new MigrationError(
      'Failed to release migration lock: lock missing or owned by another runner',
      { code: MIGRATION_ERROR_CODES.LOCK_RELEASE_FAILED, exitCode: 3 }
    );
  }
}
