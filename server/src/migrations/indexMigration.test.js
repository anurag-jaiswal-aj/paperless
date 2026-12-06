import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { startReplSet, stopReplSet } from '../testUtils/replSetHelper.js';
import { ensureCollectionIndex } from './indexMigrationHelper.js';
import { runMigrations } from './migrationRunner.js';
import {
  checkSchemaCompatibility,
  COMPATIBILITY_MODES,
  COMPATIBILITY_RESULTS
} from './schemaCompatibilityGate.js';
import { SchemaMigration } from './migrationHistoryRepository.js';
import { MigrationLock } from './migrationLockRepository.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

describe('Baseline Index Migration (M54) — MongoMemoryReplSet Integration', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await startReplSet([]);
  }, 60000);

  afterAll(async () => {
    await stopReplSet(replSet);
  });

  beforeEach(async () => {
    const cols = await mongoose.connection.db.listCollections({}, { nameOnly: true }).toArray();
    for (const c of cols) {
      await mongoose.connection.db
        .collection(c.name)
        .drop()
        .catch(() => {});
    }
  });

  it('creates all baseline indexes on a fresh DB, enforces unique/TTL constraints, and passes M52 enforce gate', async () => {
    const res = await runMigrations({ migrationsDir: MIGRATIONS_DIR });
    expect(res.appliedCount).toBe(2);
    expect(res.appliedIds).toEqual(['000001_baseline_indexes', '000002_workspace_foundation']);

    const db = mongoose.connection.db;
    const userIndexes = await db.collection('users').indexes();
    expect(userIndexes.some((i) => i.name === 'idx_users_email_unique' && i.unique === true)).toBe(
      true
    );

    const sjIndexes = await db.collection('storage_operations').indexes();
    expect(
      sjIndexes.some(
        (i) => i.name === 'idx_storage_journal_ttl_vacuum' && i.expireAfterSeconds === 0
      )
    ).toBe(true);

    // Enforce unique constraint
    await db.collection('users').insertOne({ email: 'a@example.com' });
    await expect(db.collection('users').insertOne({ email: 'a@example.com' })).rejects.toThrow(
      /E11000/
    );

    // M52 enforce mode recognizes applied baseline migration
    const compat = await checkSchemaCompatibility({
      mode: COMPATIBILITY_MODES.ENFORCE,
      migrationsDir: MIGRATIONS_DIR
    });
    expect(compat.status).toBe(COMPATIBILITY_RESULTS.COMPATIBLE);
    expect(compat.appliedCount).toBe(2);
  });

  it('is idempotent for identical existing indexes, preserves unrelated indexes, and fails closed on conflicts', async () => {
    const db = mongoose.connection.db;
    await db.createCollection('users');
    await db.collection('users').createIndex({ custom: 1 }, { name: 'idx_custom_unrelated' });

    const first = await ensureCollectionIndex({
      db,
      collectionName: 'users',
      keys: { email: 1 },
      options: { name: 'idx_users_email_unique', unique: true }
    });
    expect(first.status).toBe('created');

    const second = await ensureCollectionIndex({
      db,
      collectionName: 'users',
      keys: { email: 1 },
      options: { name: 'idx_users_email_unique', unique: true }
    });
    expect(second.status).toBe('already_exists');

    const indexes = await db.collection('users').indexes();
    expect(indexes.some((i) => i.name === 'idx_custom_unrelated')).toBe(true);

    await expect(
      ensureCollectionIndex({
        db,
        collectionName: 'users',
        keys: { name: 1 },
        options: { name: 'idx_users_email_unique', unique: true }
      })
    ).rejects.toThrow(/Conflicting index/);
  });

  it('blocks unique index creation when duplicate data exists without modifying documents', async () => {
    const db = mongoose.connection.db;
    await db
      .collection('users')
      .insertMany([{ email: 'dup@example.com' }, { email: 'dup@example.com' }]);

    await expect(runMigrations({ migrationsDir: MIGRATIONS_DIR })).rejects.toThrow(
      /duplicate key values exist/
    );

    expect(await db.collection('users').countDocuments({ email: 'dup@example.com' })).toBe(2);
    const rec = await SchemaMigration.findOne({ id: '000001_baseline_indexes' }).lean();
    expect(rec.status).toBe('failed');
    expect(await MigrationLock.countDocuments({})).toBe(0);
  });
});
