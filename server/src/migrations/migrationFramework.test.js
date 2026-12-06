import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import mongoose from 'mongoose';
import { startReplSet, stopReplSet } from '../testUtils/replSetHelper.js';
import { discoverMigrations } from './migrationRegistry.js';
import { computeFileChecksum } from './migrationChecksum.js';
import { SchemaMigration } from './migrationHistoryRepository.js';
import {
  MigrationLock,
  acquireMigrationLock,
  releaseMigrationLock
} from './migrationLockRepository.js';
import { getMigrationStatus, planMigrations, runMigrations } from './migrationRunner.js';
import { MIGRATION_ERROR_CODES } from './migrationErrors.js';
import { parseMigrateCliArgs, sanitizeMongoUri } from '../../scripts/migrate.js';

const tempDirs = [];

async function makeTempMigrationsDir(files) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'paperless-mig-test-'));
  tempDirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    await fs.writeFile(path.join(dir, name), content, 'utf8');
  }
  return dir;
}

describe('Migration Framework — Unit & CLI Validation', () => {
  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it('discovers migrations deterministically, computes SHA-256, and rejects invalid/duplicate definitions', async () => {
    const dir = await makeTempMigrationsDir({
      '000002_second.mjs':
        "export default { id: '000002_second', version: 2, name: 'second', requiresTransaction: false, async up() {} };",
      '000001_first.mjs':
        "export default { id: '000001_first', version: 1, name: 'first', requiresTransaction: true, async up() {} };"
    });

    const list = await discoverMigrations(dir);
    expect(list.map((m) => m.id)).toEqual(['000001_first', '000002_second']);
    expect(list[0].checksum).toBe(await computeFileChecksum(path.join(dir, '000001_first.mjs')));

    const badNameDir = await makeTempMigrationsDir({ 'bad.mjs': 'export default {};' });
    await expect(discoverMigrations(badNameDir)).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.INVALID_DEFINITION
    });

    const dupDir = await makeTempMigrationsDir({
      '000001_a.mjs':
        "export default { id: 'same_id', version: 1, name: 'a', requiresTransaction: false, async up() {} };",
      '000002_b.mjs':
        "export default { id: 'same_id', version: 2, name: 'b', requiresTransaction: false, async up() {} };"
    });
    await expect(discoverMigrations(dupDir)).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.DUPLICATE_ID
    });
  });

  it('enforces CLI database targeting, explicit migrate authorization, and secret sanitization', () => {
    expect(sanitizeMongoUri('mongodb://admin:supersecret@db.internal:27017/paperless')).toBe(
      'mongodb://db.internal:27017/paperless'
    );

    expect(() => parseMigrateCliArgs(['status'], {})).toThrow(/MIGRATION_MONGO_URI/);
    expect(() =>
      parseMigrateCliArgs(['migrate', '--db-name=test_db'], {
        MIGRATION_MONGO_URI: 'mongodb://localhost:27017/test_db'
      })
    ).toThrow(/--confirm-migrate/);

    const parsed = parseMigrateCliArgs(['migrate', '--db-name=test_db', '--confirm-migrate'], {
      MIGRATION_MONGO_URI: 'mongodb://localhost:27017/test_db'
    });
    expect(parsed.command).toBe('migrate');
    expect(parsed.dbName).toBe('test_db');
  });
});

describe('Migration Framework — MongoMemoryReplSet Integration', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await startReplSet([SchemaMigration, MigrationLock]);
  }, 60000);

  afterAll(async () => {
    await stopReplSet(replSet);
  });

  beforeEach(async () => {
    await SchemaMigration.deleteMany({});
    await MigrationLock.deleteMany({});
    await mongoose.connection.db.collection('mig_test_items').deleteMany({});
  });

  afterEach(async () => {
    while (tempDirs.length > 0) {
      await fs.rm(tempDirs.pop(), { recursive: true, force: true });
    }
  });

  it('applies pending migrations sequentially, persists history, and skips already applied', async () => {
    const dir = await makeTempMigrationsDir({
      '000001_create_item.mjs': `
        export default {
          id: '000001_create_item',
          version: 1,
          name: 'create item',
          requiresTransaction: true,
          async up({ db, session }) {
            await db.collection('mig_test_items').insertOne({ key: 'k1' }, { session });
          },
        };
      `
    });

    const plan1 = await planMigrations({ migrationsDir: dir });
    expect(plan1.pending).toHaveLength(1);
    expect(plan1.blocked).toBe(false);

    const res1 = await runMigrations({ migrationsDir: dir });
    expect(res1.appliedCount).toBe(1);
    expect(res1.appliedIds).toEqual(['000001_create_item']);

    const status = await getMigrationStatus({ migrationsDir: dir });
    expect(status.applied).toHaveLength(1);
    expect(status.pending).toHaveLength(0);

    const res2 = await runMigrations({ migrationsDir: dir });
    expect(res2.appliedCount).toBe(0);
  });

  it('enforces atomic lock acquisition, concurrent runner rejection, and owner-only release', async () => {
    const [r1, r2] = await Promise.allSettled([
      acquireMigrationLock({ ownerId: 'runner-1' }),
      acquireMigrationLock({ ownerId: 'runner-2' })
    ]);

    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.code).toBe(MIGRATION_ERROR_CODES.LOCK_CONFLICT);

    await expect(releaseMigrationLock({ ownerId: 'wrong-owner' })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.LOCK_RELEASE_FAILED
    });

    await releaseMigrationLock({ ownerId: fulfilled[0].value.ownerId });
    expect(await MigrationLock.countDocuments({})).toBe(0);
  });

  it('rolls back transactional migration on failure, records failed state, and blocks subsequent runs', async () => {
    const dir = await makeTempMigrationsDir({
      '000001_failing_tx.mjs': `
        export default {
          id: '000001_failing_tx',
          version: 1,
          name: 'failing tx',
          requiresTransaction: true,
          async up({ db, session }) {
            await db.collection('mig_test_items').insertOne({ key: 'should_rollback' }, { session });
            throw new Error('boom');
          },
        };
      `
    });

    await expect(runMigrations({ migrationsDir: dir })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.EXECUTION_FAILED
    });

    expect(await mongoose.connection.db.collection('mig_test_items').countDocuments({})).toBe(0);
    const rec = await SchemaMigration.findOne({ id: '000001_failing_tx' }).lean();
    expect(rec.status).toBe('failed');

    await expect(runMigrations({ migrationsDir: dir })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.RUNNING_OR_INTERRUPTED
    });
  });

  it('detects historical checksum mismatch and blocks execution', async () => {
    const dir = await makeTempMigrationsDir({
      '000001_immutable.mjs': `
        export default {
          id: '000001_immutable',
          version: 1,
          name: 'immutable',
          requiresTransaction: false,
          async up() {},
        };
      `
    });

    await runMigrations({ migrationsDir: dir });

    await fs.writeFile(
      path.join(dir, '000001_immutable.mjs'),
      "export default { id: '000001_immutable', version: 1, name: 'tampered', requiresTransaction: false, async up() {} };",
      'utf8'
    );

    await expect(runMigrations({ migrationsDir: dir })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.CHECKSUM_MISMATCH
    });
  });

  it('M57: executes optional verify() hook before applied and blocks on verification failure', async () => {
    const dir = await makeTempMigrationsDir({
      '000001_verify_fail.mjs': `export default {
  id: '000001_verify_fail',
  version: 1,
  name: 'verify fail',
  requiresTransaction: false,
  async up({ db }) {
    await db.collection('mig_test_items').insertOne({ ok: true });
  },
  async verify() {
    throw new Error('postcondition failed');
  }
};`
    });

    await expect(runMigrations({ migrationsDir: dir })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.EXECUTION_FAILED
    });
    const rec = await SchemaMigration.findOne({ id: '000001_verify_fail' }).lean();
    expect(rec.status).toBe('failed');
    expect(rec.error).toContain('postcondition failed');

    // Lock is released after verification failure
    const lock = await MigrationLock.findById('singleton').lean();
    expect(lock).toBeNull();
  });

  it('M57: rejects transactional migration opting into resumable and invalid contract metadata', async () => {
    const dir = await makeTempMigrationsDir({
      '000001_bad_resumable.mjs': `export default {
  id: '000001_bad_resumable',
  version: 1,
  name: 'bad resumable',
  requiresTransaction: true,
  resumable: true,
  async up() {}
};`
    });
    await expect(discoverMigrations(dir)).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.INVALID_DEFINITION
    });

    const dir2 = await makeTempMigrationsDir({
      '000001_bad_contract.mjs': `export default {
  id: '000001_bad_contract',
  version: 1,
  name: 'bad contract',
  requiresTransaction: false,
  phase: 'contract',
  backwardCompatible: true,
  async up() {}
};`
    });
    await expect(discoverMigrations(dir2)).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.INVALID_DEFINITION
    });
  });

  it('M57: supports resumable batch checkpointing, interruption, idempotent replay, and checksum-bound resume', async () => {
    const { resumeMigration } = await import('./migrationRunner.js');
    const { MigrationCheckpoint } = await import('./migrationCheckpointRepository.js');
    await MigrationCheckpoint.deleteMany({});

    const dir = await makeTempMigrationsDir({
      '000001_resumable_batch.mjs': `export default {
  id: '000001_resumable_batch',
  version: 1,
  name: 'resumable batch',
  requiresTransaction: false,
  resumable: true,
  phase: 'transition',
  async up({ db, checkpoint }) {
    const state = await checkpoint.load();
    let cursor = state?.cursor ?? 0;
    if (cursor < 1) {
      await db.collection('mig_test_items').updateOne({ _id: 'batch-1' }, { $set: { done: true } }, { upsert: true });
      await checkpoint.save({ cursor: 1, processedCount: 1 });
      if (!state) {
        throw new Error('simulated crash after batch 1');
      }
    }
    if (cursor < 2) {
      await db.collection('mig_test_items').updateOne({ _id: 'batch-2' }, { $set: { done: true } }, { upsert: true });
      await checkpoint.save({ cursor: 2, processedCount: 2 });
    }
  },
  async verify({ db }) {
    const count = await db.collection('mig_test_items').countDocuments({ done: true });
    if (count !== 2) throw new Error('expected 2 items');
  }
};`
    });

    await expect(runMigrations({ migrationsDir: dir })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.EXECUTION_FAILED
    });

    const cp = await MigrationCheckpoint.findOne({ migrationId: '000001_resumable_batch' }).lean();
    expect(cp).not.toBeNull();
    expect(cp.cursor).toBe(1);

    // Normal runMigrations remains blocked
    await expect(runMigrations({ migrationsDir: dir })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.RUNNING_OR_INTERRUPTED
    });

    // Explicit resume completes batch 2, runs verify(), marks applied, and clears checkpoint
    const resumed = await resumeMigration({
      migrationId: '000001_resumable_batch',
      migrationsDir: dir
    });
    expect(resumed).toEqual({ resumedId: '000001_resumable_batch', status: 'applied' });
    expect(
      await MigrationCheckpoint.findOne({ migrationId: '000001_resumable_batch' }).lean()
    ).toBeNull();
  });

  it('M57.1: enforces atomic ownership-checked stale-lock recovery and checkpoint owner/monotonicity', async () => {
    const { recoverMigrationLock, resumeMigration } = await import('./migrationRunner.js');
    const { MigrationCheckpoint, saveCheckpoint } =
      await import('./migrationCheckpointRepository.js');
    await MigrationCheckpoint.deleteMany({});

    const dir = await makeTempMigrationsDir({
      '000001_crash_recover.mjs': `export default {
  id: '000001_crash_recover',
  version: 1,
  name: 'crash recover',
  requiresTransaction: false,
  resumable: true,
  phase: 'transition',
  async up({ db, checkpoint }) {
    const state = await checkpoint.load();
    const cursor = state?.cursor ?? 0;
    if (cursor < 2) {
      await db.collection('mig_test_items').updateOne({ _id: 'item-2' }, { $set: { done: true } }, { upsert: true });
      await checkpoint.save({ cursor: 2, processedCount: 2 });
    }
  }
};`
    });
    const [m] = await discoverMigrations(dir);

    // Simulate crashed process: lock held + running history + checkpoint at cursor 1
    await acquireMigrationLock({ ownerId: 'crashed-owner-1' });
    await SchemaMigration.create({
      id: m.id,
      version: m.version,
      name: m.name,
      checksum: m.checksum,
      status: 'running',
      startedAt: new Date(),
      ownerId: 'crashed-owner-1',
      phase: 'transition',
      backwardCompatible: false
    });
    await saveCheckpoint({
      migrationId: m.id,
      checksum: m.checksum,
      cursor: 1,
      processedCount: 1,
      ownerId: 'crashed-owner-1'
    });

    // Non-owner cannot save; stale processedCount rejected
    await expect(
      saveCheckpoint({
        migrationId: m.id,
        checksum: m.checksum,
        cursor: 2,
        processedCount: 2,
        ownerId: 'wrong-owner'
      })
    ).rejects.toMatchObject({ code: MIGRATION_ERROR_CODES.LOCK_CONFLICT });

    await expect(
      saveCheckpoint({
        migrationId: m.id,
        checksum: m.checksum,
        cursor: 0,
        processedCount: 0,
        ownerId: 'crashed-owner-1'
      })
    ).rejects.toMatchObject({ code: MIGRATION_ERROR_CODES.EXECUTION_FAILED });

    // Ordinary resume fails closed with LOCK_CONFLICT (never steals lock)
    await expect(resumeMigration({ migrationId: m.id, migrationsDir: dir })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.LOCK_CONFLICT
    });

    // Recovery without quiescence confirmation or with wrong owner fails
    await expect(
      recoverMigrationLock({
        migrationId: m.id,
        expectedOwnerId: 'crashed-owner-1',
        migrationsDir: dir,
        operatorQuiescenceConfirmed: false
      })
    ).rejects.toMatchObject({ code: MIGRATION_ERROR_CODES.TARGET_INVALID });

    await expect(
      recoverMigrationLock({
        migrationId: m.id,
        expectedOwnerId: 'other-owner',
        migrationsDir: dir,
        operatorQuiescenceConfirmed: true
      })
    ).rejects.toMatchObject({ code: MIGRATION_ERROR_CODES.LOCK_CONFLICT });

    // Valid atomic recovery succeeds and preserves checkpoint
    const recRes = await recoverMigrationLock({
      migrationId: m.id,
      expectedOwnerId: 'crashed-owner-1',
      migrationsDir: dir,
      operatorQuiescenceConfirmed: true
    });
    expect(recRes).toEqual({
      recoveredMigrationId: m.id,
      recoveredOwnerId: 'crashed-owner-1',
      recoveryState: 'interrupted_with_history',
      checkpointPreserved: true
    });

    // Concurrent/second recovery fails
    await expect(
      recoverMigrationLock({
        migrationId: m.id,
        expectedOwnerId: 'crashed-owner-1',
        migrationsDir: dir,
        operatorQuiescenceConfirmed: true
      })
    ).rejects.toMatchObject({ code: MIGRATION_ERROR_CODES.LOCK_RELEASE_FAILED });

    // Resume succeeds from preserved checkpoint, and second resume is rejected
    const resumed = await resumeMigration({ migrationId: m.id, migrationsDir: dir });
    expect(resumed).toEqual({ resumedId: m.id, status: 'applied' });

    await expect(resumeMigration({ migrationId: m.id, migrationsDir: dir })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.RUNNING_OR_INTERRUPTED
    });
  });

  it('M57.2: replays batch safely when writes succeed before checkpoint save fails, and blocks invalid/regressing cursors', async () => {
    const { resumeMigration } = await import('./migrationRunner.js');
    const { MigrationCheckpoint, saveCheckpoint } =
      await import('./migrationCheckpointRepository.js');
    await MigrationCheckpoint.deleteMany({});

    const dir = await makeTempMigrationsDir({
      '000001_replay_safe.mjs': `export default {
  id: '000001_replay_safe',
  version: 1,
  name: 'replay safe',
  requiresTransaction: false,
  resumable: true,
  phase: 'transition',
  async up({ db, checkpoint }) {
    const state = await checkpoint.load();
    const cursor = state?.cursor ?? 0;
    if (cursor < 1) {
      await db.collection('mig_test_items').updateOne(
        { _id: 'replay-1' },
        { $set: { value: 'v1' } },
        { upsert: true }
      );
      if (!state && process.env.M57_2_FAIL_CP === '1') {
        throw new Error('simulated checkpoint save failure');
      }
      await checkpoint.save({ cursor: 1, processedCount: 1 });
    }
  }
};`
    });
    const [m] = await discoverMigrations(dir);

    await acquireMigrationLock({ ownerId: 'cp-owner' });
    await expect(
      saveCheckpoint({
        migrationId: m.id,
        checksum: m.checksum,
        cursor: undefined,
        processedCount: 1,
        ownerId: 'cp-owner'
      })
    ).rejects.toMatchObject({ code: MIGRATION_ERROR_CODES.EXECUTION_FAILED });

    await saveCheckpoint({
      migrationId: m.id,
      checksum: m.checksum,
      cursor: 5,
      processedCount: 5,
      ownerId: 'cp-owner'
    });
    await expect(
      saveCheckpoint({
        migrationId: m.id,
        checksum: m.checksum,
        cursor: 3,
        processedCount: 5,
        ownerId: 'cp-owner'
      })
    ).rejects.toMatchObject({ code: MIGRATION_ERROR_CODES.EXECUTION_FAILED });
    await releaseMigrationLock({ ownerId: 'cp-owner' });
    await MigrationCheckpoint.deleteMany({});

    process.env.M57_2_FAIL_CP = '1';
    await expect(runMigrations({ migrationsDir: dir })).rejects.toMatchObject({
      code: MIGRATION_ERROR_CODES.EXECUTION_FAILED
    });
    delete process.env.M57_2_FAIL_CP;

    const resumed = await resumeMigration({ migrationId: m.id, migrationsDir: dir });
    expect(resumed).toEqual({ resumedId: m.id, status: 'applied' });
    const count = await mongoose.connection.db
      .collection('mig_test_items')
      .countDocuments({ _id: 'replay-1' });
    expect(count).toBe(1);

    expect(() =>
      parseMigrateCliArgs(
        [
          'recover-lock',
          '--db-name=paperless',
          '--id=000001_replay_safe',
          '--expected-owner=o1',
          '--confirm-quiescence'
        ],
        { MIGRATION_MONGO_URI: 'mongodb://localhost:27017/paperless' }
      )
    ).toThrow(/--confirm-recover-lock/);
  });

  it('M59: supports lock-only and applied-stale-lock recovery, rejects legacy ambiguous locks, and serializes concurrent runMigrations', async () => {
    const { recoverMigrationLock } = await import('./migrationRunner.js');

    const dir = await makeTempMigrationsDir({
      '000001_m59_test.mjs': `export default {
  id: '000001_m59_test',
  version: 1,
  name: 'm59 test',
  requiresTransaction: false,
  async up({ db }) {
    await db.collection('mig_test_items').insertOne({ m59: true });
  }
};`
    });
    const [m] = await discoverMigrations(dir);

    // 1. Legacy lock-only without metadata fails closed
    await acquireMigrationLock({ ownerId: 'legacy-lock-only' });
    await expect(
      recoverMigrationLock({
        migrationId: m.id,
        expectedOwnerId: 'legacy-lock-only',
        migrationsDir: dir,
        operatorQuiescenceConfirmed: true
      })
    ).rejects.toMatchObject({ code: MIGRATION_ERROR_CODES.LOCK_CONFLICT });
    await releaseMigrationLock({ ownerId: 'legacy-lock-only' });

    // 2. Lock-only with operation metadata recovers cleanly
    await acquireMigrationLock({
      ownerId: 'meta-lock-only',
      operationType: 'resume',
      migrationId: m.id,
      checksum: m.checksum
    });
    const lockOnlyRes = await recoverMigrationLock({
      migrationId: m.id,
      expectedOwnerId: 'meta-lock-only',
      migrationsDir: dir,
      operatorQuiescenceConfirmed: true
    });
    expect(lockOnlyRes.recoveryState).toBe('lock_only');

    // 3. Concurrent runMigrations: only one executes, second fails with LOCK_CONFLICT
    const [r1, r2] = await Promise.allSettled([
      runMigrations({ migrationsDir: dir, ownerId: 'runner-1' }),
      runMigrations({ migrationsDir: dir, ownerId: 'runner-2' })
    ]);
    const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
    const rejected = [r1, r2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.code).toBe(MIGRATION_ERROR_CODES.LOCK_CONFLICT);
    expect(
      await mongoose.connection.db.collection('mig_test_items').countDocuments({ m59: true })
    ).toBe(1);

    // 4. No-pending runMigrations releases lock cleanly
    const noopRes = await runMigrations({ migrationsDir: dir, ownerId: 'runner-noop' });
    expect(noopRes).toEqual({ appliedCount: 0, appliedIds: [] });
    expect(await MigrationLock.findById('singleton').lean()).toBeNull();

    // 5. Applied-history + stale-lock recovery succeeds without rerunning migration
    const appliedOwnerId = r1.status === 'fulfilled' ? 'runner-1' : 'runner-2';
    await acquireMigrationLock({
      ownerId: appliedOwnerId,
      operationType: 'run',
      migrationId: m.id,
      checksum: m.checksum
    });
    const appliedRec = await recoverMigrationLock({
      migrationId: m.id,
      expectedOwnerId: appliedOwnerId,
      migrationsDir: dir,
      operatorQuiescenceConfirmed: true
    });
    expect(appliedRec.recoveryState).toBe('applied_stale_lock');
    expect(await MigrationLock.findById('singleton').lean()).toBeNull();
  });
});
