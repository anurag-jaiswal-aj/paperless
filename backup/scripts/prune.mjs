import fsPromises from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const PRUNE_EXIT_CODES = {
  SUCCESS: 0,
  INVALID_ARGS: 1,
  PARTIAL_FAILURE: 2,
};

export const ENTRY_STATES = {
  VALID_COMPLETED: 'VALID_COMPLETED',
  INCOMPLETE: 'INCOMPLETE',
  IN_FLIGHT: 'IN_FLIGHT',
  INVALID: 'INVALID',
  SYMLINKED: 'SYMLINKED',
};

/**
 * Parses and validates CLI arguments for prune.mjs.
 */
export function parsePruneArgs(argv = []) {
  let backupRoot = '';
  let apply = false;
  let keepMin = 2;
  let orphanTtlHours = 24;

  for (const arg of argv) {
    if (arg === '--apply') {
      apply = true;
    } else if (arg.startsWith('--backup-root=')) {
      backupRoot = arg.slice('--backup-root='.length).trim();
    } else if (arg.startsWith('--keep-min=')) {
      const val = Number(arg.slice('--keep-min='.length));
      if (!Number.isInteger(val) || val < 2) {
        const err = new Error('--keep-min must be an integer >= 2');
        err.exitCode = PRUNE_EXIT_CODES.INVALID_ARGS;
        throw err;
      }
      keepMin = val;
    } else if (arg.startsWith('--orphan-ttl-hours=')) {
      const val = Number(arg.slice('--orphan-ttl-hours='.length));
      if (!Number.isInteger(val) || val <= 0) {
        const err = new Error('--orphan-ttl-hours must be a positive integer');
        err.exitCode = PRUNE_EXIT_CODES.INVALID_ARGS;
        throw err;
      }
      orphanTtlHours = val;
    }
  }

  if (!backupRoot || backupRoot.includes('\0') || backupRoot.split(/[\\/]/).includes('..')) {
    const err = new Error('Missing or unsafe --backup-root');
    err.exitCode = PRUNE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  const resolvedRoot = path.resolve(backupRoot);
  if (resolvedRoot === path.parse(resolvedRoot).root) {
    const err = new Error('Refusing to operate on filesystem root');
    err.exitCode = PRUNE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  return { backupRoot: resolvedRoot, apply, keepMin, orphanTtlHours };
}

/**
 * Classifies a single backup directory entry without following symlinks.
 */
async function classifyEntry(entryPath, entryName, { fs, nowMs, orphanTtlMs }) {
  const lstat = await fs.lstat(entryPath);
  if (lstat.isSymbolicLink()) {
    return { name: entryName, path: entryPath, state: ENTRY_STATES.SYMLINKED };
  }
  if (!lstat.isDirectory()) {
    return { name: entryName, path: entryPath, state: ENTRY_STATES.INVALID, reason: 'not-a-directory' };
  }

  const completePath = path.join(entryPath, 'BACKUP_COMPLETE.json');
  const manifestPath = path.join(entryPath, 'manifest.json');

  let completeLstat;
  try {
    completeLstat = await fs.lstat(completePath);
  } catch {
    const ageMs = nowMs - lstat.mtimeMs;
    const state = ageMs >= orphanTtlMs ? ENTRY_STATES.INCOMPLETE : ENTRY_STATES.IN_FLIGHT;
    return { name: entryName, path: entryPath, state, ageMs };
  }

  if (completeLstat.isSymbolicLink() || !completeLstat.isFile()) {
    return { name: entryName, path: entryPath, state: ENTRY_STATES.INVALID, reason: 'invalid-marker-type' };
  }

  let manifestLstat;
  try {
    manifestLstat = await fs.lstat(manifestPath);
  } catch {
    return { name: entryName, path: entryPath, state: ENTRY_STATES.INVALID, reason: 'missing-manifest' };
  }

  if (manifestLstat.isSymbolicLink() || !manifestLstat.isFile()) {
    return { name: entryName, path: entryPath, state: ENTRY_STATES.INVALID, reason: 'invalid-manifest-type' };
  }

  try {
    const completeRaw = await fs.readFile(completePath, 'utf8');
    const marker = JSON.parse(completeRaw);
    if (
      !marker ||
      typeof marker !== 'object' ||
      typeof marker.backupId !== 'string' ||
      marker.backupId.trim() === '' ||
      typeof marker.completedAt !== 'string' ||
      Number.isNaN(Date.parse(marker.completedAt)) ||
      typeof marker.manifestSha256 !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(marker.manifestSha256)
    ) {
      return { name: entryName, path: entryPath, state: ENTRY_STATES.INVALID, reason: 'malformed-marker' };
    }

    const manifestRaw = await fs.readFile(manifestPath, 'utf8');
    const actualSha = crypto.createHash('sha256').update(manifestRaw).digest('hex');
    if (actualSha !== marker.manifestSha256.toLowerCase()) {
      return { name: entryName, path: entryPath, state: ENTRY_STATES.INVALID, reason: 'manifest-sha-mismatch' };
    }

    const manifest = JSON.parse(manifestRaw);
    if (!manifest || !Array.isArray(manifest.files) || manifest.files.length === 0) {
      return { name: entryName, path: entryPath, state: ENTRY_STATES.INVALID, reason: 'empty-manifest' };
    }

    return {
      name: entryName,
      path: entryPath,
      state: ENTRY_STATES.VALID_COMPLETED,
      completedAtMs: Date.parse(marker.completedAt),
      backupId: marker.backupId,
    };
  } catch {
    return { name: entryName, path: entryPath, state: ENTRY_STATES.INVALID, reason: 'parse-error' };
  }
}

/**
 * Evaluates and optionally prunes eligible backups under backupRoot.
 */
export async function runPrune({
  argv = process.argv.slice(2),
  fs = fsPromises,
  nowMs = Date.now(),
  logger = console,
} = {}) {
  const config = parsePruneArgs(argv);
  const rootLstat = await fs.lstat(config.backupRoot);
  if (rootLstat.isSymbolicLink() || !rootLstat.isDirectory()) {
    const err = new Error('backup-root must be a non-symlink directory');
    err.exitCode = PRUNE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  const orphanTtlMs = config.orphanTtlHours * 3600 * 1000;
  const dirEntries = await fs.readdir(config.backupRoot);
  const classified = [];
  for (const name of dirEntries) {
    const entryPath = path.join(config.backupRoot, name);
    classified.push(await classifyEntry(entryPath, name, { fs, nowMs, orphanTtlMs }));
  }

  const valid = classified
    .filter((e) => e.state === ENTRY_STATES.VALID_COMPLETED)
    .sort((a, b) => b.completedAtMs - a.completedAtMs || b.name.localeCompare(a.name));

  const preserved = valid.slice(0, config.keepMin);
  const oldValidCandidates = valid.slice(config.keepMin);
  const orphanCandidates = classified.filter((e) => e.state === ENTRY_STATES.INCOMPLETE);
  const candidates = [...oldValidCandidates, ...orphanCandidates];
  const skipped = classified.filter(
    (e) =>
      e.state === ENTRY_STATES.IN_FLIGHT ||
      e.state === ENTRY_STATES.INVALID ||
      e.state === ENTRY_STATES.SYMLINKED
  );

  const deleted = [];
  const errors = [];

  if (config.apply) {
    for (const candidate of candidates) {
      try {
        const rechecked = await classifyEntry(candidate.path, candidate.name, {
          fs,
          nowMs,
          orphanTtlMs,
        });
        if (rechecked.state !== candidate.state) {
          skipped.push({ ...candidate, reason: 'state-changed-before-delete' });
          continue;
        }
        await fs.rm(candidate.path, { recursive: true, force: false });
        deleted.push(candidate.name);
      } catch (err) {
        errors.push({ name: candidate.name, error: err.message });
      }
    }
  }

  const summary = {
    dryRun: !config.apply,
    backupRoot: config.backupRoot,
    keepMin: config.keepMin,
    orphanTtlHours: config.orphanTtlHours,
    preserved: preserved.map((e) => e.name),
    candidates: candidates.map((e) => ({ name: e.name, state: e.state })),
    skipped: skipped.map((e) => ({ name: e.name, state: e.state, reason: e.reason })),
    deleted,
    errors,
  };

  logger.info(JSON.stringify(summary));
  return {
    ...summary,
    exitCode: errors.length > 0 ? PRUNE_EXIT_CODES.PARTIAL_FAILURE : PRUNE_EXIT_CODES.SUCCESS,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runPrune()
    .then((res) => process.exit(res.exitCode))
    .catch((err) => {
      console.error(err.message);
      process.exit(err.exitCode || 1);
    });
}
