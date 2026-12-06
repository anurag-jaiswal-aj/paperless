import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { computeFileChecksum } from './migrationChecksum.js';
import { MigrationError, MIGRATION_ERROR_CODES } from './migrationErrors.js';

const FILENAME_PATTERN = /^(\d{6})_([a-z0-9_]+)\.mjs$/;

/**
 * Discovers, validates, and deterministically orders migration files.
 */
export async function discoverMigrations(migrationsDir) {
  let entries;
  try {
    entries = await fs.readdir(migrationsDir, { withFileTypes: true });
  } catch (err) {
    throw new MigrationError(
      `Failed to read migrations directory ${migrationsDir}: ${err?.message || String(err)}`,
      { code: MIGRATION_ERROR_CODES.INVALID_DEFINITION, exitCode: 1, cause: err }
    );
  }

  const mjsFiles = entries
    .filter((e) => e.isFile() && e.name.endsWith('.mjs'))
    .map((e) => e.name)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const seenIds = new Set();
  const seenVersions = new Set();
  const migrations = [];

  for (const filename of mjsFiles) {
    const match = FILENAME_PATTERN.exec(filename);
    if (!match) {
      throw new MigrationError(
        `Invalid migration filename '${filename}': must match NNNNNN_description.mjs`,
        { code: MIGRATION_ERROR_CODES.INVALID_DEFINITION, exitCode: 1 }
      );
    }

    const filePath = path.join(migrationsDir, filename);
    const checksum = await computeFileChecksum(filePath);
    const mod = await import(`${pathToFileURL(filePath).href}?v=${checksum}`);
    const def = mod.default || mod;

    if (
      !def ||
      typeof def.id !== 'string' ||
      def.id.trim().length === 0 ||
      typeof def.version !== 'number' ||
      !Number.isInteger(def.version) ||
      def.version <= 0 ||
      typeof def.name !== 'string' ||
      def.name.trim().length === 0 ||
      typeof def.requiresTransaction !== 'boolean' ||
      typeof def.up !== 'function'
    ) {
      throw new MigrationError(
        `Invalid migration definition in '${filename}': requires id, integer version > 0, name, boolean requiresTransaction, and up()`,
        { code: MIGRATION_ERROR_CODES.INVALID_DEFINITION, exitCode: 1 }
      );
    }

    const VALID_PHASES = ['baseline', 'expand', 'transition', 'contract'];
    const phase = def.phase ?? 'baseline';
    if (!VALID_PHASES.includes(phase)) {
      throw new MigrationError(
        `Invalid migration phase '${def.phase}' in '${filename}': must be one of ${VALID_PHASES.join(', ')}`,
        { code: MIGRATION_ERROR_CODES.INVALID_DEFINITION, exitCode: 1 }
      );
    }

    if (def.backwardCompatible !== undefined && typeof def.backwardCompatible !== 'boolean') {
      throw new MigrationError(`Invalid backwardCompatible in '${filename}': must be a boolean`, {
        code: MIGRATION_ERROR_CODES.INVALID_DEFINITION,
        exitCode: 1
      });
    }
    const backwardCompatible = def.backwardCompatible ?? false;
    if (phase === 'contract' && backwardCompatible === true) {
      throw new MigrationError(
        `Invalid migration '${filename}': contract migrations cannot be backwardCompatible`,
        { code: MIGRATION_ERROR_CODES.INVALID_DEFINITION, exitCode: 1 }
      );
    }

    if (def.verify !== undefined && typeof def.verify !== 'function') {
      throw new MigrationError(`Invalid verify hook in '${filename}': must be a function`, {
        code: MIGRATION_ERROR_CODES.INVALID_DEFINITION,
        exitCode: 1
      });
    }

    if (def.resumable !== undefined && typeof def.resumable !== 'boolean') {
      throw new MigrationError(`Invalid resumable flag in '${filename}': must be a boolean`, {
        code: MIGRATION_ERROR_CODES.INVALID_DEFINITION,
        exitCode: 1
      });
    }
    const resumable = def.resumable ?? false;
    if (resumable && def.requiresTransaction) {
      throw new MigrationError(
        `Invalid migration '${filename}': transactional migrations cannot opt into nontransactional checkpointing (resumable: true requires requiresTransaction: false)`,
        { code: MIGRATION_ERROR_CODES.INVALID_DEFINITION, exitCode: 1 }
      );
    }

    if (seenIds.has(def.id) || seenVersions.has(def.version)) {
      throw new MigrationError(
        `Duplicate migration id '${def.id}' or version ${def.version} in '${filename}'`,
        { code: MIGRATION_ERROR_CODES.DUPLICATE_ID, exitCode: 1 }
      );
    }

    const expectedVersion = Number(match[1]);
    if (def.version !== expectedVersion) {
      throw new MigrationError(
        `Migration version ${def.version} in '${filename}' does not match filename prefix ${expectedVersion}`,
        { code: MIGRATION_ERROR_CODES.ORDER_CONFLICT, exitCode: 1 }
      );
    }

    seenIds.add(def.id);
    seenVersions.add(def.version);
    migrations.push({
      id: def.id,
      version: def.version,
      name: def.name,
      requiresTransaction: def.requiresTransaction,
      phase,
      backwardCompatible,
      resumable,
      up: def.up,
      verify: def.verify ?? null,
      filename,
      filePath,
      checksum
    });
  }

  return migrations.sort((a, b) => a.version - b.version);
}
