import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import {
  getMigrationStatus,
  planMigrations,
  runMigrations,
  resumeMigration,
  recoverMigrationLock
} from '../src/migrations/migrationRunner.js';
import { MigrationError, MIGRATION_ERROR_CODES } from '../src/migrations/migrationErrors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '../migrations');

export function sanitizeMongoUri(uri) {
  try {
    const parsed = new URL(uri);
    const dbName = parsed.pathname.replace(/^\//, '') || '(none)';
    return `${parsed.protocol}//${parsed.host}/${dbName}`;
  } catch {
    return '[INVALID_URI]';
  }
}

export function parseMigrateCliArgs(argv = process.argv.slice(2), env = process.env) {
  const command = argv.find((a) => !a.startsWith('--'));
  if (!command || !['status', 'plan', 'migrate', 'resume', 'recover-lock'].includes(command)) {
    throw new MigrationError(
      'Usage: node scripts/migrate.js <status|plan|migrate|resume|recover-lock> --db-name=<name> [--id=<migrationId>] [--expected-owner=<ownerId>] [--confirm-migrate] [--confirm-quiescence --confirm-recover-lock]',
      { code: MIGRATION_ERROR_CODES.TARGET_INVALID, exitCode: 1 }
    );
  }

  const dbNameArg = argv
    .find((a) => a.startsWith('--db-name='))
    ?.slice('--db-name='.length)
    ?.trim();
  const dbUri = (
    argv.find((a) => a.startsWith('--db-uri='))?.slice('--db-uri='.length) ||
    env.MIGRATION_MONGO_URI ||
    ''
  ).trim();
  const confirmMigrate = argv.includes('--confirm-migrate');
  const confirmQuiescence = argv.includes('--confirm-quiescence');
  const confirmRecoverLock = argv.includes('--confirm-recover-lock');
  const migrationId = argv
    .find((a) => a.startsWith('--id='))
    ?.slice('--id='.length)
    ?.trim();
  const expectedOwnerId = argv
    .find((a) => a.startsWith('--expected-owner='))
    ?.slice('--expected-owner='.length)
    ?.trim();

  if (!dbUri || !dbNameArg) {
    throw new MigrationError(
      'Explicit MIGRATION_MONGO_URI (or --db-uri) and --db-name=<name> are required',
      { code: MIGRATION_ERROR_CODES.TARGET_INVALID, exitCode: 1 }
    );
  }

  if ((command === 'migrate' || command === 'resume') && !confirmMigrate) {
    throw new MigrationError(
      'Refusing to execute migrations without explicit --confirm-migrate authorization flag',
      { code: MIGRATION_ERROR_CODES.TARGET_INVALID, exitCode: 1 }
    );
  }

  if (command === 'resume' && !migrationId) {
    throw new MigrationError('resume requires --id=<migrationId>', {
      code: MIGRATION_ERROR_CODES.TARGET_INVALID,
      exitCode: 1
    });
  }

  if (command === 'recover-lock') {
    if (!confirmQuiescence || !confirmRecoverLock || !migrationId || !expectedOwnerId) {
      throw new MigrationError(
        'recover-lock requires --id=<migrationId> --expected-owner=<ownerId> --confirm-quiescence --confirm-recover-lock',
        { code: MIGRATION_ERROR_CODES.TARGET_INVALID, exitCode: 1 }
      );
    }
  }

  return {
    command,
    dbUri,
    dbName: dbNameArg,
    migrationId,
    expectedOwnerId,
    confirmQuiescence,
    migrationsDir: DEFAULT_MIGRATIONS_DIR
  };
}

export async function runMigrateCli({
  argv = process.argv.slice(2),
  env = process.env,
  logger = console
} = {}) {
  const config = parseMigrateCliArgs(argv, env);
  logger.info(`Target: ${sanitizeMongoUri(config.dbUri)} (dbName=${config.dbName})`);

  await mongoose.connect(config.dbUri, { dbName: config.dbName });
  try {
    if (config.command === 'status') {
      const status = await getMigrationStatus({ migrationsDir: config.migrationsDir });
      logger.info(JSON.stringify(status, null, 2));
      return { exitCode: 0, result: status };
    }
    if (config.command === 'plan') {
      const plan = await planMigrations({ migrationsDir: config.migrationsDir });
      logger.info(JSON.stringify(plan, null, 2));
      return { exitCode: plan.blocked ? 5 : 0, result: plan };
    }
    if (config.command === 'recover-lock') {
      const res = await recoverMigrationLock({
        migrationId: config.migrationId,
        expectedOwnerId: config.expectedOwnerId,
        migrationsDir: config.migrationsDir,
        operatorQuiescenceConfirmed: config.confirmQuiescence
      });
      logger.info(JSON.stringify(res, null, 2));
      return { exitCode: 0, result: res };
    }
    if (config.command === 'resume') {
      const res = await resumeMigration({
        migrationId: config.migrationId,
        migrationsDir: config.migrationsDir,
        connection: mongoose.connection
      });
      logger.info(JSON.stringify(res, null, 2));
      return { exitCode: 0, result: res };
    }
    const res = await runMigrations({
      migrationsDir: config.migrationsDir,
      connection: mongoose.connection
    });
    logger.info(JSON.stringify(res, null, 2));
    return { exitCode: 0, result: res };
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runMigrateCli()
    .then((r) => process.exit(r.exitCode))
    .catch((err) => {
      console.error(err?.message || String(err));
      process.exit(err?.exitCode || 1);
    });
}
