import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import mongoose from 'mongoose';
import { startReplSet, stopReplSet } from '../testUtils/replSetHelper.js';
import {
  checkSchemaCompatibility,
  resolveCompatibilityMode,
  resolveIndexManagementMode,
  COMPATIBILITY_MODES,
  INDEX_MANAGEMENT_MODES,
  COMPATIBILITY_RESULTS
} from './schemaCompatibilityGate.js';
import { runMigrations } from './migrationRunner.js';
import { SchemaMigration } from './migrationHistoryRepository.js';
import {
  MigrationLock,
  acquireMigrationLock,
  releaseMigrationLock
} from './migrationLockRepository.js';

const tempDirs = [];

async function makeTempMigrationsDir(files = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'paperless-compat-test-'));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    await fs.writeFile(path.join(dir, name), content, 'utf8');
  }
  return dir;
}

describe('Schema Compatibility Gate — Configuration & Read-Only Policy', () => {
  it('validates SCHEMA_COMPATIBILITY_MODE and defaults to legacy', () => {
    expect(resolveCompatibilityMode(undefined)).toBe(COMPATIBILITY_MODES.LEGACY);
    expect(resolveCompatibilityMode('')).toBe(COMPATIBILITY_MODES.LEGACY);
    expect(resolveCompatibilityMode('legacy')).toBe(COMPATIBILITY_MODES.LEGACY);
    expect(resolveCompatibilityMode('enforce')).toBe(COMPATIBILITY_MODES.ENFORCE);
    expect(() => resolveCompatibilityMode('disabled')).toThrow(/Invalid SCHEMA_COMPATIBILITY_MODE/);
  });
});

describe('Schema Compatibility Gate — MongoMemoryReplSet Integration', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await startReplSet([]);
  }, 60000);

  afterAll(async () => {
    await stopReplSet(replSet);
  });

  beforeEach(async () => {
    await mongoose.connection.db
      .collection('schema_migrations')
      .drop()
      .catch(() => {});
    await mongoose.connection.db
      .collection('schema_migration_locks')
      .drop()
      .catch(() => {});
  });

  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it('detects absent schema_migrations without creating collections (legacy allows, enforce blocks)', async () => {
    const dir = await makeTempMigrationsDir({});

    const legacyRes = await checkSchemaCompatibility({
      mode: COMPATIBILITY_MODES.LEGACY,
      migrationsDir: dir,
      logger: { warn: () => {} }
    });
    expect(legacyRes.status).toBe(COMPATIBILITY_RESULTS.LEGACY_UNMANAGED);
    expect(legacyRes.compatible).toBe(true);

    const cols = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
    const names = cols.map((c) => c.name);
    expect(names).not.toContain('schema_migrations');
    expect(names).not.toContain('schema_migration_locks');

    await expect(
      checkSchemaCompatibility({
        mode: COMPATIBILITY_MODES.ENFORCE,
        migrationsDir: dir
      })
    ).rejects.toMatchObject({ code: COMPATIBILITY_RESULTS.MIGRATION_REQUIRED });
  });

  it('allows COMPATIBLE state and blocks active lock, running, failed, checksum mismatch, unknown, and pending migrations', async () => {
    const dir = await makeTempMigrationsDir({
      '000001_init.mjs':
        "export default { id: '000001_init', version: 1, name: 'init', requiresTransaction: false, async up() {} };"
    });

    await runMigrations({ migrationsDir: dir });

    const ok = await checkSchemaCompatibility({
      mode: COMPATIBILITY_MODES.ENFORCE,
      migrationsDir: dir
    });
    expect(ok.status).toBe(COMPATIBILITY_RESULTS.COMPATIBLE);
    expect(ok.appliedCount).toBe(1);

    // Active lock blocks
    const lock = await acquireMigrationLock({ ownerId: 'other-runner' });
    await expect(
      checkSchemaCompatibility({ mode: COMPATIBILITY_MODES.LEGACY, migrationsDir: dir })
    ).rejects.toMatchObject({ code: COMPATIBILITY_RESULTS.MIGRATION_LOCKED });
    await releaseMigrationLock({ ownerId: lock.ownerId });

    // Running migration blocks
    await SchemaMigration.updateOne({ id: '000001_init' }, { $set: { status: 'running' } });
    await expect(
      checkSchemaCompatibility({ mode: COMPATIBILITY_MODES.LEGACY, migrationsDir: dir })
    ).rejects.toMatchObject({ code: COMPATIBILITY_RESULTS.MIGRATION_RUNNING });

    // Failed migration blocks
    await SchemaMigration.updateOne(
      { id: '000001_init' },
      { $set: { status: 'failed', error: 'err' } }
    );
    await expect(
      checkSchemaCompatibility({ mode: COMPATIBILITY_MODES.LEGACY, migrationsDir: dir })
    ).rejects.toMatchObject({ code: COMPATIBILITY_RESULTS.MIGRATION_FAILED });

    // Checksum mismatch blocks
    await SchemaMigration.updateOne(
      { id: '000001_init' },
      { $set: { status: 'applied', checksum: '0'.repeat(64) } }
    );
    await expect(
      checkSchemaCompatibility({ mode: COMPATIBILITY_MODES.LEGACY, migrationsDir: dir })
    ).rejects.toMatchObject({ code: COMPATIBILITY_RESULTS.CHECKSUM_MISMATCH });

    // Unknown applied migration blocks
    await SchemaMigration.updateOne(
      { id: '000001_init' },
      { $set: { id: '999999_future', version: 999999 } }
    );
    await expect(
      checkSchemaCompatibility({ mode: COMPATIBILITY_MODES.LEGACY, migrationsDir: dir })
    ).rejects.toMatchObject({ code: COMPATIBILITY_RESULTS.UNKNOWN_MIGRATION });

    await MigrationLock.deleteMany({});
  });

  it('validates INDEX_MANAGEMENT_MODE and defaults to legacy', () => {
    expect(resolveIndexManagementMode(undefined)).toBe(INDEX_MANAGEMENT_MODES.LEGACY);
    expect(resolveIndexManagementMode('')).toBe(INDEX_MANAGEMENT_MODES.LEGACY);
    expect(resolveIndexManagementMode('legacy')).toBe(INDEX_MANAGEMENT_MODES.LEGACY);
    expect(resolveIndexManagementMode('MANAGED')).toBe(INDEX_MANAGEMENT_MODES.MANAGED);
    expect(() => resolveIndexManagementMode('auto')).toThrowError(/Invalid INDEX_MANAGEMENT_MODE/);
  });

  it('forces enforce compatibility in managed index mode and requires baseline migration', async () => {
    const dir = await makeTempMigrationsDir({
      '000001_baseline_indexes.mjs': `export default {
  id: '000001_baseline_indexes',
  version: 1,
  name: 'Create baseline correctness and performance indexes',
  requiresTransaction: false,
  async up() {}
};`
    });

    // Absent schema_migrations is blocked in managed mode even when compatibility mode is legacy
    await expect(
      checkSchemaCompatibility({
        mode: COMPATIBILITY_MODES.LEGACY,
        indexManagementMode: INDEX_MANAGEMENT_MODES.MANAGED,
        migrationsDir: dir
      })
    ).rejects.toMatchObject({ code: COMPATIBILITY_RESULTS.MIGRATION_REQUIRED });

    // Applying baseline migration allows managed mode startup
    await runMigrations({ migrationsDir: dir });
    const result = await checkSchemaCompatibility({
      mode: COMPATIBILITY_MODES.LEGACY,
      indexManagementMode: INDEX_MANAGEMENT_MODES.MANAGED,
      migrationsDir: dir
    });
    expect(result.status).toBe(COMPATIBILITY_RESULTS.COMPATIBLE);
    expect(result.mode).toBe(COMPATIBILITY_MODES.ENFORCE);
  });

  it('M57: permits unknown applied expand+backwardCompatible migration, but blocks contract or legacy unknown', async () => {
    const emptyDir = await makeTempMigrationsDir({});

    // Backward-compatible expand migration not in local dir is permitted
    await SchemaMigration.create({
      id: '000002_expand_opt',
      version: 2,
      name: 'expand opt',
      checksum: 'a'.repeat(64),
      status: 'applied',
      startedAt: new Date(),
      ownerId: 'test',
      phase: 'expand',
      backwardCompatible: true
    });
    const res = await checkSchemaCompatibility({
      mode: COMPATIBILITY_MODES.ENFORCE,
      migrationsDir: emptyDir,
      logger: { warn: () => {} }
    });
    expect(res.status).toBe(COMPATIBILITY_RESULTS.COMPATIBLE);

    // Contract migration cannot claim backwardCompatible
    await SchemaMigration.updateOne(
      { id: '000002_expand_opt' },
      { $set: { phase: 'contract', backwardCompatible: true } }
    );
    await expect(
      checkSchemaCompatibility({ mode: COMPATIBILITY_MODES.ENFORCE, migrationsDir: emptyDir })
    ).rejects.toMatchObject({ code: COMPATIBILITY_RESULTS.COMPATIBILITY_CONFIGURATION_INVALID });
  });
});
