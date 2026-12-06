import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import {
  runReplicate,
  streamAndHashCommand,
  validateAndBuildExpectedInventory,
  verifyRemoteNamespace,
  REPLICATE_EXIT_CODES,
  REPLICATION_STATES
} from '../../../backup/scripts/replicate.mjs';
import {
  acquireRemoteLock,
  releaseRemoteLock,
  deriveLockKey,
  createS3ClientFromMcHost,
  resolveRemoteLockPolicy,
  REMOTE_LOCK_MODES
} from '../../../backup/scripts/remoteLock.mjs';

function createMockS3Client() {
  const objects = new Map();
  let etagCounter = 0;

  return {
    objects,
    async putObject({ Bucket, Key, Body, IfNoneMatch }) {
      const fullKey = `${Bucket}/${Key}`;
      if (IfNoneMatch === '*' && objects.has(fullKey)) {
        const err = new Error('At least one of the pre-conditions you specified did not hold');
        err.name = 'PreconditionFailed';
        err.$metadata = { httpStatusCode: 412 };
        throw err;
      }
      etagCounter += 1;
      const ETag = `"etag-${etagCounter}"`;
      objects.set(fullKey, { Body, ETag });
      return { ETag };
    },
    async deleteObject({ Bucket, Key, IfMatch }) {
      const fullKey = `${Bucket}/${Key}`;
      const existing = objects.get(fullKey);
      if (!existing || (IfMatch && existing.ETag !== IfMatch)) {
        const err = new Error('At least one of the pre-conditions you specified did not hold');
        err.name = 'PreconditionFailed';
        err.$metadata = { httpStatusCode: 412 };
        throw err;
      }
      objects.delete(fullKey);
      return {};
    }
  };
}

function createMockChildProcess({
  chunks = [],
  exitCode = 0,
  signal = null,
  spawnError = null,
  stdoutError = null,
  destroyPrematurely = false,
  stderrText = ''
} = {}) {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.exitCode = null;
  child.signalCode = null;
  child.kill = vi.fn(() => {
    child.signalCode = 'SIGTERM';
  });

  queueMicrotask(() => {
    if (spawnError) {
      child.emit('error', spawnError);
      return;
    }
    if (stderrText) {
      child.stderr.write(stderrText);
    }
    child.stderr.end();

    for (const chunk of chunks) {
      child.stdout.write(chunk);
    }

    if (stdoutError) {
      child.stdout.destroy(stdoutError);
      child.exitCode = exitCode;
      child.emit('close', exitCode, signal);
      return;
    }

    if (destroyPrematurely) {
      child.stdout.destroy();
      child.exitCode = exitCode;
      child.emit('close', exitCode, signal);
      return;
    }

    child.stdout.end();
    child.exitCode = exitCode;
    child.signalCode = signal;
    child.emit('close', exitCode, signal);
  });

  return child;
}

const tempRoots = [];

async function makeTempBackup() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'paperless-rep-test-'));
  tempRoots.push(root);
  const backupDir = path.join(root, 'backup-2026-12-01-test');
  await fs.mkdir(path.join(backupDir, 'mongo/paperless'), { recursive: true });
  await fs.mkdir(path.join(backupDir, 'objects'), { recursive: true });
  const bson = Buffer.from('bson-bytes');
  const obj = Buffer.from('obj-bytes');
  await fs.writeFile(path.join(backupDir, 'mongo/paperless/users.bson'), bson);
  await fs.writeFile(path.join(backupDir, 'objects/doc.txt'), obj);
  const manifestRaw = JSON.stringify({
    files: [
      {
        path: 'mongo/paperless/users.bson',
        sha256: crypto.createHash('sha256').update(bson).digest('hex')
      },
      {
        path: 'objects/doc.txt',
        sha256: crypto.createHash('sha256').update(obj).digest('hex')
      }
    ]
  });
  const manifestSha256 = crypto.createHash('sha256').update(manifestRaw).digest('hex');
  const completeRaw = JSON.stringify({
    backupId: 'backup-2026-12-01-test',
    completedAt: '2026-12-01T15:40:42.320Z',
    manifestSha256
  });
  await fs.writeFile(path.join(backupDir, 'manifest.json'), manifestRaw);
  await fs.writeFile(path.join(backupDir, 'BACKUP_COMPLETE.json'), completeRaw);
  return { root, backupDir, manifestRaw, completeRaw, manifestSha256 };
}

const VALID_ENV = {
  MC_HOST_remoteminio: 'https://repuser:supersecret@remote-minio.example.invalid:9000'
};

afterEach(async () => {
  while (tempRoots.length > 0) {
    await fs.rm(tempRoots.pop(), { recursive: true, force: true }).catch(() => {});
  }
});

describe('replicateTooling', () => {
  it('rejects missing BACKUP_COMPLETE.json before calling mc', async () => {
    const { backupDir } = await makeTempBackup();
    await fs.rm(path.join(backupDir, 'BACKUP_COMPLETE.json'));
    const execCommand = vi.fn();

    await expect(
      runReplicate({
        argv: [
          `--backup-dir=${backupDir}`,
          '--remote-alias=remoteminio',
          '--remote-bucket=paperless-offhost'
        ],
        env: VALID_ENV,
        execCommand
      })
    ).rejects.toMatchObject({ exitCode: REPLICATE_EXIT_CODES.SOURCE_INVALID });
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('replicates artifacts with BACKUP_COMPLETE.json uploaded last and verifies destination', async () => {
    const { backupDir, manifestRaw, completeRaw, manifestSha256 } = await makeTempBackup();
    const calls = [];
    const execCommand = vi.fn(async (_cmd, args) => {
      calls.push(args);
      if (args.includes('cat') && args.some((a) => a.endsWith('BACKUP_COMPLETE.json'))) {
        if (calls.filter((c) => c.includes('cat')).length === 1) {
          throw new Error('Object does not exist');
        }
        return { stdout: completeRaw, stderr: '' };
      }
      if (args.includes('cat') && args.some((a) => a.endsWith('manifest.json'))) {
        return { stdout: manifestRaw, stderr: '' };
      }
      if (args.includes('ls')) {
        return {
          stdout: [
            JSON.stringify({ type: 'folder', key: 'backup-2026-12-01-test/mongo/' }),
            JSON.stringify({ type: 'file', key: 'backup-2026-12-01-test/manifest.json' }),
            JSON.stringify({ type: 'file', key: 'backup-2026-12-01-test/BACKUP_COMPLETE.json' }),
            JSON.stringify({
              type: 'file',
              key: 'backup-2026-12-01-test/mongo/paperless/users.bson'
            }),
            JSON.stringify({ type: 'file', key: 'backup-2026-12-01-test/objects/doc.txt' })
          ].join('\n'),
          stderr: ''
        };
      }
      return { stdout: '', stderr: '' };
    });
    const spawnCommand = vi.fn((_cmd, args) => {
      if (args.some((a) => a.endsWith('users.bson'))) {
        return createMockChildProcess({ chunks: [Buffer.from('bson-bytes')] });
      }
      if (args.some((a) => a.endsWith('doc.txt'))) {
        return createMockChildProcess({ chunks: [Buffer.from('obj-bytes')] });
      }
      return createMockChildProcess({ exitCode: 1 });
    });

    const res = await runReplicate({
      argv: [
        `--backup-dir=${backupDir}`,
        '--remote-alias=remoteminio',
        '--remote-bucket=paperless-offhost'
      ],
      env: VALID_ENV,
      execCommand,
      spawnCommand,
      s3Client: createMockS3Client(),
      logger: { info: () => {} }
    });

    expect(res.state).toBe(REPLICATION_STATES.REPLICATION_VERIFIED);
    expect(res.manifestSha256).toBe(manifestSha256);
    const cpCalls = calls.filter((c) => c.includes('cp'));
    expect(cpCalls[cpCalls.length - 1].some((a) => a.endsWith('BACKUP_COMPLETE.json'))).toBe(true);
  });

  it('fails closed on destination conflict when remote backupId has different manifestSha256', async () => {
    const { backupDir } = await makeTempBackup();
    const execCommand = vi.fn(async (_cmd, args) => {
      if (args.includes('cat')) {
        return {
          stdout: JSON.stringify({
            backupId: 'backup-2026-12-01-test',
            completedAt: '2026-12-01T15:40:42.320Z',
            manifestSha256: '0'.repeat(64)
          })
        };
      }
      return { stdout: '', stderr: '' };
    });

    await expect(
      runReplicate({
        argv: [
          `--backup-dir=${backupDir}`,
          '--remote-alias=remoteminio',
          '--remote-bucket=paperless-offhost'
        ],
        env: VALID_ENV,
        execCommand,
        s3Client: createMockS3Client()
      })
    ).rejects.toMatchObject({ exitCode: REPLICATE_EXIT_CODES.DESTINATION_CONFLICT });
  });

  it('fails closed on destination verification mismatch and redacts secrets on cp failure', async () => {
    const { backupDir, completeRaw } = await makeTempBackup();
    const execVerifyFail = vi.fn(async (_cmd, args) => {
      if (args.includes('cat') && args.some((a) => a.endsWith('BACKUP_COMPLETE.json'))) {
        if (execVerifyFail.mock.calls.filter((c) => c[1].includes('cat')).length === 1) {
          throw new Error('Not found');
        }
        return { stdout: completeRaw };
      }
      if (args.includes('cat') && args.some((a) => a.endsWith('manifest.json'))) {
        return { stdout: '{"corrupted":true}' };
      }
      return { stdout: '', stderr: '' };
    });

    await expect(
      runReplicate({
        argv: [
          `--backup-dir=${backupDir}`,
          '--remote-alias=remoteminio',
          '--remote-bucket=paperless-offhost'
        ],
        env: VALID_ENV,
        execCommand: execVerifyFail,
        s3Client: createMockS3Client()
      })
    ).rejects.toMatchObject({ exitCode: REPLICATE_EXIT_CODES.VERIFICATION_FAILED });

    const execCpFail = vi.fn(async (_cmd, args) => {
      if (args.includes('cat')) throw new Error('Not found');
      throw new Error(`Upload failed for ${VALID_ENV.MC_HOST_remoteminio}`);
    });

    await expect(
      runReplicate({
        argv: [
          `--backup-dir=${backupDir}`,
          '--remote-alias=remoteminio',
          '--remote-bucket=paperless-offhost'
        ],
        env: VALID_ENV,
        execCommand: execCpFail,
        s3Client: createMockS3Client()
      })
    ).rejects.toThrow(/\[REDACTED\]/);
  });

  it('fails closed with VERIFICATION_FAILED when a remote artifact is missing or corrupted', async () => {
    const { backupDir, manifestRaw, completeRaw } = await makeTempBackup();
    const execCorruptArtifact = vi.fn(async (_cmd, args) => {
      if (args.includes('cat') && args.some((a) => a.endsWith('BACKUP_COMPLETE.json'))) {
        if (execCorruptArtifact.mock.calls.filter((c) => c[1].includes('cat')).length === 1) {
          throw new Error('Not found');
        }
        return { stdout: completeRaw };
      }
      if (args.includes('cat') && args.some((a) => a.endsWith('manifest.json'))) {
        return { stdout: manifestRaw };
      }
      return { stdout: '', stderr: '' };
    });
    const spawnCorruptArtifact = vi.fn((_cmd, args) => {
      if (args.some((a) => a.endsWith('users.bson'))) {
        return createMockChildProcess({ chunks: [Buffer.from('bson-bytes')] });
      }
      if (args.some((a) => a.endsWith('doc.txt'))) {
        return createMockChildProcess({ chunks: [Buffer.from('truncated')] });
      }
      return createMockChildProcess({ exitCode: 1 });
    });

    await expect(
      runReplicate({
        argv: [
          `--backup-dir=${backupDir}`,
          '--remote-alias=remoteminio',
          '--remote-bucket=paperless-offhost'
        ],
        env: VALID_ENV,
        execCommand: execCorruptArtifact,
        spawnCommand: spawnCorruptArtifact,
        s3Client: createMockS3Client()
      })
    ).rejects.toMatchObject({ exitCode: REPLICATE_EXIT_CODES.VERIFICATION_FAILED });
  });

  it('verifies binary artifacts containing null bytes and invalid UTF-8 sequences without text corruption', async () => {
    const binaryPayload = Buffer.from([
      0x00, 0xff, 0xfe, 0x80, 0x81, 0x00, 0x7f, 0xc3, 0x28, 0xf0, 0x28, 0x8c, 0xbc
    ]);
    const expectedSha = crypto.createHash('sha256').update(binaryPayload).digest('hex');

    const actualSha = await streamAndHashCommand({
      spawnCommand: () => createMockChildProcess({ chunks: [binaryPayload] }),
      cmd: 'mc',
      args: ['cat', 'remoteminio/bucket/users.bson']
    });

    expect(actualSha).toBe(expectedSha);
  });

  it('streams and hashes artifacts larger than 10 MiB without maxBuffer failure', async () => {
    const totalSize = 12 * 1024 * 1024;
    const chunkSize = 64 * 1024;
    const largeBuffer = Buffer.alloc(totalSize, 0xab);
    largeBuffer[totalSize - 1] = 0xcd;
    const expectedSha = crypto.createHash('sha256').update(largeBuffer).digest('hex');

    const chunks = [];
    for (let offset = 0; offset < totalSize; offset += chunkSize) {
      chunks.push(largeBuffer.subarray(offset, offset + chunkSize));
    }

    const actualSha = await streamAndHashCommand({
      spawnCommand: () => createMockChildProcess({ chunks }),
      cmd: 'mc',
      args: ['cat', 'remoteminio/bucket/large.bson']
    });

    expect(actualSha).toBe(expectedSha);
  });

  it('hashes incrementally across irregular and empty chunks', async () => {
    const part1 = Buffer.from([0x01, 0x02]);
    const part2 = Buffer.alloc(0);
    const part3 = Buffer.from([0x00, 0xff]);
    const part4 = Buffer.from('paperless-binary-tail');
    const full = Buffer.concat([part1, part2, part3, part4]);
    const expectedSha = crypto.createHash('sha256').update(full).digest('hex');

    const actualSha = await streamAndHashCommand({
      spawnCommand: () => createMockChildProcess({ chunks: [part1, part2, part3, part4] }),
      cmd: 'mc',
      args: ['cat', 'remoteminio/bucket/chunked.bin']
    });

    expect(actualSha).toBe(expectedSha);
  });

  it('maintains bounded memory while streaming 32 MiB without full-artifact buffering', async () => {
    const totalBytes = 32 * 1024 * 1024;
    const chunkSize = 64 * 1024;
    const chunk = Buffer.alloc(chunkSize, 0x5a);
    const numChunks = totalBytes / chunkSize;

    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    child.exitCode = null;
    child.signalCode = null;
    child.kill = vi.fn();

    const beforeArrayBuffers = process.memoryUsage().arrayBuffers;
    const hashPromise = streamAndHashCommand({
      spawnCommand: () => child,
      cmd: 'mc',
      args: ['cat', 'remoteminio/bucket/32m.bin']
    });

    for (let i = 0; i < numChunks; i += 1) {
      child.stdout.write(chunk);
    }
    child.stdout.end();
    child.stderr.end();
    child.exitCode = 0;
    child.emit('close', 0, null);

    const actualSha = await hashPromise;
    const afterArrayBuffers = process.memoryUsage().arrayBuffers;

    expect(actualSha).toHaveLength(64);
    expect(afterArrayBuffers - beforeArrayBuffers).toBeLessThan(8 * 1024 * 1024);
  });

  it('fails closed on non-zero exit code even after emitting partial stdout bytes and redacts secrets', async () => {
    const child = createMockChildProcess({
      chunks: [Buffer.from('partial-valid-prefix')],
      exitCode: 1,
      stderrText: `mc: <ERROR> ${VALID_ENV.MC_HOST_remoteminio}`
    });

    await expect(
      streamAndHashCommand({
        spawnCommand: () => child,
        cmd: 'mc',
        args: ['cat', 'remoteminio/bucket/partial.bin'],
        secrets: [VALID_ENV.MC_HOST_remoteminio]
      })
    ).rejects.toThrow(/\[REDACTED\]/);
  });

  it('fails closed on spawn error, stdout error, premature stream destruction, and signal termination, and cleans up listeners', async () => {
    const spawnErrChild = createMockChildProcess({
      spawnError: new Error('spawn mc ENOENT')
    });
    await expect(
      streamAndHashCommand({
        spawnCommand: () => spawnErrChild,
        cmd: 'mc',
        args: ['cat', 'x']
      })
    ).rejects.toThrow(/ENOENT/);
    expect(spawnErrChild.listenerCount('error')).toBe(0);
    expect(spawnErrChild.listenerCount('close')).toBe(0);

    const stdoutErrChild = createMockChildProcess({
      chunks: [Buffer.from('abc')],
      stdoutError: new Error('EPIPE'),
      exitCode: 0
    });
    await expect(
      streamAndHashCommand({
        spawnCommand: () => stdoutErrChild,
        cmd: 'mc',
        args: ['cat', 'x']
      })
    ).rejects.toThrow(/EPIPE/);
    expect(stdoutErrChild.listenerCount('error')).toBe(0);
    expect(stdoutErrChild.listenerCount('close')).toBe(0);
    expect(stdoutErrChild.stdout.destroyed).toBe(true);

    const prematureChild = createMockChildProcess({
      chunks: [Buffer.from('abc')],
      destroyPrematurely: true,
      exitCode: 0
    });
    await expect(
      streamAndHashCommand({
        spawnCommand: () => prematureChild,
        cmd: 'mc',
        args: ['cat', 'x']
      })
    ).rejects.toThrow();
    expect(prematureChild.stdout.destroyed).toBe(true);

    const signalChild = createMockChildProcess({
      chunks: [Buffer.from('abc')],
      exitCode: null,
      signal: 'SIGKILL'
    });
    await expect(
      streamAndHashCommand({
        spawnCommand: () => signalChild,
        cmd: 'mc',
        args: ['cat', 'x']
      })
    ).rejects.toThrow(/SIGKILL/);
  });

  it('rejects path traversal, absolute paths, reserved metadata collisions, and duplicate normalized paths in manifest', () => {
    expect(() =>
      validateAndBuildExpectedInventory({
        files: [{ path: '../escape.txt', sha256: 'a'.repeat(64) }]
      })
    ).toThrow(/traversal/i);

    expect(() =>
      validateAndBuildExpectedInventory({
        files: [{ path: '/abs/path.txt', sha256: 'a'.repeat(64) }]
      })
    ).toThrow(/absolute/i);

    expect(() =>
      validateAndBuildExpectedInventory({
        files: [{ path: 'manifest.json', sha256: 'a'.repeat(64) }]
      })
    ).toThrow(/reserved metadata/i);

    expect(() =>
      validateAndBuildExpectedInventory({
        files: [
          { path: 'objects/doc.txt', sha256: 'a'.repeat(64) },
          { path: 'objects\\doc.txt', sha256: 'a'.repeat(64) }
        ]
      })
    ).toThrow(/Duplicate normalized/i);
  });

  it('fails closed on missing expected objects, unexpected remote objects, listing failure, and malformed listing', async () => {
    const expectedObjects = new Set([
      'manifest.json',
      'BACKUP_COMPLETE.json',
      'mongo/paperless/users.bson',
      'objects/doc.txt'
    ]);

    await expect(
      verifyRemoteNamespace({
        execCommand: async () => ({
          stdout: [
            JSON.stringify({ type: 'file', key: 'b1/manifest.json' }),
            JSON.stringify({ type: 'file', key: 'b1/BACKUP_COMPLETE.json' }),
            JSON.stringify({ type: 'file', key: 'b1/mongo/paperless/users.bson' })
          ].join('\n')
        }),
        mcConfigDir: '/tmp/mc',
        mcEnv: {},
        remotePrefix: 'remoteminio/bucket/b1',
        expectedObjects,
        backupId: 'b1'
      })
    ).rejects.toThrow(
      /Missing expected remote objects: objects\/doc\.txt|Missing expected remote objects in namespace: objects\/doc\.txt/
    );

    await expect(
      verifyRemoteNamespace({
        execCommand: async () => ({
          stdout: [
            JSON.stringify({ type: 'file', key: 'b1/manifest.json' }),
            JSON.stringify({ type: 'file', key: 'b1/BACKUP_COMPLETE.json' }),
            JSON.stringify({ type: 'file', key: 'b1/mongo/paperless/users.bson' }),
            JSON.stringify({ type: 'file', key: 'b1/objects/doc.txt' }),
            JSON.stringify({ type: 'file', key: 'b1/objects/rogue.bin' })
          ].join('\n')
        }),
        mcConfigDir: '/tmp/mc',
        mcEnv: {},
        remotePrefix: 'remoteminio/bucket/b1',
        expectedObjects,
        backupId: 'b1'
      })
    ).rejects.toThrow(/Unexpected remote object.*objects\/rogue\.bin/);

    await expect(
      verifyRemoteNamespace({
        execCommand: async () => {
          throw new Error('mc ls failed');
        },
        mcConfigDir: '/tmp/mc',
        mcEnv: {},
        remotePrefix: 'remoteminio/bucket/b1',
        expectedObjects,
        backupId: 'b1'
      })
    ).rejects.toThrow(/mc ls failed/);

    await expect(
      verifyRemoteNamespace({
        execCommand: async () => ({ stdout: '{broken-json' }),
        mcConfigDir: '/tmp/mc',
        mcEnv: {},
        remotePrefix: 'remoteminio/bucket/b1',
        expectedObjects,
        backupId: 'b1'
      })
    ).rejects.toThrow(/Malformed JSON/);
  });

  it('acquires remote lock atomically, prevents concurrent acquisition, and allows independent backupIds', async () => {
    const s3Client = createMockS3Client();
    const [res1, res2] = await Promise.allSettled([
      acquireRemoteLock({ s3Client, bucket: 'paperless-offhost', backupId: 'backup-1' }),
      acquireRemoteLock({ s3Client, bucket: 'paperless-offhost', backupId: 'backup-1' })
    ]);

    const fulfilled = [res1, res2].filter((r) => r.status === 'fulfilled');
    const rejected = [res1, res2].filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason.exitCode).toBe(REPLICATE_EXIT_CODES.LOCK_CONFLICT);

    const other = await acquireRemoteLock({
      s3Client,
      bucket: 'paperless-offhost',
      backupId: 'backup-2'
    });
    expect(other.lockKey).toBe('_locks/backup-2.lock.json');
  });

  it('enforces ownership-safe conditional release and does not auto-delete abandoned locks', async () => {
    const s3Client = createMockS3Client();
    const lock = await acquireRemoteLock({
      s3Client,
      bucket: 'paperless-offhost',
      backupId: 'backup-abandoned',
      now: () => '2020-01-01T00:00:00.000Z'
    });

    await expect(
      acquireRemoteLock({
        s3Client,
        bucket: 'paperless-offhost',
        backupId: 'backup-abandoned'
      })
    ).rejects.toMatchObject({ exitCode: REPLICATE_EXIT_CODES.LOCK_CONFLICT });

    await expect(
      releaseRemoteLock({
        s3Client,
        bucket: 'paperless-offhost',
        lock: { ...lock, etag: '"wrong-etag"' },
        lockMode: REMOTE_LOCK_MODES.S3_IF_MATCH,
        provider: 'aws-s3'
      })
    ).rejects.toMatchObject({ code: 'LOCK_RELEASE_CONFLICT' });

    await releaseRemoteLock({
      s3Client,
      bucket: 'paperless-offhost',
      lock,
      lockMode: REMOTE_LOCK_MODES.S3_IF_MATCH,
      provider: 'aws-s3'
    });
    expect(s3Client.objects.has(`paperless-offhost/${deriveLockKey('backup-abandoned')}`)).toBe(
      false
    );
  });

  it('prevents uploads when lock is held and releases lock on replication failure', async () => {
    const { backupDir } = await makeTempBackup();
    const s3Client = createMockS3Client();
    await acquireRemoteLock({
      s3Client,
      bucket: 'paperless-offhost',
      backupId: 'backup-2026-12-01-test'
    });

    const execCommand = vi.fn();
    await expect(
      runReplicate({
        argv: [
          `--backup-dir=${backupDir}`,
          '--remote-alias=remoteminio',
          '--remote-bucket=paperless-offhost'
        ],
        env: VALID_ENV,
        execCommand,
        s3Client
      })
    ).rejects.toMatchObject({ exitCode: REPLICATE_EXIT_CODES.LOCK_CONFLICT });
    expect(execCommand).not.toHaveBeenCalled();

    const freshS3 = createMockS3Client();
    const failingExec = vi.fn(async (_cmd, args) => {
      if (args.includes('cat')) throw new Error('Not found');
      throw new Error('cp failed');
    });
    await expect(
      runReplicate({
        argv: [
          `--backup-dir=${backupDir}`,
          '--remote-alias=remoteminio',
          '--remote-bucket=paperless-offhost'
        ],
        env: VALID_ENV,
        execCommand: failingExec,
        s3Client: freshS3
      })
    ).rejects.toThrow();
    expect(freshS3.objects.size).toBe(1);
  });

  it('resolves @aws-sdk/client-s3 from backup runtime and parses MC_HOST_<alias> safely', async () => {
    const repoRoot = path.resolve(import.meta.dirname, '../../..');
    const backupPkgPath = path.resolve(repoRoot, 'backup/package.json');
    const backupSdkPath = path.resolve(
      repoRoot,
      'backup/node_modules/@aws-sdk/client-s3/package.json'
    );
    const backupPkg = JSON.parse(await fs.readFile(backupPkgPath, 'utf8'));
    const backupSdkPkg = JSON.parse(await fs.readFile(backupSdkPath, 'utf8'));
    expect(backupPkg.dependencies['@aws-sdk/client-s3']).toBeDefined();
    expect(backupSdkPkg.name).toBe('@aws-sdk/client-s3');

    const client = await createS3ClientFromMcHost({
      mcHost: 'https://testkey:testsecret@minio.example.com:9000',
      region: 'us-east-1'
    });
    expect(typeof client.putObject).toBe('function');
    expect(typeof client.deleteObject).toBe('function');

    const defaultRegionClient = await createS3ClientFromMcHost({
      mcHost: 'https://testkey:testsecret@minio.example.com:9000'
    });
    expect(typeof defaultRegionClient.putObject).toBe('function');

    const customRegionClient = await createS3ClientFromMcHost({
      mcHost: 'https://testkey:testsecret@minio.example.com:9000',
      region: 'eu-west-1'
    });
    expect(typeof customRegionClient.putObject).toBe('function');

    await expect(createS3ClientFromMcHost({ mcHost: '' })).rejects.toThrow(
      /Missing MC_HOST_<alias>/
    );
    await expect(createS3ClientFromMcHost({ mcHost: 'not-a-url' })).rejects.toThrow(/Malformed/);
    await expect(
      createS3ClientFromMcHost({ mcHost: 'https://minio.example.com:9000' })
    ).rejects.toThrow(/access key, and secret key/);
  });

  it('wires optional remote replication env vars in Compose files without breaking local backups', async () => {
    const repoRoot = path.resolve(import.meta.dirname, '../../..');
    for (const file of ['docker-compose.yml', 'docker-compose.staging.yml']) {
      const content = await fs.readFile(path.resolve(repoRoot, file), 'utf8');
      expect(content).toContain('REMOTE_MINIO_ALIAS=${REMOTE_MINIO_ALIAS:+remoteminio}');
      expect(content).toContain('REMOTE_MINIO_BUCKET=${REMOTE_MINIO_BUCKET:-}');
      expect(content).toContain('REMOTE_S3_REGION=${REMOTE_S3_REGION:-us-east-1}');
      expect(content).toContain('MC_HOST_remoteminio=${MC_HOST_remoteminio:-}');
    }
  });

  it('fails closed on unsupported provider/lockMode and rejects s3-if-match on minio', async () => {
    expect(() => resolveRemoteLockPolicy({ lockMode: '', provider: 'minio' })).toThrow(
      /Unsupported or missing REMOTE_LOCK_MODE/
    );
    expect(() =>
      resolveRemoteLockPolicy({ lockMode: REMOTE_LOCK_MODES.S3_IF_MATCH, provider: 'minio' })
    ).toThrow(/not enforced/);
    expect(() =>
      resolveRemoteLockPolicy({ lockMode: REMOTE_LOCK_MODES.S3_IF_MATCH, provider: 'unknown' })
    ).toThrow(/not enforced/);

    const s3Client = createMockS3Client();
    s3Client.getObject = vi.fn();
    s3Client.headObject = vi.fn();

    const lock = await acquireRemoteLock({
      s3Client,
      bucket: 'paperless-offhost',
      backupId: 'backup-put-only',
      lockMode: REMOTE_LOCK_MODES.CONDITIONAL_PUT_ONLY,
      provider: 'minio'
    });
    const rel = await releaseRemoteLock({
      s3Client,
      bucket: 'paperless-offhost',
      lock,
      lockMode: REMOTE_LOCK_MODES.CONDITIONAL_PUT_ONLY,
      provider: 'minio'
    });
    expect(rel).toEqual({
      released: false,
      retained: true,
      lockKey: '_locks/backup-put-only.lock.json'
    });
    expect(s3Client.objects.has('paperless-offhost/_locks/backup-put-only.lock.json')).toBe(true);
    expect(s3Client.getObject).not.toHaveBeenCalled();
    expect(s3Client.headObject).not.toHaveBeenCalled();
  });

  it('rejects aws-s3 with plaintext/local/MinIO endpoints, allows HTTPS AWS endpoints, and blocks same-backupId retry under conditional-put-only', async () => {
    expect(() =>
      resolveRemoteLockPolicy({
        lockMode: REMOTE_LOCK_MODES.S3_IF_MATCH,
        provider: 'aws-s3',
        endpoint: 'http://minio:9000'
      })
    ).toThrow(/HTTPS non-local\/non-MinIO/);

    expect(() =>
      resolveRemoteLockPolicy({
        lockMode: REMOTE_LOCK_MODES.S3_IF_MATCH,
        provider: 'aws-s3',
        endpoint: 'https://localhost:9000'
      })
    ).toThrow(/HTTPS non-local\/non-MinIO/);

    expect(
      resolveRemoteLockPolicy({
        lockMode: REMOTE_LOCK_MODES.S3_IF_MATCH,
        provider: 'aws-s3',
        endpoint: 'https://s3.us-east-1.amazonaws.com'
      })
    ).toEqual({ lockMode: 's3-if-match', provider: 'aws-s3' });

    const { backupDir, manifestRaw, completeRaw } = await makeTempBackup();
    const s3Client = createMockS3Client();
    const execCommand = vi.fn(async (_cmd, args) => {
      if (args.includes('cat') && args.some((a) => a.endsWith('BACKUP_COMPLETE.json'))) {
        if (execCommand.mock.calls.filter((c) => c[1].includes('cat')).length === 1) {
          throw new Error('Not found');
        }
        return { stdout: completeRaw, stderr: '' };
      }
      if (args.includes('cat') && args.some((a) => a.endsWith('manifest.json'))) {
        return { stdout: manifestRaw, stderr: '' };
      }
      if (args.includes('ls')) {
        return {
          stdout: [
            JSON.stringify({ type: 'file', key: 'backup-2026-12-01-test/manifest.json' }),
            JSON.stringify({ type: 'file', key: 'backup-2026-12-01-test/BACKUP_COMPLETE.json' }),
            JSON.stringify({
              type: 'file',
              key: 'backup-2026-12-01-test/mongo/paperless/users.bson'
            }),
            JSON.stringify({ type: 'file', key: 'backup-2026-12-01-test/objects/doc.txt' })
          ].join('\n'),
          stderr: ''
        };
      }
      return { stdout: '', stderr: '' };
    });
    const spawnCommand = vi.fn((_cmd, args) => {
      if (args.some((a) => a.endsWith('users.bson'))) {
        return createMockChildProcess({ chunks: [Buffer.from('bson-bytes')] });
      }
      return createMockChildProcess({ chunks: [Buffer.from('obj-bytes')] });
    });

    const first = await runReplicate({
      argv: [
        `--backup-dir=${backupDir}`,
        '--remote-alias=remoteminio',
        '--remote-bucket=paperless-offhost'
      ],
      env: VALID_ENV,
      execCommand,
      spawnCommand,
      s3Client,
      logger: { info: () => {} }
    });
    expect(first.state).toBe(REPLICATION_STATES.REPLICATION_VERIFIED);

    await expect(
      runReplicate({
        argv: [
          `--backup-dir=${backupDir}`,
          '--remote-alias=remoteminio',
          '--remote-bucket=paperless-offhost'
        ],
        env: VALID_ENV,
        execCommand,
        spawnCommand,
        s3Client,
        logger: { info: () => {} }
      })
    ).rejects.toMatchObject({ exitCode: REPLICATE_EXIT_CODES.LOCK_CONFLICT });
  });
});
