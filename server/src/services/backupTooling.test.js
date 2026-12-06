import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  runBackup,
  validateBackupConfig,
  redactSecrets,
  createLogger,
  EXIT_CODES
} from '../../../backup/scripts/backup.mjs';
import {
  runRestore,
  validateRestoreArgs,
  RESTORE_EXIT_CODES
} from '../../../backup/scripts/restore.mjs';

describe('backupTooling', () => {
  let tmpRoot;

  beforeEach(async () => {
    tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'paperless-backup-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  });

  const baseEnv = (backupDir) => ({
    API_BASE_URL: 'http://localhost:3000',
    MONGO_URI: 'mongodb://admin:supersecret@mongo:27017/paperless',
    MINIO_ALIAS: 'myminio',
    MINIO_BUCKET: 'paperless-docs',
    MC_HOST_myminio: 'http://minioadmin:miniosecret@minio:9000',
    BACKUP_DIR: backupDir,
    ADMIN_TOKEN: 'tok_secret_123'
  });

  function makeFetchMock({
    healthOk = true,
    acquireOk = true,
    drainOk = true,
    releaseOk = true
  } = {}) {
    const calls = [];
    const fetchFn = async (url, opts = {}) => {
      calls.push({
        url,
        method: opts.method || 'GET',
        headers: opts.headers || {},
        body: opts.body ? JSON.parse(opts.body) : undefined
      });
      if (url.endsWith('/api/health/ready')) {
        return { ok: healthOk, status: healthOk ? 200 : 503 };
      }
      if (url.endsWith('/api/admin/quiescence/acquire')) {
        return {
          ok: acquireOk,
          status: acquireOk ? 200 : 409,
          json: async () => (acquireOk ? { leaseId: 'lease-123' } : {})
        };
      }
      if (url.endsWith('/api/admin/quiescence/drain')) {
        return { ok: drainOk, status: drainOk ? 200 : 500 };
      }
      if (url.endsWith('/api/admin/quiescence/release')) {
        return { ok: releaseOk, status: releaseOk ? 200 : 500 };
      }
      return { ok: false, status: 404 };
    };
    return { fetchFn, calls };
  }

  it('fails fast on missing backup configuration', () => {
    expect(() => validateBackupConfig({})).toThrow(/Missing required backup configuration/);
    try {
      validateBackupConfig({});
    } catch (err) {
      expect(err.exitCode).toBe(EXIT_CODES.INVALID_CONFIG);
    }
  });

  it('accepts valid MC_HOST_<alias> configuration', () => {
    const cfg = validateBackupConfig({
      ...baseEnv(path.join(tmpRoot, 'valid-mc-host')),
      MC_HOST_myminio: 'https://accessKey:secretKey@s3.example.com:9000'
    });
    expect(cfg.mcHost).toBe('https://accessKey:secretKey@s3.example.com:9000');
  });

  it('fails closed with INVALID_CONFIG when MC_HOST_<alias> is missing or empty', () => {
    const envWithoutMcHost = baseEnv(path.join(tmpRoot, 'missing-mc-host'));
    delete envWithoutMcHost.MC_HOST_myminio;

    expect(() => validateBackupConfig(envWithoutMcHost)).toThrow(/MC_HOST_myminio/);
    try {
      validateBackupConfig(envWithoutMcHost);
    } catch (err) {
      expect(err.exitCode).toBe(EXIT_CODES.INVALID_CONFIG);
    }

    expect(() =>
      validateBackupConfig({
        ...envWithoutMcHost,
        MC_HOST_myminio: '   '
      })
    ).toThrow(/MC_HOST_myminio/);
  });

  it('fails closed with INVALID_CONFIG when MC_HOST_<alias> is malformed', () => {
    const malformedValues = ['not-a-url', 'ftp://minio:9000', 'http://'];
    for (const badValue of malformedValues) {
      const env = {
        ...baseEnv(path.join(tmpRoot, 'malformed-mc-host')),
        MC_HOST_myminio: badValue
      };
      expect(() => validateBackupConfig(env)).toThrow(/Invalid MC_HOST_myminio/);
      try {
        validateBackupConfig(env);
      } catch (err) {
        expect(err.exitCode).toBe(EXIT_CODES.INVALID_CONFIG);
      }
    }
  });

  it('refuses to overwrite an existing backup-id directory under the spool root', async () => {
    const spoolRoot = path.join(tmpRoot, 'spool-collision');
    const existingId = 'backup-2026-12-05T09-55-03-830Z-d2660608';
    const existingDir = path.join(spoolRoot, existingId);
    await fs.mkdir(existingDir, { recursive: true });
    await fs.writeFile(path.join(existingDir, 'existing-file.txt'), 'keep-me', 'utf8');
    const { fetchFn } = makeFetchMock();

    await expect(
      runBackup({
        env: baseEnv(spoolRoot),
        backupId: existingId,
        fetchFn,
        execCommand: async () => ({ code: 0 })
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.DESTINATION_EXISTS });

    const kept = await fs.readFile(path.join(existingDir, 'existing-file.txt'), 'utf8');
    expect(kept).toBe('keep-me');
  });

  it('allocates a new isolated subdirectory when spool root contains an existing incomplete directory', async () => {
    const spoolRoot = path.join(tmpRoot, 'spool-with-incident');
    const incidentDir = path.join(spoolRoot, 'backup-2026-12-05T09-55-03-830Z-d2660608');
    await fs.mkdir(path.join(incidentDir, 'mongo'), { recursive: true });
    await fs.mkdir(path.join(incidentDir, 'objects'), { recursive: true });
    const { fetchFn } = makeFetchMock();

    const result = await runBackup({
      env: baseEnv(spoolRoot),
      fetchFn,
      execCommand: async (cmd, args) => {
        if (cmd === 'mongodump') {
          const outDir = args.find((a) => a.startsWith('--out=')).slice('--out='.length);
          await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-data', 'utf8');
        } else if (cmd === 'mc' && args.includes('ls')) {
          return { code: 0, stdout: '', stderr: '' };
        }
        return { code: 0, stdout: '', stderr: '' };
      }
    });

    expect(result.exitCode).toBe(0);
    expect(result.backupDir).not.toBe(incidentDir);
    expect(path.dirname(result.backupDir)).toBe(spoolRoot);
    await expect(fs.access(path.join(incidentDir, 'BACKUP_COMPLETE.json'))).rejects.toThrow();
  });

  it('creates a unique timestamped subdirectory when BACKUP_DIR is an existing empty mount root', async () => {
    const mountRoot = path.join(tmpRoot, 'spool');
    await fs.mkdir(mountRoot, { recursive: true });
    const { fetchFn } = makeFetchMock();

    const execCommand = async (cmd, args) => {
      if (cmd === 'mongodump') {
        const outDir = args.find((a) => a.startsWith('--out=')).slice('--out='.length);
        await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-binary-data', 'utf8');
      } else if (cmd === 'mc' && args.includes('ls')) {
        return {
          code: 0,
          stdout: JSON.stringify({ type: 'file', key: 'doc1.pdf', size: 9 }) + '\n',
          stderr: ''
        };
      } else if (cmd === 'mc' && args.includes('mirror')) {
        const objectsDir = args[args.length - 1];
        await fs.writeFile(path.join(objectsDir, 'doc1.pdf'), 'pdf-bytes', 'utf8');
      }
      return { code: 0, stdout: '', stderr: '' };
    };

    const result = await runBackup({
      env: baseEnv(mountRoot),
      fetchFn,
      execCommand
    });

    expect(result.exitCode).toBe(EXIT_CODES.SUCCESS);
    expect(result.backupDir).not.toBe(mountRoot);
    expect(path.dirname(result.backupDir)).toBe(mountRoot);
    expect(path.basename(result.backupDir)).toMatch(/^backup-/);

    const manifestRaw = await fs.readFile(path.join(result.backupDir, 'manifest.json'), 'utf8');
    const manifest = JSON.parse(manifestRaw);
    expect(manifest.files.map((f) => f.path)).toEqual(['mongo/dump.bson', 'objects/doc1.pdf']);
  });

  it('isolates mc config dir with 0700 permissions and cleans it up on success without deleting pre-existing files', async () => {
    const backupDir = path.join(tmpRoot, 'backup-mc-iso');
    const mcBase = path.join(tmpRoot, 'mc-base');
    await fs.mkdir(mcBase, { recursive: true });
    const preExistingFile = path.join(mcBase, 'user-config.json');
    await fs.writeFile(preExistingFile, '{"keep":true}', 'utf8');

    const { fetchFn } = makeFetchMock();
    let observedConfigDir = null;
    let observedEnvConfigDir = null;
    let observedMode = null;

    const execCommand = async (cmd, args, options) => {
      if (cmd === 'mongodump') {
        const outDir = args.find((a) => a.startsWith('--out=')).slice('--out='.length);
        await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-binary-data', 'utf8');
      } else if (cmd === 'mc' && args.includes('ls')) {
        return {
          code: 0,
          stdout: JSON.stringify({ type: 'file', key: 'doc1.pdf', size: 9 }) + '\n',
          stderr: ''
        };
      } else if (cmd === 'mc' && args.includes('mirror')) {
        const cfgIdx = args.indexOf('--config-dir');
        observedConfigDir = cfgIdx !== -1 ? args[cfgIdx + 1] : null;
        observedEnvConfigDir = options?.env?.MC_CONFIG_DIR ?? null;
        const stat = await fs.stat(observedConfigDir);
        observedMode = stat.mode & 0o777;
        const objectsDir = args[args.length - 1];
        await fs.writeFile(path.join(objectsDir, 'doc1.pdf'), 'pdf-bytes', 'utf8');
      }
      return { code: 0, stdout: '', stderr: '' };
    };

    const result = await runBackup({
      env: { ...baseEnv(backupDir), MC_CONFIG_DIR: mcBase },
      fetchFn,
      execCommand
    });

    expect(result.exitCode).toBe(EXIT_CODES.SUCCESS);
    expect(observedConfigDir).toBeTruthy();
    expect(observedConfigDir).toBe(observedEnvConfigDir);
    expect(path.dirname(observedConfigDir)).toBe(mcBase);
    expect(observedMode).toBe(0o700);
    await expect(fs.access(observedConfigDir)).rejects.toThrow();
    await expect(fs.readFile(preExistingFile, 'utf8')).resolves.toBe('{"keep":true}');
  });

  it('cleans up per-invocation mc config dir when mc mirror fails', async () => {
    const backupDir = path.join(tmpRoot, 'backup-mc-fail-cleanup');
    const mcBase = path.join(tmpRoot, 'mc-base-fail');
    await fs.mkdir(mcBase, { recursive: true });
    const { fetchFn } = makeFetchMock();
    let observedConfigDir = null;

    const execCommand = async (cmd, args) => {
      if (cmd === 'mongodump') {
        const outDir = args.find((a) => a.startsWith('--out=')).slice('--out='.length);
        await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-binary-data', 'utf8');
        return { code: 0, stdout: '', stderr: '' };
      }
      if (cmd === 'mc') {
        const cfgIdx = args.indexOf('--config-dir');
        observedConfigDir = cfgIdx !== -1 ? args[cfgIdx + 1] : null;
        throw new Error('mc mirror failed');
      }
      return { code: 0, stdout: '', stderr: '' };
    };

    await expect(
      runBackup({
        env: { ...baseEnv(backupDir), MC_CONFIG_DIR: mcBase },
        fetchFn,
        execCommand
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.MC_MIRROR_FAILED });

    expect(observedConfigDir).toBeTruthy();
    await expect(fs.access(observedConfigDir)).rejects.toThrow();
  });

  it('runs full backup sequence, creates SHA-256 manifest without secrets, and releases quiescence', async () => {
    const backupDir = path.join(tmpRoot, 'backup-001');
    const { fetchFn, calls } = makeFetchMock();

    const execCommand = async (cmd, args) => {
      if (cmd === 'mongodump') {
        const outArg = args.find((a) => a.startsWith('--out='));
        const outDir = outArg.slice('--out='.length);
        await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-binary-data', 'utf8');
      } else if (cmd === 'mc' && args.includes('ls')) {
        return {
          code: 0,
          stdout: JSON.stringify({ type: 'file', key: 'doc1.pdf', size: 9 }) + '\n',
          stderr: ''
        };
      } else if (cmd === 'mc' && args.includes('mirror')) {
        const objectsDir = args[args.length - 1];
        await fs.writeFile(path.join(objectsDir, 'doc1.pdf'), 'pdf-bytes', 'utf8');
      }
      return { code: 0, stdout: '', stderr: '' };
    };

    const logs = [];
    const logger = createLogger([baseEnv(backupDir).MONGO_URI, baseEnv(backupDir).ADMIN_TOKEN], {
      log: (m) => logs.push(m),
      warn: (m) => logs.push(m),
      error: (m) => logs.push(m)
    });

    const env = {
      ...baseEnv(backupDir),
      BACKUP_INTERNAL_TOKEN: 'internal_tok_456'
    };

    const result = await runBackup({
      env,
      fetchFn,
      execCommand,
      logger
    });

    expect(result.exitCode).toBe(EXIT_CODES.SUCCESS);
    expect(calls.map((c) => c.url)).toEqual([
      'http://localhost:3000/api/health/ready',
      'http://localhost:3000/api/admin/quiescence/acquire',
      'http://localhost:3000/api/admin/quiescence/drain',
      'http://localhost:3000/api/admin/quiescence/release'
    ]);
    expect(calls[1].headers.Authorization).toBe('Bearer internal_tok_456');
    expect(calls[2].body).toEqual({ leaseId: 'lease-123' });
    expect(calls[3].headers['Content-Type']).toBe('application/json');
    expect(calls[3].body).toEqual({ leaseId: 'lease-123' });

    const manifestRaw = await fs.readFile(path.join(backupDir, 'manifest.json'), 'utf8');
    expect(manifestRaw).not.toContain('supersecret');
    expect(manifestRaw).not.toContain('tok_secret_123');
    expect(manifestRaw).not.toContain('internal_tok_456');
    const manifest = JSON.parse(manifestRaw);
    expect(manifest.files.map((f) => f.path)).toEqual(['mongo/dump.bson', 'objects/doc1.pdf']);
    expect(manifest.files[0].sha256).toMatch(/^[a-f0-9]{64}$/);

    const completeRaw = await fs.readFile(path.join(backupDir, 'BACKUP_COMPLETE.json'), 'utf8');
    const complete = JSON.parse(completeRaw);
    expect(complete.backupId).toBe('backup-001');
    expect(complete.completedAt).toBeTruthy();
    expect(complete.manifestSha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it('releases quiescence when mongodump fails', async () => {
    const backupDir = path.join(tmpRoot, 'backup-mongofail');
    const { fetchFn, calls } = makeFetchMock();

    await expect(
      runBackup({
        env: baseEnv(backupDir),
        fetchFn,
        execCommand: async (cmd) => {
          if (cmd === 'mongodump') throw new Error('mongodump crashed');
          return { code: 0 };
        }
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.MONGODUMP_FAILED });

    expect(calls.some((c) => c.url.endsWith('/api/admin/quiescence/release'))).toBe(true);
  });

  it('releases quiescence when mc mirror fails', async () => {
    const backupDir = path.join(tmpRoot, 'backup-mcfail');
    const { fetchFn, calls } = makeFetchMock();

    await expect(
      runBackup({
        env: baseEnv(backupDir),
        fetchFn,
        execCommand: async (cmd) => {
          if (cmd === 'mc') throw new Error('mc mirror failed');
          return { code: 0 };
        }
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.MC_MIRROR_FAILED });

    expect(calls.some((c) => c.url.endsWith('/api/admin/quiescence/release'))).toBe(true);
  });

  it('reports clearly when quiescence release fails', async () => {
    const backupDir = path.join(tmpRoot, 'backup-releasefail');
    const { fetchFn } = makeFetchMock({ releaseOk: false });

    await expect(
      runBackup({
        env: baseEnv(backupDir),
        fetchFn,
        execCommand: async (cmd, args) => {
          if (cmd === 'mongodump') {
            const outDir = args.find((a) => a.startsWith('--out=')).slice('--out='.length);
            await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-data', 'utf8');
          } else if (cmd === 'mc' && args.includes('ls')) {
            return {
              code: 0,
              stdout: JSON.stringify({ type: 'file', key: 'doc1.pdf', size: 9 }) + '\n',
              stderr: ''
            };
          } else if (cmd === 'mc' && args.includes('mirror')) {
            const objectsDir = args[args.length - 1];
            await fs.writeFile(path.join(objectsDir, 'doc1.pdf'), 'pdf-bytes', 'utf8');
          }
          return { code: 0 };
        }
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.QUIESCENCE_RELEASE_FAILED });
  });

  it('fails when quiescence acquire fails without calling drain or release', async () => {
    const backupDir = path.join(tmpRoot, 'backup-acquirefail');
    const { fetchFn, calls } = makeFetchMock({ acquireOk: false });

    await expect(
      runBackup({
        env: baseEnv(backupDir),
        fetchFn,
        execCommand: async () => ({ code: 0 })
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.QUIESCENCE_ACQUIRE_FAILED });

    expect(calls.map((c) => c.url)).toEqual([
      'http://localhost:3000/api/health/ready',
      'http://localhost:3000/api/admin/quiescence/acquire'
    ]);
  });

  it('releases quiescence when drain fails', async () => {
    const backupDir = path.join(tmpRoot, 'backup-drainfail');
    const { fetchFn, calls } = makeFetchMock({ drainOk: false });

    await expect(
      runBackup({
        env: baseEnv(backupDir),
        fetchFn,
        execCommand: async () => ({ code: 0 })
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.QUIESCENCE_ACQUIRE_FAILED });

    const releaseCall = calls.find((c) => c.url.endsWith('/api/admin/quiescence/release'));
    expect(releaseCall).toBeDefined();
    expect(releaseCall.body).toEqual({ leaseId: 'lease-123' });
  });

  it('fails manifest verification when mongo/ or objects/ artifacts are missing', async () => {
    const backupDir = path.join(tmpRoot, 'backup-missing-artifacts');
    const { fetchFn, calls } = makeFetchMock();

    await expect(
      runBackup({
        env: baseEnv(backupDir),
        fetchFn,
        execCommand: async (cmd, args) => {
          if (cmd === 'mongodump') {
            const outDir = args.find((a) => a.startsWith('--out=')).slice('--out='.length);
            await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-data', 'utf8');
          } else if (cmd === 'mc' && args.includes('ls')) {
            return {
              code: 0,
              stdout: JSON.stringify({ type: 'file', key: 'doc1.pdf', size: 9 }) + '\n',
              stderr: ''
            };
          }
          // mc mirror writes nothing to objects/
          return { code: 0 };
        }
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.MANIFEST_FAILED });

    await expect(fs.access(path.join(backupDir, 'BACKUP_COMPLETE.json'))).rejects.toThrow();
    expect(calls.some((c) => c.url.endsWith('/api/admin/quiescence/release'))).toBe(true);
  });

  it('redacts secrets and URI credentials from logs', () => {
    const redacted = redactSecrets(
      'Connecting to mongodb://admin:supersecret@mongo:27017/db with token tok_secret_123',
      ['tok_secret_123']
    );
    expect(redacted).not.toContain('supersecret');
    expect(redacted).not.toContain('tok_secret_123');
    expect(redacted).toContain('[REDACTED]');
  });

  it('redacts MC_HOST_<alias> value and credentials from backup logs', async () => {
    const backupDir = path.join(tmpRoot, 'backup-redact-mc-host');
    const mcHostValue = 'https://mcuser:mcsupersecret@minio.internal:9000';
    const { fetchFn } = makeFetchMock();
    const errorLogs = [];
    const originalError = console.error;
    console.error = (msg) => errorLogs.push(String(msg));

    try {
      await expect(
        runBackup({
          env: {
            ...baseEnv(backupDir),
            MC_HOST_myminio: mcHostValue
          },
          fetchFn,
          execCommand: async (cmd) => {
            if (cmd === 'mongodump') return { stdout: '', stderr: '' };
            if (cmd === 'mc') {
              throw new Error(`mc failed connecting to ${mcHostValue}`);
            }
            return { stdout: '', stderr: '' };
          }
        })
      ).rejects.toMatchObject({ exitCode: EXIT_CODES.MC_MIRROR_FAILED });

      const combined = errorLogs.join('\n');
      expect(combined).not.toContain('mcsupersecret');
      expect(combined).not.toContain(mcHostValue);
      expect(combined).toContain('[REDACTED]');
    } finally {
      console.error = originalError;
    }
  });

  it('refuses destructive restore without --confirm-restore=YES', async () => {
    expect(() =>
      validateRestoreArgs(['--target-dir=/tmp/bkp'], {
        MONGO_URI: 'mongodb://localhost/db',
        MINIO_ALIAS: 'myminio',
        MINIO_BUCKET: 'bucket'
      })
    ).toThrow(/--confirm-restore=YES/);

    await expect(
      runRestore({
        argv: ['--target-dir=/tmp/bkp'],
        env: {
          MONGO_URI: 'mongodb://localhost/db',
          MINIO_ALIAS: 'myminio',
          MINIO_BUCKET: 'bucket'
        }
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.CONFIRMATION_REQUIRED });
  });

  it('fails restore on SHA-256 checksum mismatch before running mongorestore or mc', async () => {
    const targetDir = path.join(tmpRoot, 'restore-bad-checksum');
    await fs.mkdir(path.join(targetDir, 'mongo'), { recursive: true });
    await fs.mkdir(path.join(targetDir, 'objects'), { recursive: true });
    await fs.writeFile(path.join(targetDir, 'mongo', 'dump.bson'), 'tampered-data', 'utf8');
    await fs.writeFile(path.join(targetDir, 'objects', 'file.bin'), 'obj-data', 'utf8');
    const manifestRaw = JSON.stringify({
      version: 1,
      files: [
        { path: 'mongo/dump.bson', sha256: '0'.repeat(64), size: 13 },
        { path: 'objects/file.bin', sha256: '1'.repeat(64), size: 8 }
      ]
    });
    await fs.writeFile(path.join(targetDir, 'manifest.json'), manifestRaw, 'utf8');
    const crypto = await import('crypto');
    await fs.writeFile(
      path.join(targetDir, 'BACKUP_COMPLETE.json'),
      JSON.stringify({
        backupId: path.basename(targetDir),
        completedAt: '2026-12-01T15:40:42.320Z',
        manifestSha256: crypto.createHash('sha256').update(manifestRaw).digest('hex')
      }),
      'utf8'
    );

    let execCalled = false;
    await expect(
      runRestore({
        argv: [`--target-dir=${targetDir}`, '--confirm-restore=YES'],
        env: {
          RESTORE_TARGET_MONGO_URI: 'mongodb://localhost/restore-db',
          MINIO_ALIAS: 'myminio',
          RESTORE_TARGET_MINIO_BUCKET: 'restore-bucket'
        },
        execCommand: async () => {
          execCalled = true;
          return { code: 0 };
        }
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.CHECKSUM_MISMATCH });

    expect(execCalled).toBe(false);
  });

  it('succeeds for a valid empty MinIO bucket and records explicit empty-inventory metadata', async () => {
    const backupDir = path.join(tmpRoot, 'backup-empty-bucket');
    const { fetchFn, calls } = makeFetchMock();

    const result = await runBackup({
      env: baseEnv(backupDir),
      fetchFn,
      execCommand: async (cmd, args) => {
        if (cmd === 'mongodump') {
          const outDir = args.find((a) => a.startsWith('--out=')).slice('--out='.length);
          await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-data', 'utf8');
        } else if (cmd === 'mc' && args.includes('ls')) {
          return { code: 0, stdout: '', stderr: '' };
        }
        return { code: 0, stdout: '', stderr: '' };
      }
    });

    expect(result.exitCode).toBe(0);
    expect(result.manifest.artifacts.objects.empty).toBe(true);
    expect(result.manifest.artifacts.objects.objectCount).toBe(0);
    expect(result.manifest.artifacts.objects.totalBytes).toBe(0);
    expect(result.manifest.artifacts.objects.emptyInventorySha256).toMatch(/^[a-f0-9]{64}$/);
    await expect(fs.access(path.join(backupDir, 'BACKUP_COMPLETE.json'))).resolves.toBeUndefined();
    expect(calls.some((c) => c.url.endsWith('/api/admin/quiescence/release'))).toBe(true);
  });

  it('fails closed when mc ls fails (missing or inaccessible bucket)', async () => {
    const backupDir = path.join(tmpRoot, 'backup-missing-bucket');
    const { fetchFn, calls } = makeFetchMock();

    await expect(
      runBackup({
        env: baseEnv(backupDir),
        fetchFn,
        execCommand: async (cmd, args) => {
          if (cmd === 'mongodump') {
            const outDir = args.find((a) => a.startsWith('--out=')).slice('--out='.length);
            await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-data', 'utf8');
          } else if (cmd === 'mc' && args.includes('ls')) {
            throw new Error('mc: <ERROR> Unable to list folder: Bucket does not exist');
          }
          return { code: 0, stdout: '', stderr: '' };
        }
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.MC_MIRROR_FAILED });

    await expect(fs.access(path.join(backupDir, 'BACKUP_COMPLETE.json'))).rejects.toThrow();
    expect(calls.some((c) => c.url.endsWith('/api/admin/quiescence/release'))).toBe(true);
  });

  it('fails closed when mc ls returns malformed JSON', async () => {
    const backupDir = path.join(tmpRoot, 'backup-malformed-ls');
    const { fetchFn, calls } = makeFetchMock();

    await expect(
      runBackup({
        env: baseEnv(backupDir),
        fetchFn,
        execCommand: async (cmd, args) => {
          if (cmd === 'mongodump') {
            const outDir = args.find((a) => a.startsWith('--out=')).slice('--out='.length);
            await fs.writeFile(path.join(outDir, 'dump.bson'), 'mongo-data', 'utf8');
          } else if (cmd === 'mc' && args.includes('ls')) {
            return { code: 0, stdout: '{not-valid-json', stderr: '' };
          }
          return { code: 0, stdout: '', stderr: '' };
        }
      })
    ).rejects.toMatchObject({ exitCode: EXIT_CODES.MC_MIRROR_FAILED });

    await expect(fs.access(path.join(backupDir, 'BACKUP_COMPLETE.json'))).rejects.toThrow();
    expect(calls.some((c) => c.url.endsWith('/api/admin/quiescence/release'))).toBe(true);
  });
});
