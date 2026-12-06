import mongoose from 'mongoose';
import { MigrationError, MIGRATION_ERROR_CODES } from './migrationErrors.js';
import { MigrationLock } from './migrationLockRepository.js';

const migrationCheckpointSchema = new mongoose.Schema(
  {
    migrationId: { type: String, required: true, unique: true },
    checksum: { type: String, required: true },
    checkpointKey: { type: String, required: true, default: 'default' },
    cursor: { type: mongoose.Schema.Types.Mixed, default: null },
    processedCount: { type: Number, default: 0 },
    ownerId: { type: String, required: true },
    updatedAt: { type: Date, required: true, default: Date.now }
  },
  {
    collection: 'migration_checkpoints',
    versionKey: false
  }
);

export const MigrationCheckpoint =
  mongoose.models.MigrationCheckpoint ||
  mongoose.model('MigrationCheckpoint', migrationCheckpointSchema);

export async function loadCheckpoint({ migrationId, checksum }) {
  const doc = await MigrationCheckpoint.findOne({ migrationId }).lean();
  if (!doc) return null;
  if (doc.checksum !== checksum) {
    throw new MigrationError(
      `Checkpoint checksum mismatch for '${migrationId}': expected ${checksum}, found ${doc.checksum}`,
      { code: MIGRATION_ERROR_CODES.CHECKSUM_MISMATCH, exitCode: 5 }
    );
  }
  return doc;
}

export async function saveCheckpoint({
  migrationId,
  checksum,
  checkpointKey = 'default',
  cursor,
  processedCount = 0,
  ownerId
}) {
  if (cursor === undefined || (typeof cursor === 'number' && !Number.isFinite(cursor))) {
    throw new MigrationError(`Invalid checkpoint cursor for '${migrationId}'`, {
      code: MIGRATION_ERROR_CODES.EXECUTION_FAILED,
      exitCode: 7
    });
  }

  const lock = await MigrationLock.findById('singleton').lean();
  if (!lock || lock.ownerId !== ownerId) {
    throw new MigrationError(
      `Cannot save checkpoint for '${migrationId}': caller '${ownerId}' does not hold the migration lock`,
      { code: MIGRATION_ERROR_CODES.LOCK_CONFLICT, exitCode: 2 }
    );
  }

  const existing = await MigrationCheckpoint.findOne({ migrationId }).lean();
  if (existing) {
    if (existing.checksum !== checksum) {
      throw new MigrationError(
        `Checkpoint checksum mismatch for '${migrationId}': expected ${checksum}, found ${existing.checksum}`,
        { code: MIGRATION_ERROR_CODES.CHECKSUM_MISMATCH, exitCode: 5 }
      );
    }
    if (typeof existing.processedCount === 'number' && processedCount < existing.processedCount) {
      throw new MigrationError(
        `Stale checkpoint progress for '${migrationId}': cannot overwrite processedCount ${existing.processedCount} with ${processedCount}`,
        { code: MIGRATION_ERROR_CODES.EXECUTION_FAILED, exitCode: 7 }
      );
    }
    if (
      typeof existing.cursor === 'number' &&
      typeof cursor === 'number' &&
      cursor < existing.cursor
    ) {
      throw new MigrationError(
        `Stale checkpoint cursor for '${migrationId}': cannot regress cursor ${existing.cursor} to ${cursor}`,
        { code: MIGRATION_ERROR_CODES.EXECUTION_FAILED, exitCode: 7 }
      );
    }
  }

  return MigrationCheckpoint.findOneAndUpdate(
    { migrationId },
    {
      $set: {
        migrationId,
        checksum,
        checkpointKey,
        cursor,
        processedCount,
        ownerId,
        updatedAt: new Date()
      }
    },
    { upsert: true, new: true }
  ).lean();
}

export async function clearCheckpoint({ migrationId }) {
  return MigrationCheckpoint.deleteOne({ migrationId });
}
