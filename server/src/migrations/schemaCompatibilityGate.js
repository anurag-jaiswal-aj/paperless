import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { discoverMigrations } from './migrationRegistry.js';
import { MigrationError } from './migrationErrors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

export const COMPATIBILITY_MODES = {
  LEGACY: 'legacy',
  ENFORCE: 'enforce'
};

export const INDEX_MANAGEMENT_MODES = {
  LEGACY: 'legacy',
  MANAGED: 'managed'
};

export const COMPATIBILITY_RESULTS = {
  COMPATIBLE: 'COMPATIBLE',
  LEGACY_UNMANAGED: 'LEGACY_UNMANAGED',
  MIGRATION_REQUIRED: 'MIGRATION_REQUIRED',
  MIGRATION_RUNNING: 'MIGRATION_RUNNING',
  MIGRATION_FAILED: 'MIGRATION_FAILED',
  CHECKSUM_MISMATCH: 'CHECKSUM_MISMATCH',
  UNKNOWN_MIGRATION: 'UNKNOWN_MIGRATION',
  MIGRATION_LOCKED: 'MIGRATION_LOCKED',
  COMPATIBILITY_CONFIGURATION_INVALID: 'COMPATIBILITY_CONFIGURATION_INVALID'
};

export function resolveCompatibilityMode(modeInput) {
  if (modeInput === undefined || modeInput === null || String(modeInput).trim() === '') {
    return COMPATIBILITY_MODES.LEGACY;
  }
  const normalized = String(modeInput).trim().toLowerCase();
  if (normalized !== COMPATIBILITY_MODES.LEGACY && normalized !== COMPATIBILITY_MODES.ENFORCE) {
    throw new MigrationError(
      `Invalid SCHEMA_COMPATIBILITY_MODE '${modeInput}': must be 'legacy' or 'enforce'`,
      { code: COMPATIBILITY_RESULTS.COMPATIBILITY_CONFIGURATION_INVALID, exitCode: 1 }
    );
  }
  return normalized;
}

export function resolveIndexManagementMode(modeInput = process.env.INDEX_MANAGEMENT_MODE) {
  if (modeInput === undefined || modeInput === null || String(modeInput).trim() === '') {
    return INDEX_MANAGEMENT_MODES.LEGACY;
  }
  const normalized = String(modeInput).trim().toLowerCase();
  if (
    normalized !== INDEX_MANAGEMENT_MODES.LEGACY &&
    normalized !== INDEX_MANAGEMENT_MODES.MANAGED
  ) {
    throw new MigrationError(
      `Invalid INDEX_MANAGEMENT_MODE '${modeInput}': must be 'legacy' or 'managed'`,
      { code: COMPATIBILITY_RESULTS.COMPATIBILITY_CONFIGURATION_INVALID, exitCode: 1 }
    );
  }
  return normalized;
}

/**
 * Read-only startup schema compatibility gate.
 * Never creates collections, indexes, lock records, or migration history.
 */
export async function checkSchemaCompatibility({
  mode: rawMode = process.env.SCHEMA_COMPATIBILITY_MODE,
  indexManagementMode: rawIndexManagementMode = process.env.INDEX_MANAGEMENT_MODE,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  connection = mongoose.connection,
  logger = console
} = {}) {
  const indexManagementMode = resolveIndexManagementMode(rawIndexManagementMode);
  const resolvedMode = resolveCompatibilityMode(rawMode);
  const mode =
    indexManagementMode === INDEX_MANAGEMENT_MODES.MANAGED
      ? COMPATIBILITY_MODES.ENFORCE
      : resolvedMode;
  const db = connection?.db;
  if (!db) {
    throw new MigrationError(
      'Database connection is not initialized for schema compatibility check',
      {
        code: 'COMPATIBILITY_CHECK_FAILED',
        exitCode: 1
      }
    );
  }

  // 1. Check for active singleton migration lock (read-only)
  const lockCols = await db
    .listCollections({ name: 'schema_migration_locks' }, { nameOnly: true })
    .toArray();
  if (lockCols.length > 0) {
    const activeLock = await db.collection('schema_migration_locks').findOne({ _id: 'singleton' });
    if (activeLock) {
      throw new MigrationError(
        `Migration execution lock is currently held (ownerId=${activeLock.ownerId}); startup blocked`,
        { code: COMPATIBILITY_RESULTS.MIGRATION_LOCKED, exitCode: 1 }
      );
    }
  }

  // 2. Check if schema_migrations collection exists (read-only)
  const historyCols = await db
    .listCollections({ name: 'schema_migrations' }, { nameOnly: true })
    .toArray();

  const migrations = await discoverMigrations(migrationsDir);

  if (historyCols.length === 0) {
    if (mode === COMPATIBILITY_MODES.LEGACY) {
      logger.warn?.(
        'Schema compatibility is unmanaged (schema_migrations collection absent; SCHEMA_COMPATIBILITY_MODE=legacy). Run migrate.js status/plan to inspect.',
        { event: 'startup.schema_legacy_unmanaged', mode }
      );
      return {
        status: COMPATIBILITY_RESULTS.LEGACY_UNMANAGED,
        compatible: true,
        mode,
        appliedCount: 0,
        pendingIds: migrations.map((m) => m.id)
      };
    }
    throw new MigrationError(
      'schema_migrations collection is absent under SCHEMA_COMPATIBILITY_MODE=enforce. Run migrate.js status/migrate before starting server.',
      { code: COMPATIBILITY_RESULTS.MIGRATION_REQUIRED, exitCode: 1 }
    );
  }

  // 3. Read existing migration history without creating indexes or documents
  const historyDocs = await db
    .collection('schema_migrations')
    .find({})
    .sort({ version: 1 })
    .toArray();

  const byId = new Map(migrations.map((m) => [m.id, m]));
  const appliedIds = new Set();

  for (const doc of historyDocs) {
    if (doc.status === 'running') {
      throw new MigrationError(
        `Migration '${doc.id}' is in 'running' (interrupted) state; startup blocked`,
        { code: COMPATIBILITY_RESULTS.MIGRATION_RUNNING, exitCode: 1 }
      );
    }
    if (doc.status === 'failed') {
      throw new MigrationError(
        `Migration '${doc.id}' is in 'failed' state; startup blocked (${doc.error || 'no error detail'})`,
        { code: COMPATIBILITY_RESULTS.MIGRATION_FAILED, exitCode: 1 }
      );
    }
    if (doc.status === 'applied') {
      if (doc.phase === 'contract' && doc.backwardCompatible === true) {
        throw new MigrationError(
          `Invalid persisted metadata for '${doc.id}': contract migration cannot be backwardCompatible`,
          { code: COMPATIBILITY_RESULTS.COMPATIBILITY_CONFIGURATION_INVALID, exitCode: 1 }
        );
      }
      const local = byId.get(doc.id);
      if (!local) {
        if (doc.phase === 'expand' && doc.backwardCompatible === true) {
          logger?.warn?.(
            `[schema-gate] Permitting backward-compatible expand migration '${doc.id}' not present in this application version`
          );
          continue;
        }
        throw new MigrationError(
          `Database has applied migration '${doc.id}' which is unknown to this application version`,
          { code: COMPATIBILITY_RESULTS.UNKNOWN_MIGRATION, exitCode: 1 }
        );
      }
      if (doc.checksum !== local.checksum) {
        throw new MigrationError(
          `Checksum mismatch for applied migration '${doc.id}': startup blocked`,
          { code: COMPATIBILITY_RESULTS.CHECKSUM_MISMATCH, exitCode: 1 }
        );
      }
      appliedIds.add(doc.id);
    }
  }

  const pendingIds = migrations.filter((m) => !appliedIds.has(m.id)).map((m) => m.id);
  if (pendingIds.length > 0) {
    if (mode === COMPATIBILITY_MODES.LEGACY && historyDocs.length === 0) {
      logger.warn?.(
        'Schema compatibility is unmanaged (schema_migrations is empty; SCHEMA_COMPATIBILITY_MODE=legacy).',
        { event: 'startup.schema_legacy_unmanaged', mode }
      );
      return {
        status: COMPATIBILITY_RESULTS.LEGACY_UNMANAGED,
        compatible: true,
        mode,
        appliedCount: 0,
        pendingIds
      };
    }
    throw new MigrationError(
      `Pending required migrations must be applied before startup: ${pendingIds.join(', ')}`,
      { code: COMPATIBILITY_RESULTS.MIGRATION_REQUIRED, exitCode: 1 }
    );
  }

  return {
    status: COMPATIBILITY_RESULTS.COMPATIBLE,
    compatible: true,
    mode,
    appliedCount: appliedIds.size,
    pendingIds: []
  };
}
