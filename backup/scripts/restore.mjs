#!/usr/bin/env node
import crypto from 'node:crypto';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger, defaultExecCommand, redactSecrets } from './backup.mjs';

export const RESTORE_EXIT_CODES = {
  SUCCESS: 0,
  INVALID_ARGS: 1,
  CONFIRMATION_REQUIRED: 2,
  MANIFEST_INVALID: 3,
  CHECKSUM_MISMATCH: 4,
  MONGORESTORE_FAILED: 5,
  MC_MIRROR_FAILED: 6,
};

/**
 * Parses and validates CLI arguments and required environment variables for restore.
 */
export function validateRestoreArgs(argv = process.argv.slice(2), env = process.env) {
  let targetDir = '';
  let confirmRestore = false;
  let cliMongoUri = '';
  let cliS3Bucket = '';

  for (const arg of argv) {
    if (arg.startsWith('--target-dir=')) {
      targetDir = arg.slice('--target-dir='.length).trim();
    } else if (arg === '--confirm-restore=YES') {
      confirmRestore = true;
    } else if (arg.startsWith('--target-mongo-uri=')) {
      cliMongoUri = arg.slice('--target-mongo-uri='.length).trim();
    } else if (arg.startsWith('--target-s3-bucket=')) {
      cliS3Bucket = arg.slice('--target-s3-bucket='.length).trim();
    }
  }

  const envBackupDir = env.BACKUP_DIR ? String(env.BACKUP_DIR).trim() : '';
  if (!targetDir && envBackupDir) {
    targetDir = envBackupDir;
  }

  if (!targetDir || targetDir.includes('\0')) {
    const err = new Error('Missing or invalid required argument: --target-dir=<path> (or BACKUP_DIR)');
    err.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  if (!confirmRestore) {
    const err = new Error(
      'Refusing destructive restore without explicit confirmation: pass --confirm-restore=YES'
    );
    err.exitCode = RESTORE_EXIT_CODES.CONFIRMATION_REQUIRED;
    throw err;
  }

  const envMongoUri = env.RESTORE_TARGET_MONGO_URI ? String(env.RESTORE_TARGET_MONGO_URI).trim() : '';
  const envS3Bucket = env.RESTORE_TARGET_MINIO_BUCKET ? String(env.RESTORE_TARGET_MINIO_BUCKET).trim() : '';
  const minioAlias = env.MINIO_ALIAS ? String(env.MINIO_ALIAS).trim() : '';

  if (cliMongoUri && envMongoUri && cliMongoUri !== envMongoUri) {
    const err = new Error('Ambiguous target Mongo URI: --target-mongo-uri and RESTORE_TARGET_MONGO_URI differ');
    err.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  if (cliS3Bucket && envS3Bucket && cliS3Bucket !== envS3Bucket) {
    const err = new Error('Ambiguous target S3 bucket: --target-s3-bucket and RESTORE_TARGET_MINIO_BUCKET differ');
    err.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  const mongoUri = cliMongoUri || envMongoUri;
  const minioBucket = cliS3Bucket || envS3Bucket;

  const missing = [];
  if (!mongoUri) missing.push('--target-mongo-uri=<uri> (or RESTORE_TARGET_MONGO_URI)');
  if (!minioBucket) missing.push('--target-s3-bucket=<bucket> (or RESTORE_TARGET_MINIO_BUCKET)');
  if (!minioAlias) missing.push('MINIO_ALIAS');

  if (missing.length > 0) {
    const err = new Error(`Missing required restore configuration: ${missing.join(', ')}`);
    err.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  return {
    targetDir,
    confirmRestore,
    mongoUri,
    minioAlias,
    minioBucket,
  };
}

function isInsideDir(candidatePath, rootDir) {
  const normalizedRoot = rootDir.endsWith(path.sep) ? rootDir : `${rootDir}${path.sep}`;
  return candidatePath.startsWith(normalizedRoot);
}

async function assertNotSymlinkAndContained(targetPath, rootDir, fsAdapter, exitCode, label) {
  const statFn = typeof fsAdapter.lstat === 'function'
    ? fsAdapter.lstat.bind(fsAdapter)
    : fsAdapter.stat.bind(fsAdapter);

  let stats;
  try {
    stats = await statFn(targetPath);
  } catch (err) {
    const wrap = new Error(`Missing or unreadable ${label}: ${err.message}`);
    wrap.exitCode = exitCode;
    throw wrap;
  }

  if (stats && typeof stats.isSymbolicLink === 'function' && stats.isSymbolicLink()) {
    const err = new Error(`Unsafe symlink rejected for ${label}: ${targetPath}`);
    err.exitCode = exitCode;
    throw err;
  }

  if (typeof fsAdapter.realpath === 'function') {
    let realTarget;
    try {
      realTarget = await fsAdapter.realpath(targetPath);
    } catch (err) {
      const wrap = new Error(`Failed to resolve realpath for ${label}: ${err.message}`);
      wrap.exitCode = exitCode;
      throw wrap;
    }

    if (!isInsideDir(realTarget, rootDir)) {
      const err = new Error(`Path escapes target directory for ${label}: ${targetPath}`);
      err.exitCode = exitCode;
      throw err;
    }
    return realTarget;
  }

  return targetPath;
}

/**
 * Validates that the backup source directory exists, is a directory, and is non-empty.
 */
export async function validateTargetDirectory(targetDir, fsAdapter = fsPromises) {
  const resolvedTargetDir = path.resolve(targetDir);
  const statFn = typeof fsAdapter.lstat === 'function'
    ? fsAdapter.lstat.bind(fsAdapter)
    : fsAdapter.stat.bind(fsAdapter);

  let stats;
  try {
    stats = await statFn(resolvedTargetDir);
  } catch (err) {
    const wrap = new Error(`Target backup directory does not exist or is unreadable (${resolvedTargetDir}): ${err.message}`);
    wrap.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
    throw wrap;
  }

  if (stats && typeof stats.isSymbolicLink === 'function' && stats.isSymbolicLink()) {
    const err = new Error(`Target backup directory cannot be a symlink: ${resolvedTargetDir}`);
    err.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  if (!stats || typeof stats.isDirectory !== 'function' || !stats.isDirectory()) {
    const err = new Error(`Target backup path is not a directory: ${resolvedTargetDir}`);
    err.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  let canonicalTargetDir = resolvedTargetDir;
  if (typeof fsAdapter.realpath === 'function') {
    try {
      canonicalTargetDir = await fsAdapter.realpath(resolvedTargetDir);
    } catch (err) {
      const wrap = new Error(`Failed to resolve realpath for target directory (${resolvedTargetDir}): ${err.message}`);
      wrap.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
      throw wrap;
    }
  }

  const entries = await fsAdapter.readdir(canonicalTargetDir);
  if (!Array.isArray(entries) || entries.length === 0) {
    const err = new Error(`Target backup directory is empty: ${canonicalTargetDir}`);
    err.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  return canonicalTargetDir;
}

/**
 * Verifies every file listed in manifest.json against its SHA-256 checksum.
 */
export async function verifyManifest(targetDir, fsAdapter = fsPromises) {
  let resolvedTargetDir = path.resolve(targetDir);
  if (typeof fsAdapter.realpath === 'function') {
    try {
      resolvedTargetDir = await fsAdapter.realpath(resolvedTargetDir);
    } catch (err) {
      const wrap = new Error(`Failed to resolve target directory ${resolvedTargetDir}: ${err.message}`);
      wrap.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
      throw wrap;
    }
  }

  const manifestPath = path.join(resolvedTargetDir, 'manifest.json');
  await assertNotSymlinkAndContained(
    manifestPath,
    resolvedTargetDir,
    fsAdapter,
    RESTORE_EXIT_CODES.MANIFEST_INVALID,
    'manifest.json'
  );

  let raw;
  try {
    raw = await fsAdapter.readFile(manifestPath, 'utf8');
  } catch (err) {
    const wrap = new Error(`Failed to read manifest.json at ${manifestPath}: ${err.message}`);
    wrap.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw wrap;
  }

  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch (err) {
    const wrap = new Error(`Invalid JSON in manifest.json: ${err.message}`);
    wrap.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw wrap;
  }

  const completePath = await assertNotSymlinkAndContained(
    path.join(resolvedTargetDir, 'BACKUP_COMPLETE.json'),
    resolvedTargetDir,
    fsAdapter,
    RESTORE_EXIT_CODES.MANIFEST_INVALID,
    'BACKUP_COMPLETE.json'
  );

  let completeRaw;
  try {
    completeRaw = await fsAdapter.readFile(completePath, 'utf8');
  } catch (err) {
    const wrap = new Error(`Failed to read BACKUP_COMPLETE.json at ${completePath}: ${err.message}`);
    wrap.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw wrap;
  }

  let completionMarker;
  try {
    completionMarker = JSON.parse(completeRaw);
  } catch (err) {
    const wrap = new Error(`Invalid JSON in BACKUP_COMPLETE.json: ${err.message}`);
    wrap.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw wrap;
  }

  if (
    !completionMarker ||
    typeof completionMarker !== 'object' ||
    Array.isArray(completionMarker) ||
    typeof completionMarker.backupId !== 'string' ||
    completionMarker.backupId.trim() === '' ||
    typeof completionMarker.completedAt !== 'string' ||
    completionMarker.completedAt.trim() === '' ||
    typeof completionMarker.manifestSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(completionMarker.manifestSha256)
  ) {
    const err = new Error(
      'Invalid BACKUP_COMPLETE.json: requires non-empty backupId, completedAt, and 64-hex manifestSha256'
    );
    err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw err;
  }

  const actualManifestSha256 = crypto.createHash('sha256').update(raw).digest('hex');
  if (actualManifestSha256 !== completionMarker.manifestSha256.toLowerCase()) {
    const err = new Error(
      `Manifest SHA-256 mismatch against BACKUP_COMPLETE.json: expected ${completionMarker.manifestSha256}, got ${actualManifestSha256}`
    );
    err.exitCode = RESTORE_EXIT_CODES.CHECKSUM_MISMATCH;
    throw err;
  }

  if (!manifest || !Array.isArray(manifest.files) || manifest.files.length === 0) {
    const err = new Error('Invalid manifest.json: files array must be non-empty');
    err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw err;
  }

  for (const dirName of ['mongo', 'objects']) {
    const dirPath = path.join(resolvedTargetDir, dirName);
    await assertNotSymlinkAndContained(
      dirPath,
      resolvedTargetDir,
      fsAdapter,
      RESTORE_EXIT_CODES.MANIFEST_INVALID,
      `${dirName}/ directory`
    );
  }

  let hasMongo = false;
  let hasObjects = false;

  for (const entry of manifest.files) {
    if (!entry || typeof entry.path !== 'string' || entry.path.trim() === '') {
      const err = new Error('Invalid manifest.json: entry missing valid path');
      err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
      throw err;
    }

    const normalizedEntry = entry.path.replace(/\\/g, '/');
    if (
      entry.path.includes('\0') ||
      path.isAbsolute(entry.path) ||
      normalizedEntry.split('/').includes('..')
    ) {
      const err = new Error(`Invalid manifest.json: unsafe path traversal in ${entry.path}`);
      err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
      throw err;
    }

    const filePath = path.resolve(resolvedTargetDir, entry.path);
    if (!filePath.startsWith(`${resolvedTargetDir}${path.sep}`)) {
      const err = new Error(`Invalid manifest.json: path escapes target directory: ${entry.path}`);
      err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
      throw err;
    }

    if (normalizedEntry.startsWith('mongo/')) {
      hasMongo = true;
    } else if (normalizedEntry.startsWith('objects/')) {
      hasObjects = true;
    }

    const verifiedFilePath = await assertNotSymlinkAndContained(
      filePath,
      resolvedTargetDir,
      fsAdapter,
      RESTORE_EXIT_CODES.MANIFEST_INVALID,
      entry.path
    );

    let data;
    try {
      data = await fsAdapter.readFile(verifiedFilePath);
    } catch (err) {
      const wrap = new Error(`Missing or unreadable manifest file ${entry.path}: ${err.message}`);
      wrap.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
      throw wrap;
    }

    const actualSha256 = crypto.createHash('sha256').update(data).digest('hex');
    if (actualSha256 !== entry.sha256) {
      const err = new Error(
        `Checksum mismatch for ${entry.path}: expected ${entry.sha256}, got ${actualSha256}`
      );
      err.exitCode = RESTORE_EXIT_CODES.CHECKSUM_MISMATCH;
      throw err;
    }
  }

  if (!hasMongo) {
    const err = new Error('Invalid manifest.json: must include mongo/ entries');
    err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw err;
  }

  if (!hasObjects) {
    const objMeta = manifest.artifacts && manifest.artifacts.objects;
    const expectedEmptySha = objMeta
      ? crypto
          .createHash('sha256')
          .update(JSON.stringify({ bucket: String(objMeta.bucket || ''), objectCount: 0, totalBytes: 0 }))
          .digest('hex')
      : null;
    const validEmpty =
      objMeta &&
      objMeta.empty === true &&
      objMeta.dirPresent === true &&
      objMeta.objectCount === 0 &&
      objMeta.totalBytes === 0 &&
      objMeta.emptyInventorySha256 === expectedEmptySha;
    if (!validEmpty) {
      const err = new Error(
        'Invalid manifest.json: must include both mongo/ and objects/ entries'
      );
      err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
      throw err;
    }
  }

  return manifest;
}

/**
 * Extracts and validates the target database name from a MongoDB URI.
 */
export function extractTargetDatabaseFromUri(mongoUri) {
  const match = String(mongoUri || '').match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/i);
  const targetDb = match ? decodeURIComponent(match[1]).trim() : '';
  if (!targetDb || !/^[A-Za-z0-9_-]+$/.test(targetDb)) {
    const err = new Error(
      `Invalid or missing target database name in MongoDB URI: ${targetDb || '(empty)'}`
    );
    err.exitCode = RESTORE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }
  return targetDb;
}

/**
 * Derives and validates the single source database namespace from verified manifest mongo/ entries.
 */
export function deriveSourceDatabaseFromManifest(manifest) {
  const dbNames = new Set();
  let hasBson = false;

  for (const entry of manifest.files) {
    const normalized = entry.path.replace(/\\/g, '/');
    if (!normalized.startsWith('mongo/')) continue;
    const parts = normalized.split('/');
    // Expected layout: mongo/<dbName>/<collection>.bson (or .metadata.json)
    if (parts.length < 3 || !parts[1]) {
      const err = new Error(`Malformed mongo/ dump layout in manifest: ${entry.path}`);
      err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
      throw err;
    }
    dbNames.add(parts[1]);
    if (parts[parts.length - 1].endsWith('.bson')) {
      hasBson = true;
    }
  }

  if (dbNames.size === 0 || !hasBson) {
    const err = new Error('Missing source database namespace or BSON artifacts in manifest mongo/ entries');
    err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw err;
  }

  if (dbNames.size > 1) {
    const err = new Error(
      `Ambiguous multiple source database namespaces in manifest: ${Array.from(dbNames).sort().join(', ')}`
    );
    err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw err;
  }

  const [sourceDb] = Array.from(dbNames);
  if (!/^[A-Za-z0-9_-]+$/.test(sourceDb)) {
    const err = new Error(`Invalid source database namespace in manifest: ${sourceDb}`);
    err.exitCode = RESTORE_EXIT_CODES.MANIFEST_INVALID;
    throw err;
  }

  return sourceDb;
}

/**
 * Executes the verified restore sequence.
 */
export async function runRestore({
  argv = process.argv.slice(2),
  env = process.env,
  execCommand = defaultExecCommand,
  fs = fsPromises,
  logger,
} = {}) {
  const config = validateRestoreArgs(argv, env);
  const secrets = [config.mongoUri].filter(Boolean);
  const log = logger || createLogger(secrets);

  const targetDb = extractTargetDatabaseFromUri(config.mongoUri);

  log.info(`Verifying target directory and manifest.json checksums in ${config.targetDir}`);
  await validateTargetDirectory(config.targetDir, fs);
  const manifest = await verifyManifest(config.targetDir, fs);
  const sourceDb = deriveSourceDatabaseFromManifest(manifest);
  const nsFrom = `${sourceDb}.*`;
  const nsTo = `${targetDb}.*`;

  const mongoDir = path.join(config.targetDir, 'mongo');
  const objectsDir = path.join(config.targetDir, 'objects');
  const destTarget = `${config.minioAlias}/${config.minioBucket}`;

  const mongoRestoreUri = config.mongoUri.replace(
    /^(mongodb(?:\+srv)?:\/\/[^/]+)\/[^?]+/i,
    '$1'
  );
  log.info(
    `Restoring MongoDB from ${mongoDir} (nsInclude=${nsFrom}, nsFrom=${nsFrom}, nsTo=${nsTo})`
  );
  try {
    const mongoRes = await execCommand('mongorestore', [
      '--drop',
      `--uri=${mongoRestoreUri}`,
      `--nsInclude=${nsFrom}`,
      `--nsFrom=${nsFrom}`,
      `--nsTo=${nsTo}`,
      mongoDir,
    ]);
    const combinedOutput = `${mongoRes?.stdout || ''}\n${mongoRes?.stderr || ''}`;
    const restoredMatch = combinedOutput.match(/(\d+)\s+document\(s\)\s+restored\s+successfully/i);
    if (restoredMatch && Number(restoredMatch[1]) === 0) {
      throw new Error(
        `mongorestore reported 0 document(s) restored successfully for ${nsFrom} -> ${nsTo}`
      );
    }
  } catch (err) {
    const redactedMsg = redactSecrets(err.message || String(err), secrets);
    const wrap = new Error(redactedMsg);
    wrap.exitCode = RESTORE_EXIT_CODES.MONGORESTORE_FAILED;
    throw wrap;
  }

  log.info(`Restoring MinIO objects from ${objectsDir} to ${destTarget}`);
  const mcConfigDir = await fs.mkdtemp(path.join(os.tmpdir(), 'paperless-mc-'));
  try {
    await fs.chmod(mcConfigDir, 0o700);
    await execCommand(
      'mc',
      ['--config-dir', mcConfigDir, 'mirror', '--overwrite', objectsDir, destTarget],
      { env: { ...env, MC_CONFIG_DIR: mcConfigDir } }
    );
  } catch (err) {
    const redactedMsg = redactSecrets(err.message || String(err), secrets);
    const wrap = new Error(redactedMsg);
    wrap.exitCode = RESTORE_EXIT_CODES.MC_MIRROR_FAILED;
    throw wrap;
  } finally {
    await fs.rm(mcConfigDir, { recursive: true, force: true });
  }

  log.info(`Restore completed successfully (${manifest.files.length} files verified).`);
  return {
    targetDir: config.targetDir,
    verifiedFiles: manifest.files.length,
    exitCode: RESTORE_EXIT_CODES.SUCCESS,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runRestore()
    .then((res) => process.exit(res.exitCode ?? RESTORE_EXIT_CODES.SUCCESS))
    .catch((err) => {
      console.error(
        redactSecrets(err.message, [
          process.env.RESTORE_TARGET_MONGO_URI,
          process.env.MONGO_URI,
        ].filter(Boolean))
      );
      process.exit(err.exitCode || 1);
    });
}
