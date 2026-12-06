import crypto from 'node:crypto';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import {
  RESTORE_EXIT_CODES,
  validateRestoreArgs,
  verifyManifest,
  runRestore
} from '../../../backup/scripts/restore.mjs';

const sha256 = (content) => crypto.createHash('sha256').update(content).digest('hex');

const VALID_TARGET_DIR = '/tmp/paperless-backup-2026';
const SECRET_MONGO_URI = 'mongodb://admin:super-secret-pass@mongo:27017/paperless';

function createMockFs(
  filesMap,
  { targetDir = VALID_TARGET_DIR, isDirectory = true, dirExists = true, entries } = {}
) {
  const resolvedTarget = path.resolve(targetDir);
  return {
    readFile: vi.fn(async (filePath) => {
      const normalized = path.resolve(filePath);
      if (!(normalized in filesMap)) {
        const err = new Error(`ENOENT: no such file or directory, open '${normalized}'`);
        err.code = 'ENOENT';
        throw err;
      }
      return filesMap[normalized];
    }),
    stat: vi.fn(async (dirPath) => {
      const normalized = path.resolve(dirPath);
      if (!dirExists && normalized === resolvedTarget) {
        const err = new Error(`ENOENT: no such file or directory, stat '${normalized}'`);
        err.code = 'ENOENT';
        throw err;
      }
      return {
        isDirectory: () => (normalized === resolvedTarget ? isDirectory : true)
      };
    }),
    readdir: vi.fn(async (dirPath) => {
      if (entries !== undefined) return entries;
      const normalized = path.resolve(dirPath);
      const prefix = `${normalized}${path.sep}`;
      const children = Object.keys(filesMap)
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length).split(path.sep)[0]);
      return [...new Set(children)];
    }),
    mkdtemp: vi.fn(async (prefix) => `${prefix}mock123`),
    chmod: vi.fn(async () => {}),
    rm: vi.fn(async () => {})
  };
}

function createValidFilesMap(targetDir = VALID_TARGET_DIR) {
  const mongoData = Buffer.from('mongo-dump-bytes');
  const objectData = Buffer.from('object-bytes');
  const manifest = {
    files: [
      { path: 'mongo/paperless/docs.bson', sha256: sha256(mongoData) },
      { path: 'objects/doc-1.pdf', sha256: sha256(objectData) }
    ]
  };
  const manifestRaw = JSON.stringify(manifest);
  const completionMarker = {
    backupId: path.basename(targetDir),
    completedAt: '2026-12-01T15:40:42.320Z',
    manifestSha256: sha256(manifestRaw)
  };
  return {
    [path.resolve(targetDir, 'manifest.json')]: manifestRaw,
    [path.resolve(targetDir, 'BACKUP_COMPLETE.json')]: JSON.stringify(completionMarker),
    [path.resolve(targetDir, 'mongo/paperless/docs.bson')]: mongoData,
    [path.resolve(targetDir, 'objects/doc-1.pdf')]: objectData
  };
}

const VALID_ARGV = [
  `--target-dir=${VALID_TARGET_DIR}`,
  '--confirm-restore=YES',
  `--target-mongo-uri=${SECRET_MONGO_URI}`,
  '--target-s3-bucket=paperless-restore-bucket'
];

const VALID_ENV = {
  MINIO_ALIAS: 'local'
};

describe('restoreTooling', () => {
  it('succeeds when manifest and targets are valid and runs verifyManifest before destructive commands', async () => {
    const fs = createMockFs(createValidFilesMap());
    const callOrder = [];
    const execCommand = vi.fn(async (cmd, args) => {
      callOrder.push({ cmd, args });
      return { stdout: '', stderr: '' };
    });

    const result = await runRestore({
      argv: VALID_ARGV,
      env: VALID_ENV,
      execCommand,
      fs
    });

    expect(result.exitCode).toBe(RESTORE_EXIT_CODES.SUCCESS);
    expect(result.verifiedFiles).toBe(2);
    expect(callOrder).toHaveLength(2);
    expect(callOrder[0].cmd).toBe('mongorestore');
    expect(callOrder[0].args).toContain('--drop');
    expect(callOrder[1].cmd).toBe('mc');
    expect(callOrder[1].args).toContain('mirror');
    expect(callOrder[1].args).toContain('--overwrite');
  });

  it('rejects missing or incorrect confirmation before any destructive operation', async () => {
    const execCommand = vi.fn();

    await expect(
      runRestore({
        argv: [
          `--target-dir=${VALID_TARGET_DIR}`,
          `--target-mongo-uri=${SECRET_MONGO_URI}`,
          '--target-s3-bucket=paperless-restore-bucket'
        ],
        env: VALID_ENV,
        execCommand,
        fs: createMockFs(createValidFilesMap())
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.CONFIRMATION_REQUIRED });

    await expect(
      runRestore({
        argv: [
          `--target-dir=${VALID_TARGET_DIR}`,
          '--confirm-restore=yes',
          `--target-mongo-uri=${SECRET_MONGO_URI}`,
          '--target-s3-bucket=paperless-restore-bucket'
        ],
        env: VALID_ENV,
        execCommand,
        fs: createMockFs(createValidFilesMap())
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.CONFIRMATION_REQUIRED });

    expect(execCommand).not.toHaveBeenCalled();
  });

  it('rejects missing or ambiguous explicit target Mongo/S3 flags', () => {
    expect(() =>
      validateRestoreArgs([`--target-dir=${VALID_TARGET_DIR}`, '--confirm-restore=YES'], {
        MINIO_ALIAS: 'local',
        MONGO_URI: SECRET_MONGO_URI,
        MINIO_BUCKET: 'legacy-bucket'
      })
    ).toThrowError(expect.objectContaining({ exitCode: RESTORE_EXIT_CODES.INVALID_ARGS }));

    expect(() =>
      validateRestoreArgs(
        [
          `--target-dir=${VALID_TARGET_DIR}`,
          '--confirm-restore=YES',
          `--target-mongo-uri=${SECRET_MONGO_URI}`,
          '--target-s3-bucket=bucket-a'
        ],
        {
          MINIO_ALIAS: 'local',
          RESTORE_TARGET_MINIO_BUCKET: 'bucket-b'
        }
      )
    ).toThrowError(expect.objectContaining({ exitCode: RESTORE_EXIT_CODES.INVALID_ARGS }));

    expect(() =>
      validateRestoreArgs(
        [
          `--target-dir=${VALID_TARGET_DIR}`,
          '--confirm-restore=YES',
          `--target-mongo-uri=${SECRET_MONGO_URI}`,
          '--target-s3-bucket=bucket-a'
        ],
        {
          MINIO_ALIAS: 'local',
          RESTORE_TARGET_MONGO_URI: 'mongodb://other:pass@mongo:27017/other'
        }
      )
    ).toThrowError(expect.objectContaining({ exitCode: RESTORE_EXIT_CODES.INVALID_ARGS }));
  });

  it('rejects missing manifest with MANIFEST_INVALID', async () => {
    const fs = createMockFs({});
    await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });

  it('rejects invalid manifest JSON with MANIFEST_INVALID', async () => {
    const fs = createMockFs({
      [path.resolve(VALID_TARGET_DIR, 'manifest.json')]: '{not-valid-json'
    });
    await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });

  it('rejects empty manifest.files with MANIFEST_INVALID', async () => {
    const fs = createMockFs({
      [path.resolve(VALID_TARGET_DIR, 'manifest.json')]: JSON.stringify({ files: [] })
    });
    await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });

  it('rejects path traversal in entry.path with MANIFEST_INVALID', async () => {
    const evilData = Buffer.from('evil');
    const fs = createMockFs({
      [path.resolve(VALID_TARGET_DIR, 'manifest.json')]: JSON.stringify({
        files: [
          { path: '../outside.txt', sha256: sha256(evilData) },
          { path: 'mongo/paperless/docs.bson', sha256: sha256(evilData) },
          { path: 'objects/doc-1.pdf', sha256: sha256(evilData) }
        ]
      })
    });
    await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });

  it('rejects manifest missing mongo/ or objects/ entries or missing artifact on disk', async () => {
    const mongoData = Buffer.from('mongo-dump-bytes');
    const onlyMongoFs = createMockFs({
      [path.resolve(VALID_TARGET_DIR, 'manifest.json')]: JSON.stringify({
        files: [{ path: 'mongo/paperless/docs.bson', sha256: sha256(mongoData) }]
      }),
      [path.resolve(VALID_TARGET_DIR, 'mongo/paperless/docs.bson')]: mongoData
    });
    await expect(verifyManifest(VALID_TARGET_DIR, onlyMongoFs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });

    const missingDiskFileFs = createMockFs({
      [path.resolve(VALID_TARGET_DIR, 'manifest.json')]: JSON.stringify({
        files: [
          { path: 'mongo/paperless/docs.bson', sha256: sha256(mongoData) },
          { path: 'objects/doc-1.pdf', sha256: sha256(mongoData) }
        ]
      }),
      [path.resolve(VALID_TARGET_DIR, 'mongo/paperless/docs.bson')]: mongoData
    });
    await expect(verifyManifest(VALID_TARGET_DIR, missingDiskFileFs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });

  it('rejects checksum mismatch with CHECKSUM_MISMATCH before running restore commands', async () => {
    const filesMap = createValidFilesMap();
    filesMap[path.resolve(VALID_TARGET_DIR, 'objects/doc-1.pdf')] = Buffer.from('tampered-bytes');
    const execCommand = vi.fn();

    await expect(
      runRestore({
        argv: VALID_ARGV,
        env: VALID_ENV,
        execCommand,
        fs: createMockFs(filesMap)
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.CHECKSUM_MISMATCH });

    expect(execCommand).not.toHaveBeenCalled();
  });

  it('wraps mongorestore failure with MONGORESTORE_FAILED and redacts secrets', async () => {
    const execCommand = vi.fn(async (cmd) => {
      if (cmd === 'mongorestore') {
        throw new Error(`mongorestore failed for ${SECRET_MONGO_URI}`);
      }
      return { stdout: '', stderr: '' };
    });

    await expect(
      runRestore({
        argv: VALID_ARGV,
        env: VALID_ENV,
        execCommand,
        fs: createMockFs(createValidFilesMap())
      })
    ).rejects.toSatisfy((err) => {
      expect(err.exitCode).toBe(RESTORE_EXIT_CODES.MONGORESTORE_FAILED);
      expect(err.message).not.toContain('super-secret-pass');
      expect(err.message).not.toContain(SECRET_MONGO_URI);
      return true;
    });
  });

  it('wraps mc mirror failure with MC_MIRROR_FAILED', async () => {
    const execCommand = vi.fn(async (cmd) => {
      if (cmd === 'mc') {
        throw new Error('mc mirror failed: connection refused');
      }
      return { stdout: '', stderr: '' };
    });

    const fs = createMockFs(createValidFilesMap());
    await expect(
      runRestore({
        argv: VALID_ARGV,
        env: VALID_ENV,
        execCommand,
        fs
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.MC_MIRROR_FAILED });

    expect(fs.rm).toHaveBeenCalledWith(expect.stringContaining('paperless-mc-'), {
      recursive: true,
      force: true
    });
  });

  it('supports BACKUP_DIR env fallback when --target-dir is omitted', () => {
    const config = validateRestoreArgs(
      [
        '--confirm-restore=YES',
        `--target-mongo-uri=${SECRET_MONGO_URI}`,
        '--target-s3-bucket=paperless-restore-bucket'
      ],
      {
        ...VALID_ENV,
        BACKUP_DIR: VALID_TARGET_DIR
      }
    );
    expect(config.targetDir).toBe(VALID_TARGET_DIR);
  });

  it('rejects missing, empty, non-directory, and invalid source paths before running commands', async () => {
    const execCommand = vi.fn();

    await expect(
      runRestore({
        argv: VALID_ARGV,
        env: VALID_ENV,
        execCommand,
        fs: createMockFs(createValidFilesMap(), { dirExists: false })
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.INVALID_ARGS });

    await expect(
      runRestore({
        argv: VALID_ARGV,
        env: VALID_ENV,
        execCommand,
        fs: createMockFs(createValidFilesMap(), { isDirectory: false })
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.INVALID_ARGS });

    await expect(
      runRestore({
        argv: VALID_ARGV,
        env: VALID_ENV,
        execCommand,
        fs: createMockFs(createValidFilesMap(), { entries: [] })
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.INVALID_ARGS });

    expect(() =>
      validateRestoreArgs(
        [
          '--target-dir=/tmp/bad\0path',
          '--confirm-restore=YES',
          `--target-mongo-uri=${SECRET_MONGO_URI}`,
          '--target-s3-bucket=paperless-restore-bucket'
        ],
        VALID_ENV
      )
    ).toThrowError(expect.objectContaining({ exitCode: RESTORE_EXIT_CODES.INVALID_ARGS }));

    expect(execCommand).not.toHaveBeenCalled();
  });

  it('rejects absolute, backslash traversal, and null-byte paths in manifest entries', async () => {
    const data = Buffer.from('data');
    for (const badPath of ['/etc/passwd', '..\\outside.txt', 'objects/doc\0.pdf']) {
      const fs = createMockFs({
        [path.resolve(VALID_TARGET_DIR, 'manifest.json')]: JSON.stringify({
          files: [
            { path: badPath, sha256: sha256(data) },
            { path: 'mongo/paperless/docs.bson', sha256: sha256(data) },
            { path: 'objects/doc-1.pdf', sha256: sha256(data) }
          ]
        })
      });
      await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
        exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
      });
    }
  });

  it('isolates mc config per invocation with 0700 permissions and cleans up', async () => {
    const fs = createMockFs(createValidFilesMap());
    const execCommand = vi.fn(async () => ({ stdout: '', stderr: '' }));

    await runRestore({
      argv: VALID_ARGV,
      env: VALID_ENV,
      execCommand,
      fs
    });

    expect(fs.mkdtemp).toHaveBeenCalledTimes(1);
    const mcConfigDir = await fs.mkdtemp.mock.results[0].value;
    expect(fs.chmod).toHaveBeenCalledWith(mcConfigDir, 0o700);
    expect(execCommand).toHaveBeenCalledWith(
      'mc',
      [
        '--config-dir',
        mcConfigDir,
        'mirror',
        '--overwrite',
        path.join(VALID_TARGET_DIR, 'objects'),
        'local/paperless-restore-bucket'
      ],
      expect.objectContaining({
        env: expect.objectContaining({ MC_CONFIG_DIR: mcConfigDir })
      })
    );
    expect(fs.rm).toHaveBeenCalledWith(mcConfigDir, { recursive: true, force: true });
  });

  it('rejects symlinked restore root before running commands', async () => {
    const fs = createMockFs(createValidFilesMap());
    const resolvedTarget = path.resolve(VALID_TARGET_DIR);
    fs.lstat = vi.fn(async (p) => ({
      isSymbolicLink: () => path.resolve(p) === resolvedTarget,
      isDirectory: () => true
    }));
    const execCommand = vi.fn();

    await expect(
      runRestore({
        argv: VALID_ARGV,
        env: VALID_ENV,
        execCommand,
        fs
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.INVALID_ARGS });

    expect(execCommand).not.toHaveBeenCalled();
  });

  it('rejects symlinked manifest.json with MANIFEST_INVALID', async () => {
    const fs = createMockFs(createValidFilesMap());
    const manifestPath = path.resolve(VALID_TARGET_DIR, 'manifest.json');
    fs.lstat = vi.fn(async (p) => ({
      isSymbolicLink: () => path.resolve(p) === manifestPath,
      isDirectory: () => path.resolve(p) !== manifestPath
    }));

    await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });

  it('rejects symlinked nested artifact with MANIFEST_INVALID', async () => {
    const fs = createMockFs(createValidFilesMap());
    const artifactPath = path.resolve(VALID_TARGET_DIR, 'objects/doc-1.pdf');
    fs.lstat = vi.fn(async (p) => ({
      isSymbolicLink: () => path.resolve(p) === artifactPath,
      isDirectory: () => path.resolve(p) !== artifactPath
    }));

    await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });

  it('rejects broken symlink in manifest entries with MANIFEST_INVALID', async () => {
    const fs = createMockFs(createValidFilesMap());
    const brokenPath = path.resolve(VALID_TARGET_DIR, 'objects/doc-1.pdf');
    fs.lstat = vi.fn(async (p) => ({
      isSymbolicLink: () => path.resolve(p) === brokenPath,
      isDirectory: () => false
    }));
    fs.realpath = vi.fn(async (p) => {
      if (path.resolve(p) === brokenPath) {
        const err = new Error(`ENOENT: no such file or directory, realpath '${brokenPath}'`);
        err.code = 'ENOENT';
        throw err;
      }
      return path.resolve(p);
    });

    await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });

  it('rejects parent-directory symlink redirection via realpath containment', async () => {
    const fs = createMockFs(createValidFilesMap());
    const redirectedArtifact = path.resolve(VALID_TARGET_DIR, 'objects/doc-1.pdf');
    fs.lstat = vi.fn(async () => ({
      isSymbolicLink: () => false,
      isDirectory: () => true
    }));
    fs.realpath = vi.fn(async (p) => {
      if (path.resolve(p) === redirectedArtifact) {
        return '/etc/passwd';
      }
      return path.resolve(p);
    });

    await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });

  it('maps source dump namespace to explicit target database with --nsFrom and --nsTo', async () => {
    const usersBuf = Buffer.from('users-bson');
    const formsBuf = Buffer.from('forms-bson');
    const responsesBuf = Buffer.from('responses-bson');
    const objBuf = Buffer.from('obj-bytes');
    const manifest = {
      files: [
        { path: 'mongo/paperless_staging/users.bson', sha256: sha256(usersBuf) },
        { path: 'mongo/paperless_staging/forms.bson', sha256: sha256(formsBuf) },
        { path: 'mongo/paperless_staging/responses.bson', sha256: sha256(responsesBuf) },
        { path: 'objects/m34-synthetic-upload.txt', sha256: sha256(objBuf) }
      ]
    };
    const manifestRaw = JSON.stringify(manifest);
    const fs = createMockFs({
      [path.join(VALID_TARGET_DIR, 'manifest.json')]: manifestRaw,
      [path.join(VALID_TARGET_DIR, 'BACKUP_COMPLETE.json')]: JSON.stringify({
        backupId: path.basename(VALID_TARGET_DIR),
        completedAt: '2026-12-01T15:40:42.320Z',
        manifestSha256: sha256(manifestRaw)
      }),
      [path.join(VALID_TARGET_DIR, 'mongo/paperless_staging/users.bson')]: usersBuf,
      [path.join(VALID_TARGET_DIR, 'mongo/paperless_staging/forms.bson')]: formsBuf,
      [path.join(VALID_TARGET_DIR, 'mongo/paperless_staging/responses.bson')]: responsesBuf,
      [path.join(VALID_TARGET_DIR, 'objects/m34-synthetic-upload.txt')]: objBuf
    });
    const execCommand = vi.fn().mockResolvedValue({ stdout: '', stderr: '' });

    await runRestore({
      argv: [
        '--confirm-restore=YES',
        `--target-dir=${VALID_TARGET_DIR}`,
        '--target-mongo-uri=mongodb://mongo:27017/paperless_staging_restore',
        '--target-s3-bucket=paperless-staging-restore'
      ],
      env: VALID_ENV,
      execCommand,
      fs
    });

    expect(execCommand).toHaveBeenCalledWith('mongorestore', [
      '--drop',
      '--uri=mongodb://mongo:27017',
      '--nsInclude=paperless_staging.*',
      '--nsFrom=paperless_staging.*',
      '--nsTo=paperless_staging_restore.*',
      path.join(VALID_TARGET_DIR, 'mongo')
    ]);
  });

  it('rejects zero-document restore false-positive with MONGORESTORE_FAILED', async () => {
    const fs = createMockFs(createValidFilesMap());
    const execCommand = vi.fn().mockResolvedValue({
      stdout: '',
      stderr: '0 document(s) restored successfully. 0 document(s) failed to restore.'
    });

    await expect(
      runRestore({ argv: VALID_ARGV, env: VALID_ENV, execCommand, fs })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.MONGORESTORE_FAILED });
    expect(execCommand).toHaveBeenCalledTimes(1);
  });

  it('restores real mongodump into isolated target DB while preserving source DB and unrelated collections', async () => {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const { MongoClient, ObjectId } = await import('mongodb');
    const { execFile } = await import('child_process');
    const { promisify } = await import('util');
    const fsReal = await import('fs/promises');
    const os = await import('os');
    const execFileAsync = promisify(execFile);

    const mongod = await MongoMemoryServer.create();
    const baseUri = mongod.getUri().replace(/\/$/, '');
    const client = new MongoClient(baseUri);
    const tmpRoot = await fsReal.mkdtemp(path.join(os.tmpdir(), 'paperless-real-restore-'));

    try {
      await client.connect();
      const srcDb = client.db('paperless_staging');
      const dstDb = client.db('paperless_staging_restore');

      const userId = new ObjectId('6b0ee80c582513832ed7a6ef');
      const formId = new ObjectId('6b0ee81cdcae87326986caa1');
      const responseId = new ObjectId('6b0ee82cc56cf32625fd6269');

      await srcDb.collection('users').insertOne({ _id: userId, email: 'm36@example.invalid' });
      await srcDb
        .collection('forms')
        .insertOne({ _id: formId, ownerId: userId, title: 'M36 Form' });
      await srcDb.collection('responses').insertOne({
        _id: responseId,
        formId,
        answers: [{ value: 'm34-synthetic-upload.txt' }]
      });
      await dstDb.createCollection('__restore_target_probe__');

      const mongoOut = path.join(tmpRoot, 'mongo');
      const objectsOut = path.join(tmpRoot, 'objects');
      await fsReal.mkdir(mongoOut, { recursive: true });
      await fsReal.mkdir(objectsOut, { recursive: true });

      await execFileAsync('mongodump', [`--uri=${baseUri}/paperless_staging`, `--out=${mongoOut}`]);
      const objBuf = Buffer.from('M36-SYNTHETIC-PAYLOAD\n');
      await fsReal.writeFile(path.join(objectsOut, 'm34-synthetic-upload.txt'), objBuf);

      const files = [];
      const walk = async (dir, prefix) => {
        for (const entry of await fsReal.readdir(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          const rel = `${prefix}/${entry.name}`;
          if (entry.isDirectory()) {
            await walk(full, rel);
          } else {
            const data = await fsReal.readFile(full);
            files.push({ path: rel, sha256: sha256(data) });
          }
        }
      };
      await walk(mongoOut, 'mongo');
      await walk(objectsOut, 'objects');
      const manifestRaw = JSON.stringify({ files });
      await fsReal.writeFile(path.join(tmpRoot, 'manifest.json'), manifestRaw);
      await fsReal.writeFile(
        path.join(tmpRoot, 'BACKUP_COMPLETE.json'),
        JSON.stringify({
          backupId: path.basename(tmpRoot),
          completedAt: new Date().toISOString(),
          manifestSha256: sha256(manifestRaw)
        })
      );

      const execWithRealMongorestore = async (cmd, args, opts) => {
        if (cmd === 'mongorestore') {
          return execFileAsync('mongorestore', args, opts);
        }
        return { stdout: '', stderr: '' };
      };

      const res = await runRestore({
        argv: [
          '--confirm-restore=YES',
          `--target-dir=${tmpRoot}`,
          `--target-mongo-uri=${baseUri}/paperless_staging_restore`,
          '--target-s3-bucket=paperless-staging-restore'
        ],
        env: VALID_ENV,
        execCommand: execWithRealMongorestore
      });

      expect(res.exitCode).toBe(RESTORE_EXIT_CODES.SUCCESS);
      expect(await dstDb.collection('users').countDocuments()).toBe(1);
      expect(await dstDb.collection('forms').countDocuments()).toBe(1);
      expect(await dstDb.collection('responses').countDocuments()).toBe(1);
      const restoredForm = await dstDb.collection('forms').findOne({ _id: formId });
      expect(String(restoredForm.ownerId)).toBe(String(userId));
      const cols = await dstDb.listCollections().toArray();
      expect(cols.map((c) => c.name)).toContain('__restore_target_probe__');
      expect(await srcDb.collection('users').countDocuments()).toBe(1);
    } finally {
      await client.close();
      await mongod.stop();
      await fsReal.rm(tmpRoot, { recursive: true, force: true });
    }
  }, 30000);

  it('rejects malformed dump layout missing database namespace directory', async () => {
    const mongoBuf = Buffer.from('bson');
    const objBuf = Buffer.from('obj');
    const fs = createMockFs({
      [path.join(VALID_TARGET_DIR, 'manifest.json')]: JSON.stringify({
        files: [
          { path: 'mongo/forms.bson', sha256: sha256(mongoBuf) },
          { path: 'objects/doc.txt', sha256: sha256(objBuf) }
        ]
      }),
      [path.join(VALID_TARGET_DIR, 'mongo/forms.bson')]: mongoBuf,
      [path.join(VALID_TARGET_DIR, 'objects/doc.txt')]: objBuf
    });
    const execCommand = vi.fn();

    await expect(
      runRestore({ argv: VALID_ARGV, env: VALID_ENV, execCommand, fs })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID });
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('rejects ambiguous multiple source database namespaces in dump', async () => {
    const b1 = Buffer.from('b1');
    const b2 = Buffer.from('b2');
    const obj = Buffer.from('obj');
    const fs = createMockFs({
      [path.join(VALID_TARGET_DIR, 'manifest.json')]: JSON.stringify({
        files: [
          { path: 'mongo/db_one/users.bson', sha256: sha256(b1) },
          { path: 'mongo/db_two/forms.bson', sha256: sha256(b2) },
          { path: 'objects/doc.txt', sha256: sha256(obj) }
        ]
      }),
      [path.join(VALID_TARGET_DIR, 'mongo/db_one/users.bson')]: b1,
      [path.join(VALID_TARGET_DIR, 'mongo/db_two/forms.bson')]: b2,
      [path.join(VALID_TARGET_DIR, 'objects/doc.txt')]: obj
    });
    const execCommand = vi.fn();

    await expect(
      runRestore({ argv: VALID_ARGV, env: VALID_ENV, execCommand, fs })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID });
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('rejects missing or invalid target database name in MongoDB URI', async () => {
    const fs = createMockFs(createValidFilesMap());
    const execCommand = vi.fn();

    await expect(
      runRestore({
        argv: [
          '--confirm-restore=YES',
          `--target-dir=${VALID_TARGET_DIR}`,
          '--target-mongo-uri=mongodb://mongo:27017/',
          '--target-s3-bucket=paperless-staging-restore'
        ],
        env: VALID_ENV,
        execCommand,
        fs
      })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.INVALID_ARGS });
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('rejects missing BACKUP_COMPLETE.json with MANIFEST_INVALID before running commands', async () => {
    const filesMap = createValidFilesMap();
    delete filesMap[path.resolve(VALID_TARGET_DIR, 'BACKUP_COMPLETE.json')];
    const fs = createMockFs(filesMap);
    const execCommand = vi.fn();

    await expect(
      runRestore({ argv: VALID_ARGV, env: VALID_ENV, execCommand, fs })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID });
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('rejects malformed BACKUP_COMPLETE.json and missing/invalid manifestSha256', async () => {
    for (const badContent of [
      '{not-json',
      JSON.stringify({ backupId: 'b1', completedAt: '2026-12-01T00:00:00Z' }),
      JSON.stringify({
        backupId: '',
        completedAt: '2026-12-01T00:00:00Z',
        manifestSha256: 'a'.repeat(64)
      }),
      JSON.stringify({
        backupId: 'b1',
        completedAt: '2026-12-01T00:00:00Z',
        manifestSha256: 'not-hex'
      })
    ]) {
      const filesMap = createValidFilesMap();
      filesMap[path.resolve(VALID_TARGET_DIR, 'BACKUP_COMPLETE.json')] = badContent;
      const fs = createMockFs(filesMap);
      const execCommand = vi.fn();

      await expect(
        runRestore({ argv: VALID_ARGV, env: VALID_ENV, execCommand, fs })
      ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID });
      expect(execCommand).not.toHaveBeenCalled();
    }
  });

  it('rejects manifestSha256 mismatch when manifest.json is modified after completion', async () => {
    const filesMap = createValidFilesMap();
    filesMap[path.resolve(VALID_TARGET_DIR, 'BACKUP_COMPLETE.json')] = JSON.stringify({
      backupId: path.basename(VALID_TARGET_DIR),
      completedAt: '2026-12-01T15:40:42.320Z',
      manifestSha256: '0'.repeat(64)
    });
    const fs = createMockFs(filesMap);
    const execCommand = vi.fn();

    await expect(
      runRestore({ argv: VALID_ARGV, env: VALID_ENV, execCommand, fs })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.CHECKSUM_MISMATCH });
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('rejects symlinked BACKUP_COMPLETE.json with MANIFEST_INVALID', async () => {
    const fs = createMockFs(createValidFilesMap());
    const completePath = path.resolve(VALID_TARGET_DIR, 'BACKUP_COMPLETE.json');
    fs.lstat = vi.fn(async (p) => ({
      isSymbolicLink: () => path.resolve(p) === completePath,
      isDirectory: () => path.resolve(p) !== completePath
    }));
    const execCommand = vi.fn();

    await expect(
      runRestore({ argv: VALID_ARGV, env: VALID_ENV, execCommand, fs })
    ).rejects.toMatchObject({ exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID });
    expect(execCommand).not.toHaveBeenCalled();
  });

  it('accepts a valid empty-bucket backup manifest with matching emptyInventorySha256', async () => {
    const mongoBuf = Buffer.from('mongo-bson');
    const mongoSha = crypto.createHash('sha256').update(mongoBuf).digest('hex');
    const emptySha = crypto
      .createHash('sha256')
      .update(JSON.stringify({ bucket: 'paperless-staging', objectCount: 0, totalBytes: 0 }))
      .digest('hex');
    const manifestObj = {
      version: 1,
      createdAt: '2026-12-05T10:00:00.000Z',
      files: [{ path: 'mongo/paperless/users.bson', sha256: mongoSha, size: mongoBuf.length }],
      artifacts: {
        objects: {
          bucket: 'paperless-staging',
          dirPresent: true,
          empty: true,
          objectCount: 0,
          totalBytes: 0,
          emptyInventorySha256: emptySha
        }
      }
    };
    const manifestRaw = JSON.stringify(manifestObj, null, 2);
    const manifestSha = crypto.createHash('sha256').update(manifestRaw).digest('hex');
    const completeRaw = JSON.stringify({
      backupId: 'empty-bucket-backup',
      completedAt: '2026-12-05T10:00:01.000Z',
      manifestSha256: manifestSha
    });

    const fs = createMockFs({
      [path.resolve(VALID_TARGET_DIR, 'manifest.json')]: manifestRaw,
      [path.resolve(VALID_TARGET_DIR, 'BACKUP_COMPLETE.json')]: completeRaw,
      [path.resolve(VALID_TARGET_DIR, 'mongo/paperless/users.bson')]: mongoBuf
    });

    const verified = await verifyManifest(VALID_TARGET_DIR, fs);
    expect(verified.artifacts.objects.empty).toBe(true);
  });

  it('rejects an empty-bucket manifest with tampered emptyInventorySha256', async () => {
    const mongoBuf = Buffer.from('mongo-bson');
    const mongoSha = crypto.createHash('sha256').update(mongoBuf).digest('hex');
    const manifestObj = {
      version: 1,
      createdAt: '2026-12-05T10:00:00.000Z',
      files: [{ path: 'mongo/paperless/users.bson', sha256: mongoSha, size: mongoBuf.length }],
      artifacts: {
        objects: {
          bucket: 'paperless-staging',
          dirPresent: true,
          empty: true,
          objectCount: 0,
          totalBytes: 0,
          emptyInventorySha256: '0'.repeat(64)
        }
      }
    };
    const manifestRaw = JSON.stringify(manifestObj, null, 2);
    const manifestSha = crypto.createHash('sha256').update(manifestRaw).digest('hex');
    const completeRaw = JSON.stringify({
      backupId: 'empty-bucket-backup',
      completedAt: '2026-12-05T10:00:01.000Z',
      manifestSha256: manifestSha
    });

    const fs = createMockFs({
      [path.resolve(VALID_TARGET_DIR, 'manifest.json')]: manifestRaw,
      [path.resolve(VALID_TARGET_DIR, 'BACKUP_COMPLETE.json')]: completeRaw,
      [path.resolve(VALID_TARGET_DIR, 'mongo/paperless/users.bson')]: mongoBuf
    });

    await expect(verifyManifest(VALID_TARGET_DIR, fs)).rejects.toMatchObject({
      exitCode: RESTORE_EXIT_CODES.MANIFEST_INVALID
    });
  });
});
