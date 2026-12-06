import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import crypto from 'crypto';
import StorageJournal, {
  STORAGE_JOURNAL_STATUS,
  STORAGE_OPERATION_TYPE
} from '../models/storageJournal.js';
import {
  StorageReconciliationService,
  RECONCILIATION_RETRY_POLICY,
  computeBackoffDelayMs
} from './storageReconciliationService.js';

describe('M17 — StorageJournal TTL, Bounded Reconciliation & Observability', () => {
  let replSet;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri());
  }, 60000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  beforeEach(async () => {
    await StorageJournal.deleteMany({});
  });

  describe('computeBackoffDelayMs', () => {
    it('computes deterministic exponential backoff and clamps to maxDelayMs', () => {
      expect(computeBackoffDelayMs(1, { baseDelayMs: 5000, maxDelayMs: 300000 })).toBe(5000);
      expect(computeBackoffDelayMs(2, { baseDelayMs: 5000, maxDelayMs: 300000 })).toBe(10000);
      expect(computeBackoffDelayMs(3, { baseDelayMs: 5000, maxDelayMs: 300000 })).toBe(20000);
      expect(computeBackoffDelayMs(10, { baseDelayMs: 5000, maxDelayMs: 300000 })).toBe(300000);
      expect(computeBackoffDelayMs(0, { baseDelayMs: 5000, maxDelayMs: 300000 })).toBe(5000);
      expect(computeBackoffDelayMs(-5, { baseDelayMs: 5000, maxDelayMs: 300000 })).toBe(5000);
      expect(computeBackoffDelayMs(999, { baseDelayMs: 5000, maxDelayMs: 300000 })).toBe(300000);
    });
  });

  describe('TTL & confirmation semantics', () => {
    it('assigns vacuumAt on reconciled DELETE_OBJECT (404 and post-delete) but not on PUT_OBJECT', async () => {
      const fixedNow = new Date('2026-12-01T12:00:00.000Z');
      const expectedVacuum = new Date(
        fixedNow.getTime() + RECONCILIATION_RETRY_POLICY.DELETE_VACUUM_RETENTION_MS
      );

      const op404Id = crypto.randomUUID();
      await StorageJournal.create({
        operationId: op404Id,
        type: STORAGE_OPERATION_TYPE.DELETE_OBJECT,
        bucket: 'paperless',
        destinationKey: 'forms/f1/missing.pdf',
        status: STORAGE_JOURNAL_STATUS.PENDING
      });

      const opDeleteId = crypto.randomUUID();
      await StorageJournal.create({
        operationId: opDeleteId,
        type: STORAGE_OPERATION_TYPE.DELETE_OBJECT,
        bucket: 'paperless',
        destinationKey: 'forms/f1/orphan.pdf',
        status: STORAGE_JOURNAL_STATUS.AMBIGUOUS
      });

      const opPutId = crypto.randomUUID();
      await StorageJournal.create({
        operationId: opPutId,
        type: STORAGE_OPERATION_TYPE.PUT_OBJECT,
        bucket: 'paperless',
        destinationKey: 'forms/f1/live.pdf',
        status: STORAGE_JOURNAL_STATUS.DISPATCHED
      });

      const mockAdapter = {
        headObject: vi.fn(async (key) => {
          if (key === 'forms/f1/missing.pdf') {
            const err = new Error('NotFound');
            err.name = 'NotFound';
            throw err;
          }
          return { ETag: '"abc"', ContentLength: 123 };
        }),
        deleteFile: vi.fn(async () => {})
      };

      const service = new StorageReconciliationService({
        storageAdapter: mockAdapter,
        workerId: 'worker-m17',
        probeDelayMs: 0
      });
      const workerContext = {
        workerId: 'worker-m17',
        isLeaseValid: () => true,
        localMonotonicDeadlineMs: performance.now() + 30000
      };

      const res404 = await service.reconcileRecord(
        { operationId: op404Id },
        { workerContext, now: fixedNow }
      );
      expect(res404.action).toBe('CONFIRMED');
      const doc404 = await StorageJournal.findOne({ operationId: op404Id }).lean();
      expect(doc404.status).toBe(STORAGE_JOURNAL_STATUS.CONFIRMED);
      expect(new Date(doc404.vacuumAt).toISOString()).toBe(expectedVacuum.toISOString());

      const resDel = await service.reconcileRecord(
        { operationId: opDeleteId },
        { workerContext, now: fixedNow }
      );
      expect(resDel.action).toBe('CONFIRMED');
      const docDel = await StorageJournal.findOne({ operationId: opDeleteId }).lean();
      expect(docDel.status).toBe(STORAGE_JOURNAL_STATUS.CONFIRMED);
      expect(new Date(docDel.vacuumAt).toISOString()).toBe(expectedVacuum.toISOString());

      // PUT_OBJECT confirmOperation without vacuumAt leaves vacuumAt null
      const putConf = await StorageJournal.confirmOperation(opPutId, 0);
      expect(putConf.status).toBe(STORAGE_JOURNAL_STATUS.CONFIRMED);
      expect(putConf.vacuumAt).toBeNull();
    });
  });

  describe('Bounded retry & DEAD_LETTER exhaustion', () => {
    it('sets exponential quarantinedUntil on failure and transitions to DEAD_LETTER at maxPasses', async () => {
      const fixedNow = new Date('2026-12-01T12:00:00.000Z');
      const opId = crypto.randomUUID();
      await StorageJournal.create({
        operationId: opId,
        type: STORAGE_OPERATION_TYPE.DELETE_OBJECT,
        bucket: 'paperless',
        destinationKey: 'forms/f1/failing.pdf',
        status: STORAGE_JOURNAL_STATUS.AMBIGUOUS,
        reconciliationPasses: 0
      });

      const mockAdapter = {
        headObject: vi.fn(async () => {
          throw new Error('S3 network timeout');
        }),
        deleteFile: vi.fn(async () => {})
      };

      const service = new StorageReconciliationService({
        storageAdapter: mockAdapter,
        workerId: 'worker-m17',
        probeDelayMs: 0
      });
      const workerContext = {
        workerId: 'worker-m17',
        isLeaseValid: () => true,
        localMonotonicDeadlineMs: performance.now() + 30000
      };

      // Pass 1: fails -> AMBIGUOUS with 5000ms quarantine
      const res1 = await service.reconcileRecord(
        { operationId: opId },
        { workerContext, now: fixedNow, maxReconciliationPasses: 2, baseDelayMs: 5000 }
      );
      expect(res1.action).toBe('ERROR');
      const after1 = await StorageJournal.findOne({ operationId: opId }).lean();
      expect(after1.status).toBe(STORAGE_JOURNAL_STATUS.AMBIGUOUS);
      expect(after1.reconciliationPasses).toBe(1);
      expect(after1.vacuumAt).toBeNull();
      expect(new Date(after1.quarantinedUntil).getTime()).toBe(fixedNow.getTime() + 5000);

      // Clear quarantine to simulate time passing -> Pass 2 hits maxReconciliationPasses=2 -> DEAD_LETTER
      await StorageJournal.updateOne({ operationId: opId }, { $set: { quarantinedUntil: null } });
      const res2 = await service.reconcileRecord(
        { operationId: opId },
        { workerContext, now: fixedNow, maxReconciliationPasses: 2, baseDelayMs: 5000 }
      );
      expect(res2.action).toBe('DEAD_LETTERED');
      const after2 = await StorageJournal.findOne({ operationId: opId }).lean();
      expect(after2.status).toBe(STORAGE_JOURNAL_STATUS.DEAD_LETTER);
      expect(after2.vacuumAt).toBeNull();
      expect(after2.quarantinedUntil).toBeNull();
      expect(after2.lockedUntil).toBeNull();
      expect(after2.errorDetails).toContain('S3 network timeout');

      // DEAD_LETTER is not claimed on subsequent reconcileBatch
      const batchRes = await service.reconcileBatch({ workerContext });
      expect(batchRes.processedCount).toBe(0);
    });
  });

  describe('getStorageJournalStatusSnapshot', () => {
    it('returns bounded counts without exposing raw storage keys or errorDetails', async () => {
      await StorageJournal.create([
        {
          operationId: crypto.randomUUID(),
          type: STORAGE_OPERATION_TYPE.DELETE_OBJECT,
          bucket: 'paperless',
          destinationKey: 'forms/secret/key1.pdf',
          status: STORAGE_JOURNAL_STATUS.PENDING
        },
        {
          operationId: crypto.randomUUID(),
          type: STORAGE_OPERATION_TYPE.DELETE_OBJECT,
          bucket: 'paperless',
          destinationKey: 'forms/secret/key2.pdf',
          status: STORAGE_JOURNAL_STATUS.DEAD_LETTER,
          errorDetails: 'Sensitive internal error'
        }
      ]);

      const service = new StorageReconciliationService();
      const snapshot = await service.getStorageJournalStatusSnapshot();
      expect(snapshot.ok).toBe(true);
      expect(snapshot.countsByStatus[STORAGE_JOURNAL_STATUS.PENDING]).toBe(1);
      expect(snapshot.deadLetterCount).toBe(1);
      const serialized = JSON.stringify(snapshot);
      expect(serialized).not.toContain('forms/secret/key1.pdf');
      expect(serialized).not.toContain('Sensitive internal error');
    });

    it('degrades gracefully when aggregate fails', async () => {
      const spy = vi.spyOn(StorageJournal, 'aggregate').mockRejectedValueOnce(new Error('DB down'));
      const service = new StorageReconciliationService();
      const snapshot = await service.getStorageJournalStatusSnapshot();
      expect(snapshot.ok).toBe(false);
      expect(snapshot.error).toBe('SNAPSHOT_UNAVAILABLE');
      spy.mockRestore();
    });
  });

  describe('M17.1 Worker Lock, Crash Recovery & Remote-Delete Idempotency', () => {
    it('prevents concurrent claims, recovers stale locks, and rejects stale-epoch confirmation', async () => {
      const opId = crypto.randomUUID();
      await StorageJournal.create({
        operationId: opId,
        type: STORAGE_OPERATION_TYPE.DELETE_OBJECT,
        bucket: 'paperless',
        destinationKey: 'forms/f1/lock-test.pdf',
        status: STORAGE_JOURNAL_STATUS.PENDING
      });

      const [claim1, claim2] = await Promise.all([
        StorageJournal.claimForReconciliation(opId, 'worker-1', { leaseDurationMs: 15000 }),
        StorageJournal.claimForReconciliation(opId, 'worker-2', { leaseDurationMs: 15000 })
      ]);
      const winner = claim1 || claim2;
      const loser = claim1 ? claim2 : claim1;
      expect(winner).toBeTruthy();
      expect(loser).toBeNull();

      // Simulate worker-1 lock expiring
      await StorageJournal.updateOne(
        { operationId: opId },
        { $set: { lockedUntil: new Date(Date.now() - 1000) } }
      );

      const reclaimed = await StorageJournal.claimForReconciliation(opId, 'worker-2', {
        leaseDurationMs: 15000
      });
      expect(reclaimed).toBeTruthy();
      expect(reclaimed.lockedBy).toBe('worker-2');
      expect(reclaimed.epoch).toBe(winner.epoch + 1);

      // Stale worker-1 cannot confirm with old epoch
      const staleConf = await StorageJournal.confirmOperation(opId, winner.epoch, {
        lockedBy: winner.lockedBy
      });
      expect(staleConf).toBeNull();
    });

    it('recovers from process interruption after remote delete and skips terminal records', async () => {
      const fixedNow = new Date('2026-12-01T12:00:00.000Z');
      const opId = crypto.randomUUID();
      await StorageJournal.create({
        operationId: opId,
        type: STORAGE_OPERATION_TYPE.DELETE_OBJECT,
        bucket: 'paperless',
        destinationKey: 'forms/f1/interrupted.pdf',
        status: STORAGE_JOURNAL_STATUS.AMBIGUOUS
      });

      let remoteDeleted = false;
      const mockAdapter = {
        headObject: vi.fn(async () => {
          if (remoteDeleted) {
            const err = new Error('NotFound');
            err.name = 'NotFound';
            throw err;
          }
          return { ETag: '"123"', ContentLength: 100 };
        }),
        deleteFile: vi.fn(async () => {
          remoteDeleted = true;
        })
      };

      const service = new StorageReconciliationService({
        storageAdapter: mockAdapter,
        workerId: 'worker-m17-1',
        probeDelayMs: 0
      });
      const workerContext = {
        workerId: 'worker-m17-1',
        isLeaseValid: () => true,
        localMonotonicDeadlineMs: performance.now() + 30000
      };

      // Simulate DB confirmation failure after remote delete succeeded
      const confirmSpy = vi
        .spyOn(StorageJournal, 'confirmOperation')
        .mockRejectedValueOnce(new Error('DB connection lost before confirm'));

      const interruptedRes = await service.reconcileRecord(
        { operationId: opId },
        { workerContext, now: fixedNow }
      );
      expect(interruptedRes.action).toBe('ERROR');
      expect(remoteDeleted).toBe(true);
      confirmSpy.mockRestore();

      // Clear quarantine and run recovery pass -> sees 404 -> CONFIRMED with vacuumAt
      await StorageJournal.updateOne({ operationId: opId }, { $set: { quarantinedUntil: null } });
      const recoveredRes = await service.reconcileRecord(
        { operationId: opId },
        { workerContext, now: fixedNow }
      );
      expect(recoveredRes.action).toBe('CONFIRMED');
      const finalDoc = await StorageJournal.findOne({ operationId: opId }).lean();
      expect(finalDoc.status).toBe(STORAGE_JOURNAL_STATUS.CONFIRMED);
      expect(finalDoc.vacuumAt).toBeTruthy();

      // Repeated reconciliation of terminal CONFIRMED record is skipped
      const repeatRes = await service.reconcileRecord(
        { operationId: opId },
        { workerContext, now: fixedNow }
      );
      expect(repeatRes.action).toBe('SKIPPED_NOT_CLAIMED');
    });

    it('enforces maxReconciliationPasses -> DEAD_LETTER on reconcileUploadOrCopy DELETE_FAILED_REQUARANTINED', async () => {
      const fixedNow = new Date('2026-12-01T12:00:00.000Z');
      const opId = crypto.randomUUID();
      await StorageJournal.create({
        operationId: opId,
        type: STORAGE_OPERATION_TYPE.PUT_OBJECT,
        bucket: 'paperless',
        destinationKey: 'forms/f1/orphan-fail.pdf',
        status: STORAGE_JOURNAL_STATUS.AMBIGUOUS,
        reconciliationPasses: 0
      });

      const mockAdapter = {
        headObject: vi.fn(async () => ({ ETag: '"etag1"', ContentLength: 50 })),
        deleteFile: vi.fn(async () => {
          throw new Error('S3 delete denied');
        })
      };

      const service = new StorageReconciliationService({
        storageAdapter: mockAdapter,
        workerId: 'worker-m17-2',
        probeDelayMs: 0
      });
      const workerContext = {
        workerId: 'worker-m17-2',
        isLeaseValid: () => true,
        localMonotonicDeadlineMs: performance.now() + 30000
      };

      const res1 = await service.reconcileRecord(
        { operationId: opId },
        { workerContext, now: fixedNow, maxReconciliationPasses: 2, baseDelayMs: 5000 }
      );
      expect(res1.action).toBe('DELETE_FAILED_REQUARANTINED');

      await StorageJournal.updateOne({ operationId: opId }, { $set: { quarantinedUntil: null } });
      const res2 = await service.reconcileRecord(
        { operationId: opId },
        { workerContext, now: fixedNow, maxReconciliationPasses: 2, baseDelayMs: 5000 }
      );
      expect(res2.action).toBe('DEAD_LETTERED');
      const finalDoc = await StorageJournal.findOne({ operationId: opId }).lean();
      expect(finalDoc.status).toBe(STORAGE_JOURNAL_STATUS.DEAD_LETTER);
      expect(finalDoc.vacuumAt).toBeNull();
    });
  });
});
