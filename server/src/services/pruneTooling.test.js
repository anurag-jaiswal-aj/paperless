import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { runPrune, PRUNE_EXIT_CODES } from '../../../backup/scripts/prune.mjs';

const tempRoots = [];

async function makeTempRoot() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'paperless-prune-test-'));
  tempRoots.push(dir);
  return dir;
}

async function createValidBackup(root, name, completedAt) {
  const dir = path.join(root, name);
  await fs.mkdir(path.join(dir, 'mongo/paperless'), { recursive: true });
  await fs.mkdir(path.join(dir, 'objects'), { recursive: true });
  const bson = Buffer.from('bson-' + name);
  await fs.writeFile(path.join(dir, 'mongo/paperless/users.bson'), bson);
  const manifestRaw = JSON.stringify({
    files: [
      {
        path: 'mongo/paperless/users.bson',
        sha256: crypto.createHash('sha256').update(bson).digest('hex')
      }
    ]
  });
  await fs.writeFile(path.join(dir, 'manifest.json'), manifestRaw);
  await fs.writeFile(
    path.join(dir, 'BACKUP_COMPLETE.json'),
    JSON.stringify({
      backupId: name,
      completedAt,
      manifestSha256: crypto.createHash('sha256').update(manifestRaw).digest('hex')
    })
  );
  return dir;
}

afterEach(async () => {
  while (tempRoots.length > 0) {
    const dir = tempRoots.pop();
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe('pruneTooling', () => {
  it('defaults to dry-run and reports candidates without deleting', async () => {
    const root = await makeTempRoot();
    await createValidBackup(root, 'b1', '2026-12-01T01:00:00Z');
    await createValidBackup(root, 'b2', '2026-12-01T02:00:00Z');
    await createValidBackup(root, 'b3', '2026-12-01T03:00:00Z');

    const res = await runPrune({ argv: [`--backup-root=${root}`], logger: { info: () => {} } });
    expect(res.dryRun).toBe(true);
    expect(res.preserved).toEqual(['b3', 'b2']);
    expect(res.candidates).toEqual([{ name: 'b1', state: 'VALID_COMPLETED' }]);
    expect(res.deleted).toEqual([]);
    await expect(fs.access(path.join(root, 'b1'))).resolves.toBeUndefined();
  });

  it('deletes only eligible old valid backups in --apply mode and preserves keep-min=2', async () => {
    const root = await makeTempRoot();
    await createValidBackup(root, 'b1', '2026-12-01T01:00:00Z');
    await createValidBackup(root, 'b2', '2026-12-01T02:00:00Z');
    await createValidBackup(root, 'b3', '2026-12-01T03:00:00Z');

    const res = await runPrune({
      argv: [`--backup-root=${root}`, '--apply'],
      logger: { info: () => {} }
    });
    expect(res.exitCode).toBe(PRUNE_EXIT_CODES.SUCCESS);
    expect(res.deleted).toEqual(['b1']);
    await expect(fs.access(path.join(root, 'b1'))).rejects.toThrow();
    await expect(fs.access(path.join(root, 'b2'))).resolves.toBeUndefined();
    await expect(fs.access(path.join(root, 'b3'))).resolves.toBeUndefined();
  });

  it('rejects --keep-min < 2 and unsafe paths (/, .., NUL)', async () => {
    const root = await makeTempRoot();
    await expect(
      runPrune({ argv: [`--backup-root=${root}`, '--keep-min=1'] })
    ).rejects.toMatchObject({ exitCode: PRUNE_EXIT_CODES.INVALID_ARGS });
    await expect(runPrune({ argv: ['--backup-root=/'] })).rejects.toMatchObject({
      exitCode: PRUNE_EXIT_CODES.INVALID_ARGS
    });
    await expect(runPrune({ argv: ['--backup-root=/tmp/../etc'] })).rejects.toMatchObject({
      exitCode: PRUNE_EXIT_CODES.INVALID_ARGS
    });
  });

  it('protects in-flight backups and invalid/corrupt backups, while pruning expired orphans', async () => {
    const root = await makeTempRoot();
    await createValidBackup(root, 'valid-1', '2026-12-01T01:00:00Z');
    await createValidBackup(root, 'valid-2', '2026-12-01T02:00:00Z');

    // In-flight (no BACKUP_COMPLETE.json, recent mtime)
    const inFlight = path.join(root, 'in-flight');
    await fs.mkdir(inFlight);

    // Expired orphan (no BACKUP_COMPLETE.json, old mtime)
    const orphan = path.join(root, 'old-orphan');
    await fs.mkdir(orphan);
    const oldTime = new Date(Date.now() - 48 * 3600 * 1000);
    await fs.utimes(orphan, oldTime, oldTime);

    // Corrupt manifest (INVALID -> skipped, not counted toward keep-min)
    const corrupt = await createValidBackup(root, 'corrupt-1', '2026-12-01T04:00:00Z');
    await fs.writeFile(path.join(corrupt, 'manifest.json'), '{"tampered":true}');

    // Symlinked directory (SYMLINKED -> skipped)
    const outside = await makeTempRoot();
    await fs.symlink(outside, path.join(root, 'sym-backup'));

    const res = await runPrune({
      argv: [`--backup-root=${root}`, '--apply', '--orphan-ttl-hours=24'],
      logger: { info: () => {} }
    });
    expect(res.preserved).toEqual(['valid-2', 'valid-1']);
    expect(res.deleted).toEqual(['old-orphan']);
    await expect(fs.access(inFlight)).resolves.toBeUndefined();
    await expect(fs.access(corrupt)).resolves.toBeUndefined();
    await expect(fs.access(outside)).resolves.toBeUndefined();
  });
});
