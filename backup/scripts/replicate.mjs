import fsPromises from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { execFile, spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { validateTargetDirectory, verifyManifest, RESTORE_EXIT_CODES } from './restore.mjs';
import {
  acquireRemoteLock,
  releaseRemoteLock,
  createS3ClientFromMcHost,
  REMOTE_LOCK_MODES,
} from './remoteLock.mjs';

const execFileAsync = promisify(execFile);

export const REPLICATE_EXIT_CODES = {
  SUCCESS: 0,
  INVALID_ARGS: 1,
  SOURCE_INVALID: 3,
  CHECKSUM_MISMATCH: 4,
  REPLICATION_FAILED: 5,
  DESTINATION_CONFLICT: 6,
  VERIFICATION_FAILED: 7,
  LOCK_CONFLICT: 8,
};

export const REPLICATION_STATES = {
  BACKUP_COMPLETE: 'BACKUP_COMPLETE',
  REPLICATION_PENDING: 'REPLICATION_PENDING',
  REPLICATING: 'REPLICATING',
  REPLICATION_VERIFIED: 'REPLICATION_VERIFIED',
  REPLICATION_FAILED: 'REPLICATION_FAILED',
};

function redactSecrets(input, secrets = []) {
  let out = String(input || '');
  out = out.replace(/([a-zA-Z0-9+.-]+:\/\/)([^:\s/@]+):([^@\s/]+)@/g, '$1[REDACTED]:[REDACTED]@');
  for (const s of secrets) {
    if (s && typeof s === 'string' && s.length > 0) {
      out = out.split(s).join('[REDACTED]');
    }
  }
  return out;
}

export function validateReplicateArgs(argv = [], env = {}) {
  let backupDir = '';
  let remoteAlias = '';
  let remoteBucket = '';

  for (const arg of argv) {
    if (arg.startsWith('--backup-dir=')) {
      backupDir = arg.slice('--backup-dir='.length).trim();
    } else if (arg.startsWith('--remote-alias=')) {
      remoteAlias = arg.slice('--remote-alias='.length).trim();
    } else if (arg.startsWith('--remote-bucket=')) {
      remoteBucket = arg.slice('--remote-bucket='.length).trim();
    }
  }

  backupDir = backupDir || String(env.BACKUP_DIR || '').trim();
  remoteAlias = remoteAlias || String(env.REMOTE_MINIO_ALIAS || '').trim();
  remoteBucket = remoteBucket || String(env.REMOTE_MINIO_BUCKET || '').trim();

  if (!backupDir || backupDir.includes('\0') || !remoteAlias || !remoteBucket) {
    const err = new Error('Missing required --backup-dir, --remote-alias, or --remote-bucket');
    err.exitCode = REPLICATE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  const mcHostKey = `MC_HOST_${remoteAlias}`;
  const mcHost = String(env[mcHostKey] || '').trim();
  if (!mcHost) {
    const err = new Error(`Missing required ${mcHostKey} for remote alias ${remoteAlias}`);
    err.exitCode = REPLICATE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  let parsed;
  try {
    parsed = new URL(mcHost);
  } catch {
    const err = new Error(`Invalid ${mcHostKey}: must be a valid http:// or https:// URL`);
    err.exitCode = REPLICATE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) {
    const err = new Error(`Invalid ${mcHostKey}: must use http:// or https:// with hostname`);
    err.exitCode = REPLICATE_EXIT_CODES.INVALID_ARGS;
    throw err;
  }

  return { backupDir, remoteAlias, remoteBucket, mcHost };
}

const MAX_STDERR_BYTES = 16 * 1024;
const RESERVED_METADATA_PATHS = new Set(['manifest.json', 'BACKUP_COMPLETE.json']);

/**
 * Validates manifest file paths and builds the strict expected remote object inventory.
 */
export function validateAndBuildExpectedInventory(manifest) {
  if (!manifest || !Array.isArray(manifest.files)) {
    throw new Error('Manifest is missing a valid files array');
  }

  const payloadPaths = new Set();
  for (const entry of manifest.files) {
    if (!entry || typeof entry.path !== 'string' || entry.path.length === 0) {
      throw new Error('Manifest contains an empty or non-string file path');
    }
    const norm = entry.path.replace(/\\/g, '/');
    if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm) || norm.endsWith('/')) {
      throw new Error(`Invalid manifest path (absolute or trailing slash): ${entry.path}`);
    }
    const segments = norm.split('/');
    if (segments.some((seg) => seg === '' || seg === '.' || seg === '..')) {
      throw new Error(`Invalid manifest path (traversal or empty segment): ${entry.path}`);
    }
    if (RESERVED_METADATA_PATHS.has(norm)) {
      throw new Error(`Manifest path collides with reserved metadata object: ${norm}`);
    }
    if (!norm.startsWith('mongo/') && !norm.startsWith('objects/')) {
      throw new Error(`Manifest path is outside allowed payload prefixes (mongo/, objects/): ${norm}`);
    }
    if (payloadPaths.has(norm)) {
      throw new Error(`Duplicate normalized manifest path: ${norm}`);
    }
    payloadPaths.add(norm);
  }

  const expectedObjects = new Set(['manifest.json', 'BACKUP_COMPLETE.json', ...payloadPaths]);
  return { payloadPaths: [...payloadPaths], expectedObjects };
}

/**
 * Enumerates the remote backup prefix via `mc ls --recursive --json` and verifies
 * that actual remote objects exactly match the expected inventory.
 */
export async function verifyRemoteNamespace({
  execCommand,
  mcConfigDir,
  mcEnv,
  remotePrefix,
  expectedObjects,
  backupId,
}) {
  const lsResult = await execCommand(
    'mc',
    ['--config-dir', mcConfigDir, 'ls', '--recursive', '--json', `${remotePrefix}/`],
    { env: mcEnv }
  );

  const rawStdout = Buffer.isBuffer(lsResult?.stdout)
    ? lsResult.stdout.toString('utf8')
    : String(lsResult?.stdout ?? '');

  const lines = rawStdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const actualObjects = new Set();
  const backupPrefix = `${backupId}/`;

  for (const line of lines) {
    let item;
    try {
      item = JSON.parse(line);
    } catch {
      throw new Error(`Malformed JSON line in mc ls output: ${line.slice(0, 120)}`);
    }

    if (item?.status === 'error') {
      throw new Error(`mc ls reported error: ${item?.error?.message || line}`);
    }

    if (item?.type === 'folder') {
      continue;
    }

    if (item?.type !== 'file' || typeof item?.key !== 'string' || item.key.length === 0) {
      throw new Error(`Unexpected or malformed mc ls entry: ${line.slice(0, 120)}`);
    }

    let relKey = item.key.replace(/\\/g, '/').replace(/^\/+/, '');
    if (relKey.startsWith(backupPrefix)) {
      relKey = relKey.slice(backupPrefix.length);
    }

    if (!relKey || relKey.endsWith('/')) {
      throw new Error(`Invalid remote object key in namespace: ${item.key}`);
    }
    if (actualObjects.has(relKey)) {
      throw new Error(`Duplicate remote object key detected: ${relKey}`);
    }
    if (!expectedObjects.has(relKey)) {
      throw new Error(`Unexpected remote object in backup namespace: ${relKey}`);
    }
    actualObjects.add(relKey);
  }

  const missing = [];
  for (const expected of expectedObjects) {
    if (!actualObjects.has(expected)) {
      missing.push(expected);
    }
  }
  if (missing.length > 0) {
    throw new Error(`Missing expected remote objects in namespace: ${missing.join(', ')}`);
  }
}

async function defaultExecCommand(cmd, args, options = {}) {
  return execFileAsync(cmd, args, { ...options, maxBuffer: 10 * 1024 * 1024 });
}

function defaultSpawnCommand(cmd, args, options = {}) {
  return spawn(cmd, args, {
    ...options,
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

/**
 * Streams a command's stdout directly into a SHA-256 hash without buffering the full payload.
 * Requires both normal stdout completion and a zero child-process exit code.
 */
export async function streamAndHashCommand({
  spawnCommand = defaultSpawnCommand,
  cmd,
  args,
  options = {},
  secrets = [],
}) {
  const child = spawnCommand(cmd, args, options);
  if (!child || !child.stdout) {
    throw new Error(`Streaming command ${cmd} did not provide a readable stdout stream`);
  }

  const hash = crypto.createHash('sha256');
  const stderrChunks = [];
  let stderrBytes = 0;

  const onStderrData = (chunk) => {
    if (stderrBytes >= MAX_STDERR_BYTES) return;
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    const remaining = MAX_STDERR_BYTES - stderrBytes;
    const slice = buf.length > remaining ? buf.subarray(0, remaining) : buf;
    stderrChunks.push(slice);
    stderrBytes += slice.length;
  };

  let onChildError;
  let onChildClose;
  const childExitPromise = new Promise((resolve, reject) => {
    onChildError = (err) => reject(err);
    onChildClose = (code, signal) => resolve({ code, signal });
    child.on('error', onChildError);
    child.on('close', onChildClose);
  });

  if (child.stderr) {
    child.stderr.on('data', onStderrData);
  }

  const streamPromise = pipeline(child.stdout, hash);

  try {
    const [, exitResult] = await Promise.all([streamPromise, childExitPromise]);
    if (exitResult.code !== 0 || exitResult.signal) {
      const stderrText = Buffer.concat(stderrChunks).toString('utf8').trim();
      const detail = stderrText ? `: ${redactSecrets(stderrText, secrets)}` : '';
      throw new Error(
        `Streaming command ${cmd} failed (exit=${exitResult.code}, signal=${exitResult.signal})${detail}`
      );
    }
    return hash.digest('hex');
  } catch (err) {
    if (
      typeof child.kill === 'function' &&
      child.exitCode === null &&
      child.signalCode === null
    ) {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore kill errors if process already exited.
      }
    }
    if (!child.stdout.destroyed) {
      child.stdout.destroy();
    }
    const stderrText = Buffer.concat(stderrChunks).toString('utf8').trim();
    const redactedMsg = redactSecrets(err?.message || String(err), secrets);
    const detail = stderrText && !redactedMsg.includes(redactSecrets(stderrText, secrets))
      ? ` (${redactSecrets(stderrText, secrets)})`
      : '';
    throw new Error(`${redactedMsg}${detail}`);
  } finally {
    if (onChildError) child.off('error', onChildError);
    if (onChildClose) child.off('close', onChildClose);
    if (child.stderr) child.stderr.off('data', onStderrData);
  }
}

/**
 * Replicates a verified completed backup to an off-host S3/MinIO target and independently verifies it.
 */
export async function runReplicate({
  argv = process.argv.slice(2),
  env = process.env,
  execCommand = defaultExecCommand,
  spawnCommand = defaultSpawnCommand,
  s3Client = null,
  fs = fsPromises,
  logger = console,
} = {}) {
  const config = validateReplicateArgs(argv, env);
  const secrets = [config.mcHost];

  try {
    await validateTargetDirectory(config.backupDir, fs);
    await verifyManifest(config.backupDir, fs);
  } catch (err) {
    if (err.exitCode === RESTORE_EXIT_CODES.CHECKSUM_MISMATCH) {
      err.exitCode = REPLICATE_EXIT_CODES.CHECKSUM_MISMATCH;
    } else if (!err.exitCode || err.exitCode === RESTORE_EXIT_CODES.MANIFEST_INVALID) {
      err.exitCode = REPLICATE_EXIT_CODES.SOURCE_INVALID;
    }
    throw err;
  }

  const resolvedBackupDir = path.resolve(config.backupDir);
  const completeRaw = await fs.readFile(path.join(resolvedBackupDir, 'BACKUP_COMPLETE.json'), 'utf8');
  const completionMarker = JSON.parse(completeRaw);
  const backupId = completionMarker.backupId;
  const remotePrefix = `${config.remoteAlias}/${config.remoteBucket}/${backupId}`;

  const mcBaseDir = env.MC_CONFIG_DIR ? String(env.MC_CONFIG_DIR).trim() : os.tmpdir();
  const mcConfigDir = path.join(mcBaseDir, `paperless-mc-rep-${crypto.randomUUID()}`);
  await fs.mkdir(mcConfigDir, { recursive: true, mode: 0o700 });
  await fs.chmod(mcConfigDir, 0o700);

  const mcEnv = { ...env, MC_CONFIG_DIR: mcConfigDir };

  const lockMode = env.REMOTE_LOCK_MODE || REMOTE_LOCK_MODES.CONDITIONAL_PUT_ONLY;
  const lockProvider = env.REMOTE_S3_PROVIDER || 'minio';
  const lockEndpointUrl = new URL(config.mcHost);
  const lockEndpoint = `${lockEndpointUrl.protocol}//${lockEndpointUrl.host}`;

  let acquiredLock = null;
  let mainError = null;
  let activeS3Client = s3Client;

  try {
    try {
      if (!activeS3Client) {
        activeS3Client = await createS3ClientFromMcHost({
          mcHost: config.mcHost,
          region: env.REMOTE_S3_REGION || 'us-east-1',
        });
      }
      acquiredLock = await acquireRemoteLock({
        s3Client: activeS3Client,
        bucket: config.remoteBucket,
        backupId,
        lockMode,
        provider: lockProvider,
        endpoint: lockEndpoint,
      });
    } catch (err) {
      const wrap = new Error(redactSecrets(err.message || String(err), secrets));
      wrap.exitCode = err.exitCode || REPLICATE_EXIT_CODES.LOCK_CONFLICT;
      throw wrap;
    }

    // Check for conflicting backup with same ID on remote
    try {
      const existing = await execCommand(
        'mc',
        ['--config-dir', mcConfigDir, 'cat', `${remotePrefix}/BACKUP_COMPLETE.json`],
        { env: mcEnv }
      );
      if (existing?.stdout) {
        const remoteMarker = JSON.parse(existing.stdout);
        if (remoteMarker.manifestSha256 !== completionMarker.manifestSha256) {
          const err = new Error(
            `Remote backup conflict for ${backupId}: existing manifestSha256 differs`
          );
          err.exitCode = REPLICATE_EXIT_CODES.DESTINATION_CONFLICT;
          throw err;
        }
      }
    } catch (err) {
      if (err.exitCode === REPLICATE_EXIT_CODES.DESTINATION_CONFLICT) throw err;
      // Not found on remote -> proceed with upload
    }

    // Upload artifacts & manifest first, BACKUP_COMPLETE.json last
    try {
      for (const item of ['mongo', 'objects']) {
        await execCommand(
          'mc',
          ['--config-dir', mcConfigDir, 'cp', '--recursive', path.join(resolvedBackupDir, item), `${remotePrefix}/`],
          { env: mcEnv }
        );
      }
      await execCommand(
        'mc',
        ['--config-dir', mcConfigDir, 'cp', path.join(resolvedBackupDir, 'manifest.json'), `${remotePrefix}/manifest.json`],
        { env: mcEnv }
      );
      await execCommand(
        'mc',
        ['--config-dir', mcConfigDir, 'cp', path.join(resolvedBackupDir, 'BACKUP_COMPLETE.json'), `${remotePrefix}/BACKUP_COMPLETE.json`],
        { env: mcEnv }
      );
    } catch (err) {
      const wrap = new Error(redactSecrets(err.message || String(err), secrets));
      wrap.exitCode = REPLICATE_EXIT_CODES.REPLICATION_FAILED;
      throw wrap;
    }

    // Independent destination verification
    try {
      const verifyComplete = await execCommand(
        'mc',
        ['--config-dir', mcConfigDir, 'cat', `${remotePrefix}/BACKUP_COMPLETE.json`],
        { env: mcEnv }
      );
      const verifyManifestRes = await execCommand(
        'mc',
        ['--config-dir', mcConfigDir, 'cat', `${remotePrefix}/manifest.json`],
        { env: mcEnv }
      );
      const remoteMarker = JSON.parse(verifyComplete?.stdout || '{}');
      const remoteManifestRaw = verifyManifestRes?.stdout || '';
      const remoteManifestSha = crypto.createHash('sha256').update(remoteManifestRaw).digest('hex');

      if (
        remoteMarker.backupId !== backupId ||
        remoteMarker.manifestSha256 !== completionMarker.manifestSha256 ||
        remoteManifestSha !== completionMarker.manifestSha256
      ) {
        throw new Error(`Destination verification mismatch for ${backupId}`);
      }

      const localManifest = JSON.parse(remoteManifestRaw);
      const { expectedObjects } = validateAndBuildExpectedInventory(localManifest);

      for (const entry of localManifest.files) {
        const normalizedPath = entry.path.replace(/\\/g, '/');
        const actualArtifactSha = await streamAndHashCommand({
          spawnCommand,
          cmd: 'mc',
          args: ['--config-dir', mcConfigDir, 'cat', `${remotePrefix}/${normalizedPath}`],
          options: { env: mcEnv },
          secrets,
        });
        if (actualArtifactSha !== entry.sha256) {
          throw new Error(
            `Remote artifact SHA-256 mismatch for ${normalizedPath}: expected ${entry.sha256}, got ${actualArtifactSha}`
          );
        }
      }

      await verifyRemoteNamespace({
        execCommand,
        mcConfigDir,
        mcEnv,
        remotePrefix,
        expectedObjects,
        backupId,
      });
    } catch (err) {
      const wrap = new Error(redactSecrets(err.message || String(err), secrets));
      wrap.exitCode = REPLICATE_EXIT_CODES.VERIFICATION_FAILED;
      throw wrap;
    }

    logger.info(`Replication verified for ${backupId} at ${remotePrefix}`);
    return {
      state: REPLICATION_STATES.REPLICATION_VERIFIED,
      backupId,
      remotePrefix,
      manifestSha256: completionMarker.manifestSha256,
      exitCode: REPLICATE_EXIT_CODES.SUCCESS,
    };
  } catch (err) {
    mainError = err;
    throw err;
  } finally {
    if (acquiredLock) {
      try {
        await releaseRemoteLock({
          s3Client: activeS3Client,
          bucket: config.remoteBucket,
          lock: acquiredLock,
          lockMode,
          provider: lockProvider,
          endpoint: lockEndpoint,
        });
      } catch (releaseErr) {
        const redactedMsg = redactSecrets(releaseErr.message || String(releaseErr), secrets);
        if (!mainError) {
          const wrap = new Error(redactedMsg);
          wrap.exitCode = releaseErr.exitCode || REPLICATE_EXIT_CODES.LOCK_CONFLICT;
          // eslint-disable-next-line no-unsafe-finally
          throw wrap;
        }
        logger.error?.(`Failed to release remote lock: ${redactedMsg}`);
      }
    }
    await fs.rm(mcConfigDir, { recursive: true, force: true }).catch(() => {});
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  runReplicate()
    .then((res) => process.exit(res.exitCode))
    .catch((err) => {
      console.error(redactSecrets(err.message, [process.env[`MC_HOST_${process.env.REMOTE_MINIO_ALIAS}`]].filter(Boolean)));
      process.exit(err.exitCode || 1);
    });
}
