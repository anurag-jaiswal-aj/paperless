#!/usr/bin/env node
import crypto from 'node:crypto';
import fsPromises from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const EXIT_CODES = {
  SUCCESS: 0,
  INVALID_CONFIG: 1,
  DESTINATION_EXISTS: 2,
  HEALTH_CHECK_FAILED: 3,
  QUIESCENCE_ACQUIRE_FAILED: 4,
  MONGODUMP_FAILED: 5,
  MC_MIRROR_FAILED: 6,
  MANIFEST_FAILED: 7,
  QUIESCENCE_RELEASE_FAILED: 8,
};

/**
 * Redacts sensitive values and URL credentials from log strings.
 */
export function redactSecrets(input, secrets = []) {
  if (input == null) return '';
  let output = String(input);
  // Redact user:pass@ in URIs
  output = output.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^:@/\s]+):([^@/\s]+)@/g, '$1[REDACTED]:[REDACTED]@');
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length > 0) {
      output = output.split(secret).join('[REDACTED]');
    }
  }
  return output;
}

/**
 * Creates a default logger that redacts known secrets.
 */
export function createLogger(secrets = [], sink = console) {
  return {
    info: (msg) => sink.log(redactSecrets(msg, secrets)),
    warn: (msg) => sink.warn(redactSecrets(msg, secrets)),
    error: (msg) => sink.error(redactSecrets(msg, secrets)),
  };
}

/**
 * Default command executor using child_process.spawn.
 */
export function defaultExecCommand(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      ...options,
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (d) => { stdout += d.toString(); });
    child.stderr?.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ code, stdout, stderr });
      } else {
        const err = new Error(`${cmd} exited with code ${code}: ${stderr || stdout}`);
        err.code = code;
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      }
    });
  });
}

/**
 * Validates required backup configuration and fails fast.
 */
export function validateBackupConfig(env = process.env) {
  const required = [
    'API_BASE_URL',
    'MONGO_URI',
    'MINIO_ALIAS',
    'MINIO_BUCKET',
    'BACKUP_DIR',
  ];
  const missing = required.filter((key) => !env[key] || String(env[key]).trim() === '');
  if (missing.length > 0) {
    const err = new Error(`Missing required backup configuration: ${missing.join(', ')}`);
    err.exitCode = EXIT_CODES.INVALID_CONFIG;
    throw err;
  }

  const minioAlias = String(env.MINIO_ALIAS).trim();
  const mcHostKey = `MC_HOST_${minioAlias}`;
  const mcHostRaw = env[mcHostKey];
  if (!mcHostRaw || String(mcHostRaw).trim() === '') {
    const err = new Error(`Missing required MinIO client configuration: ${mcHostKey}`);
    err.exitCode = EXIT_CODES.INVALID_CONFIG;
    throw err;
  }

  const mcHost = String(mcHostRaw).trim();
  let parsedMcHost;
  try {
    parsedMcHost = new URL(mcHost);
  } catch {
    const err = new Error(`Invalid ${mcHostKey}: must be a valid http:// or https:// URL`);
    err.exitCode = EXIT_CODES.INVALID_CONFIG;
    throw err;
  }
  if (!['http:', 'https:'].includes(parsedMcHost.protocol) || !parsedMcHost.hostname) {
    const err = new Error(`Invalid ${mcHostKey}: must be a valid http:// or https:// URL with host`);
    err.exitCode = EXIT_CODES.INVALID_CONFIG;
    throw err;
  }

  return {
    apiBaseUrl: String(env.API_BASE_URL).replace(/\/+$/, ''),
    mongoUri: String(env.MONGO_URI),
    minioAlias,
    minioBucket: String(env.MINIO_BUCKET),
    backupDir: String(env.BACKUP_DIR),
    mcHost,
    adminToken: env.BACKUP_INTERNAL_TOKEN
      ? String(env.BACKUP_INTERNAL_TOKEN)
      : env.ADMIN_TOKEN
        ? String(env.ADMIN_TOKEN)
        : '',
  };
}

export function computeEmptyInventorySha256(bucket) {
  const payload = JSON.stringify({ bucket: String(bucket || ''), objectCount: 0, totalBytes: 0 });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function parseMcLsJson(stdout) {
  let objectCount = 0;
  let totalBytes = 0;
  const lines = String(stdout || '').split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    const entry = JSON.parse(line);
    if (entry && entry.type === 'file') {
      objectCount += 1;
      totalBytes += Number(entry.size || 0);
    }
  }
  return { objectCount, totalBytes };
}

/**
 * Recursively collects all files in a directory and computes SHA-256 checksums.
 */
export async function buildManifest(backupDir, fsAdapter = fsPromises, options = {}) {
  const files = [];

  async function walk(currentDir) {
    const entries = await fsAdapter.readdir(currentDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath);
      } else if (entry.isFile()) {
        const relPath = path.relative(backupDir, fullPath).split(path.sep).join('/');
        if (relPath === 'manifest.json') continue;
        const data = await fsAdapter.readFile(fullPath);
        const sha256 = crypto.createHash('sha256').update(data).digest('hex');
        files.push({
          path: relPath,
          sha256,
          size: data.length,
        });
      }
    }
  }

  await walk(backupDir);
  const manifest = {
    version: 1,
    createdAt: new Date().toISOString(),
    files,
  };
  if (options && options.objectsInventory) {
    const inv = options.objectsInventory;
    manifest.artifacts = {
      objects: {
        bucket: inv.bucket,
        dirPresent: Boolean(inv.dirPresent),
        empty: inv.objectCount === 0,
        objectCount: inv.objectCount,
        totalBytes: inv.totalBytes,
        ...(inv.objectCount === 0 ? { emptyInventorySha256: computeEmptyInventorySha256(inv.bucket) } : {}),
      },
    };
  }
  return manifest;
}

/**
 * Executes the coordinated backup sequence.
 */
export async function runBackup({
  env = process.env,
  execCommand = defaultExecCommand,
  fetchFn = globalThis.fetch,
  fs = fsPromises,
  logger,
  onQuiescenceAcquired,
  onQuiescenceReleased,
  backupId: explicitBackupId,
} = {}) {
  const config = validateBackupConfig(env);
  const secrets = [
    config.mongoUri,
    config.adminToken,
    config.mcHost,
    env[`MC_HOST_${config.minioAlias}`],
  ].filter(Boolean);
  const log = logger || createLogger(secrets);

  // Resolve backup destination:
  // - Missing directory: use config.backupDir directly
  // - Existing spool directory (empty or containing prior backups): allocate a unique per-backup subdirectory
  // - Existing targetBackupDir collision: refuse to overwrite (DESTINATION_EXISTS)
  let targetBackupDir = config.backupDir;
  let destExists = false;
  try {
    const spoolStat = await fs.lstat(config.backupDir);
    if (spoolStat.isSymbolicLink() || !spoolStat.isDirectory()) {
      const err = new Error(`Backup spool root must be a real directory: ${config.backupDir}`);
      err.exitCode = EXIT_CODES.DESTINATION_EXISTS;
      throw err;
    }
    destExists = true;
  } catch (err) {
    if (err && err.exitCode === EXIT_CODES.DESTINATION_EXISTS) throw err;
    destExists = false;
  }

  if (destExists) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const backupId = explicitBackupId || `backup-${stamp}-${crypto.randomUUID().slice(0, 8)}`;
    if (!/^backup-[A-Za-z0-9._-]+$/.test(backupId) || backupId.includes('..')) {
      const err = new Error(`Invalid backupId: ${backupId}`);
      err.exitCode = EXIT_CODES.INVALID_CONFIG;
      throw err;
    }
    targetBackupDir = path.join(config.backupDir, backupId);
    try {
      await fs.lstat(targetBackupDir);
      const err = new Error(`Backup destination already exists: ${targetBackupDir}`);
      err.exitCode = EXIT_CODES.DESTINATION_EXISTS;
      throw err;
    } catch (err) {
      if (err && err.exitCode === EXIT_CODES.DESTINATION_EXISTS) throw err;
    }
  }

  const headers = { 'Content-Type': 'application/json' };
  if (config.adminToken) {
    headers.Authorization = `Bearer ${config.adminToken}`;
  }

  // 1. Check health
  log.info(`Checking service readiness at ${config.apiBaseUrl}/api/health/ready`);
  const healthRes = await fetchFn(`${config.apiBaseUrl}/api/health/ready`, { method: 'GET', headers });
  if (!healthRes || !healthRes.ok) {
    const err = new Error(`Health check failed with status ${healthRes?.status ?? 'unknown'}`);
    err.exitCode = EXIT_CODES.HEALTH_CHECK_FAILED;
    throw err;
  }

  // 2. Acquire quiescence
  log.info('Acquiring system quiescence...');
  const acquireRes = await fetchFn(`${config.apiBaseUrl}/api/admin/quiescence/acquire`, {
    method: 'POST',
    headers,
  });
  if (!acquireRes || !acquireRes.ok) {
    const err = new Error(`Failed to acquire quiescence: status ${acquireRes?.status ?? 'unknown'}`);
    err.exitCode = EXIT_CODES.QUIESCENCE_ACQUIRE_FAILED;
    throw err;
  }

  const acquireData = typeof acquireRes.json === 'function' ? await acquireRes.json().catch(() => ({})) : {};
  const leaseId = acquireData?.leaseId || acquireData?.data?.leaseId;
  if (!leaseId) {
    const err = new Error('Failed to acquire quiescence: missing leaseId in response');
    err.exitCode = EXIT_CODES.QUIESCENCE_ACQUIRE_FAILED;
    throw err;
  }
  onQuiescenceAcquired?.(leaseId, config, headers);

  let primaryError = null;
  let manifest = null;
  let mcConfigDir = null;

  try {
    // 2b. Drain in-flight work
    log.info('Draining in-flight work...');
    const drainRes = await fetchFn(`${config.apiBaseUrl}/api/admin/quiescence/drain`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ leaseId }),
    });
    if (!drainRes || !drainRes.ok) {
      const err = new Error(`Failed to drain quiescence: status ${drainRes?.status ?? 'unknown'}`);
      err.exitCode = EXIT_CODES.QUIESCENCE_ACQUIRE_FAILED;
      throw err;
    }

    await fs.mkdir(targetBackupDir, { recursive: true });
    const mongoDir = path.join(targetBackupDir, 'mongo');
    const objectsDir = path.join(targetBackupDir, 'objects');
    await fs.mkdir(mongoDir, { recursive: true });
    await fs.mkdir(objectsDir, { recursive: true });

    // 3. Run mongodump
    log.info(`Running mongodump into ${mongoDir}`);
    try {
      await execCommand('mongodump', [`--uri=${config.mongoUri}`, `--out=${mongoDir}`]);
    } catch (err) {
      err.exitCode = EXIT_CODES.MONGODUMP_FAILED;
      throw err;
    }

    // 4. Run mc mirror with an isolated, per-invocation config directory (0700)
    const mcBaseDir = env.MC_CONFIG_DIR && String(env.MC_CONFIG_DIR).trim() !== ''
      ? String(env.MC_CONFIG_DIR).trim()
      : os.tmpdir();
    mcConfigDir = path.join(mcBaseDir, `paperless-mc-${crypto.randomUUID()}`);
    await fs.mkdir(mcConfigDir, { recursive: true, mode: 0o700 });
    await fs.chmod(mcConfigDir, 0o700);

    const sourceTarget = `${config.minioAlias}/${config.minioBucket}`;
    let sourceInventory = { objectCount: 0, totalBytes: 0 };
    try {
      const lsRes = await execCommand(
        'mc',
        ['--config-dir', mcConfigDir, 'ls', '--recursive', '--json', sourceTarget],
        { env: { ...env, MC_CONFIG_DIR: mcConfigDir } }
      );
      if (lsRes && typeof lsRes.stdout === 'string') {
        sourceInventory = parseMcLsJson(lsRes.stdout);
      }
    } catch (err) {
      err.exitCode = EXIT_CODES.MC_MIRROR_FAILED;
      throw err;
    }

    log.info(`Running mc mirror from ${sourceTarget} to ${objectsDir}`);
    try {
      await execCommand(
        'mc',
        ['--config-dir', mcConfigDir, 'mirror', '--overwrite', sourceTarget, objectsDir],
        { env: { ...env, MC_CONFIG_DIR: mcConfigDir } }
      );
    } catch (err) {
      err.exitCode = EXIT_CODES.MC_MIRROR_FAILED;
      throw err;
    }

    // 5. Generate SHA-256 manifest (no secrets)
    log.info('Generating SHA-256 manifest.json');
    try {
      const objectsDirStat = await fs.stat(objectsDir);
      const objectsDirPresent = Boolean(objectsDirStat && objectsDirStat.isDirectory());
      manifest = await buildManifest(targetBackupDir, fs, {
        objectsInventory: {
          bucket: config.minioBucket,
          dirPresent: objectsDirPresent,
          objectCount: sourceInventory.objectCount,
          totalBytes: sourceInventory.totalBytes,
        },
      });
      if (!manifest.files || manifest.files.length === 0) {
        throw new Error('Backup manifest is empty: no artifacts were captured');
      }
      const hasMongo = manifest.files.some((f) => f.path.startsWith('mongo/'));
      const objectFiles = manifest.files.filter((f) => f.path.startsWith('objects/'));
      const hasObjects = objectFiles.length > 0;
      const validEmptyObjects =
        objectsDirPresent && sourceInventory.objectCount === 0 && objectFiles.length === 0;
      if (!hasMongo || (!hasObjects && !validEmptyObjects)) {
        throw new Error(
          `Backup manifest missing required artifacts (mongo: ${hasMongo}, objects: ${hasObjects})`
        );
      }
      if (sourceInventory.objectCount > 0 && objectFiles.length !== sourceInventory.objectCount) {
        throw new Error(
          `Backup object count mismatch: expected ${sourceInventory.objectCount}, captured ${objectFiles.length}`
        );
      }

      const manifestJson = JSON.stringify(manifest, null, 2);
      await fs.writeFile(
        path.join(targetBackupDir, 'manifest.json'),
        manifestJson,
        'utf8'
      );

      const manifestSha256 = crypto.createHash('sha256').update(manifestJson).digest('hex');
      const completionMarker = {
        backupId: path.basename(targetBackupDir),
        completedAt: new Date().toISOString(),
        manifestSha256,
      };
      const completePath = path.join(targetBackupDir, 'BACKUP_COMPLETE.json');
      const completeTmpPath = path.join(
        targetBackupDir,
        `BACKUP_COMPLETE.json.tmp-${crypto.randomUUID()}`
      );
      try {
        await fs.writeFile(completeTmpPath, JSON.stringify(completionMarker, null, 2), 'utf8');
        await fs.rename(completeTmpPath, completePath);
      } catch (markerErr) {
        await fs.rm(completeTmpPath, { force: true }).catch(() => {});
        throw markerErr;
      }
    } catch (err) {
      err.exitCode = EXIT_CODES.MANIFEST_FAILED;
      throw err;
    }
  } catch (err) {
    primaryError = err;
  } finally {
    if (mcConfigDir) {
      await fs.rm(mcConfigDir, { recursive: true, force: true }).catch(() => {});
    }
    // 6. Release quiescence in finally
    log.info('Releasing system quiescence...');
    try {
      const releaseRes = await fetchFn(`${config.apiBaseUrl}/api/admin/quiescence/release`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ leaseId }),
      });
      onQuiescenceReleased?.();
      if (!releaseRes || !releaseRes.ok) {
        const releaseErr = new Error(
          `CRITICAL: Failed to release quiescence (status ${releaseRes?.status ?? 'unknown'}). Manual intervention may be required.`
        );
        releaseErr.exitCode = EXIT_CODES.QUIESCENCE_RELEASE_FAILED;
        log.error(releaseErr.message);
        if (!primaryError) {
          primaryError = releaseErr;
        }
      }
    } catch (releaseEx) {
      const releaseErr = new Error(
        `CRITICAL: Failed to release quiescence (${releaseEx.message}). Manual intervention may be required.`
      );
      releaseErr.exitCode = EXIT_CODES.QUIESCENCE_RELEASE_FAILED;
      log.error(releaseErr.message);
      if (!primaryError) {
        primaryError = releaseErr;
      }
    }
  }

  if (primaryError) {
    log.error(`Backup failed: ${primaryError.message}`);
    throw primaryError;
  }

  log.info(`Backup completed successfully at ${targetBackupDir} (${manifest.files.length} files).`);
  return {
    backupDir: targetBackupDir,
    manifest,
    exitCode: EXIT_CODES.SUCCESS,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  let activeLease = null;
  let releasingOnSignal = false;

  const handleSignal = async (signal) => {
    if (releasingOnSignal) return;
    releasingOnSignal = true;
    if (activeLease) {
      try {
        await globalThis.fetch(`${activeLease.apiBaseUrl}/api/admin/quiescence/release`, {
          method: 'POST',
          headers: activeLease.headers,
          body: JSON.stringify({ leaseId: activeLease.leaseId }),
        });
      } catch {
        // Best-effort release on signal interruption
      }
    }
    process.exit(signal === 'SIGINT' ? 130 : 143);
  };

  process.on('SIGINT', () => { void handleSignal('SIGINT'); });
  process.on('SIGTERM', () => { void handleSignal('SIGTERM'); });

  runBackup({
    onQuiescenceAcquired: (leaseId, config, headers) => {
      activeLease = { leaseId, apiBaseUrl: config.apiBaseUrl, headers };
    },
    onQuiescenceReleased: () => {
      activeLease = null;
    },
  })
    .then((res) => process.exit(res.exitCode ?? EXIT_CODES.SUCCESS))
    .catch((err) => {
      const mcHostSecret = process.env.MINIO_ALIAS
        ? process.env[`MC_HOST_${process.env.MINIO_ALIAS}`]
        : undefined;
      console.error(
        redactSecrets(err.message, [
          process.env.MONGO_URI,
          process.env.BACKUP_INTERNAL_TOKEN,
          process.env.ADMIN_TOKEN,
          mcHostSecret,
        ])
      );
      process.exit(err.exitCode || 1);
    });
}
