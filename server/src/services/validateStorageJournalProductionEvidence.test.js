import { describe, expect, it } from 'vitest';
import {
  isVersionAtLeast,
  parseValidatorArgs,
  validateEvidence,
  ValidatorCliError
} from '../../../scripts/validateStorageJournalProductionEvidence.js';

const NOW_ISO = '2026-11-28T12:00:00.000Z';

function buildValidEvidence() {
  return {
    schemaVersion: '1.0.0',
    collectedAt: '2026-11-28T11:58:00.000Z',
    evidenceSource: {
      collectorId: 'ops-cli-01',
      hostType: 'bastion',
      toolVersion: '1.0.0',
      sourceType: 'manual_operator_export'
    },
    environment: 'production',
    deploymentIdentity: {
      serviceName: 'paperless-server',
      gitSha: '2e30fe43eb79c3373475dbf78040690533d94845',
      imageDigest: 'sha256:abc123',
      releaseTag: 'K.14.1.9.4',
      region: 'ap-south-1',
      clusterId: 'prod-cluster-01'
    },
    operatorRoleCategory: 'dba_readonly',
    collectionMethod: 'mongosh_readonly',
    readOnlyConfirmed: true,
    mongodbVersion: {
      version: '7.0.14',
      gitVersion: 'abc',
      featureCompatibilityVersion: '7.0',
      collectedAt: '2026-11-28T11:55:00.000Z'
    },
    replicaSet: {
      setName: 'rs0',
      primary: '<REDACTED>',
      memberCount: 3,
      healthyMembers: 3,
      majorityWriteConcernSupported: true,
      oplogWindowHours: 24,
      collectedAt: '2026-11-28T11:58:00.000Z'
    },
    transactionSettings: {
      readConcern: 'snapshot',
      writeConcern: 'majority',
      readPreference: 'primary',
      maxTransactionLockRequestTimeoutMillis: 5,
      transactionLifetimeLimitSeconds: 60,
      collectedAt: '2026-11-28T11:55:00.000Z'
    },
    collections: {
      storage_operations: { exists: true },
      storage_journal_migration_ledger: { exists: true },
      storage_journal_migration_leases: { exists: true },
      collectedAt: '2026-11-28T11:55:00.000Z'
    },
    indexes: {
      ttlIndex: { name: 'idx_storage_journal_ttl_vacuum', expireAfterSeconds: 0 },
      ledgerUniqueIndex: { name: 'idx_migration_ledger_unique_doc', unique: true },
      ledgerHasTtlIndex: false,
      collectedAt: '2026-11-28T11:55:00.000Z'
    },
    storageJournalCounts: {
      totalCount: 100,
      eligibleCount: 40,
      expiredEligibleCount: 10,
      futureEligibleCount: 30,
      exhaustiveEligibilityCheck: true,
      byStatus: { COMMITTED: 90, COMPENSATED: 10 },
      collectedAt: '2026-11-28T11:58:00.000Z'
    },
    ledgerState: {
      ledgerCount: 0,
      byStatus: {},
      oldestPendingAt: null,
      collectedAt: '2026-11-28T11:58:00.000Z'
    },
    leaseState: {
      activeLeaseCount: 0,
      expiredLeaseCount: 0,
      fenceEpoch: 0,
      txFenceSeq: 0,
      holderIds: [],
      collectedAt: '2026-11-28T11:58:00.000Z'
    },
    deploymentEvidence: {
      rolloutStatus: 'complete',
      runningReplicas: 3,
      desiredReplicas: 3,
      envFlagsConfirmed: true,
      instances: [
        {
          instanceId: 'app-prod-01',
          role: 'api-server',
          version: 'K.14.1.9.4',
          commitSha: '2e30fe43eb79c3373475dbf78040690533d94845',
          runningState: 'running'
        }
      ],
      collectedAt: '2026-11-28T11:50:00.000Z'
    },
    backupEvidence: {
      lastBackupAt: '2026-11-28T06:00:00.000Z',
      backupStatus: 'success',
      integrityVerified: true,
      lastRestoreTestAt: '2026-11-20T06:00:00.000Z',
      restoreTestStatus: 'success',
      recoveryOwner: 'sre-oncall',
      rpoMinutes: 60,
      rtoMinutes: 30
    },
    redactionConfirmed: true,
    limitations: []
  };
}

describe('validateStorageJournalProductionEvidence (Hardened K.14.1.9.8)', () => {
  it('accepts valid, consistent, fresh production evidence', () => {
    const report = validateEvidence(buildValidEvidence(), { nowIso: NOW_ISO });
    expect(report.structuralValid).toBe(true);
    expect(report.internallyConsistent).toBe(true);
    expect(report.provenanceVerified).toBe(true);
    expect(report.operationallyReady).toBe(true);
    expect(report.dryRunRecommendation).toBe('READY_FOR_SEPARATE_AUTHORIZATION');
  });

  it('F-01: rejects absent, false, string, or numeric collection existence', () => {
    for (const bad of [false, 'true', 1, null, undefined]) {
      const ev = buildValidEvidence();
      ev.collections.storage_operations = bad === undefined ? {} : { exists: bad };
      const report = validateEvidence(ev, { nowIso: NOW_ISO });
      expect(report.operationallyReady).toBe(false);
      expect(report.dryRunRecommendation).toBe('BLOCKED');
    }
  });

  it('F-02: rejects false, missing, or non-boolean envFlagsConfirmed', () => {
    for (const bad of [false, 'true', 1, null, undefined]) {
      const ev = buildValidEvidence();
      if (bad === undefined) delete ev.deploymentEvidence.envFlagsConfirmed;
      else ev.deploymentEvidence.envFlagsConfirmed = bad;
      const report = validateEvidence(ev, { nowIso: NOW_ISO });
      expect(report.operationallyReady).toBe(false);
      expect(report.dryRunRecommendation).toBe('BLOCKED');
    }
  });

  it('F-03: rejects zero, negative, fractional, or inconsistent replicaSet.memberCount', () => {
    for (const bad of [0, -1, 2.5, '3']) {
      const ev = buildValidEvidence();
      ev.replicaSet.memberCount = bad;
      const report = validateEvidence(ev, { nowIso: NOW_ISO });
      expect(report.internallyConsistent).toBe(false);
      expect(report.dryRunRecommendation).toBe('BLOCKED');
    }
  });

  it('F-04: enforces K.14.1.7+ across all instances and rejects duplicates or old workers', () => {
    expect(isVersionAtLeast('K.14.1.7')).toBe(true);
    expect(isVersionAtLeast('K.14.1.9.4')).toBe(true);
    expect(isVersionAtLeast('K.14.1.6')).toBe(false);
    expect(isVersionAtLeast('UNVERIFIED')).toBe(false);

    const evOld = buildValidEvidence();
    evOld.deploymentEvidence.instances.push({
      instanceId: 'worker-01',
      role: 'reconciliation-worker',
      version: 'K.14.1.6',
      commitSha: 'deadbeef',
      runningState: 'running'
    });
    const rOld = validateEvidence(evOld, { nowIso: NOW_ISO });
    expect(rOld.operationallyReady).toBe(false);

    const evDup = buildValidEvidence();
    evDup.deploymentEvidence.instances.push({ ...evDup.deploymentEvidence.instances[0] });
    const rDup = validateEvidence(evDup, { nowIso: NOW_ISO });
    expect(rDup.internallyConsistent).toBe(false);
  });

  it('F-05: rejects UNVERIFIED, PENDING, UNKNOWN, and empty sentinel values', () => {
    for (const sentinel of ['UNVERIFIED', 'PENDING', 'UNKNOWN', '']) {
      const ev = buildValidEvidence();
      ev.mongodbVersion.version = sentinel;
      const report = validateEvidence(ev, { nowIso: NOW_ISO });
      expect(report.operationallyReady).toBe(false);
      expect(report.dryRunRecommendation).toBe('BLOCKED');
    }
  });

  it('rejects inconsistent counts, stale lease evidence, unredacted URIs, and bad CLI flags', () => {
    const ev = buildValidEvidence();
    ev.leaseState.collectedAt = '2026-11-28T11:40:00.000Z';
    ev.deploymentIdentity.clusterId = 'mongodb+srv://user:pass@prod.example.com';
    const report = validateEvidence(ev, { nowIso: NOW_ISO });
    expect(report.provenanceVerified).toBe(false);
    expect(report.operationallyReady).toBe(false);

    expect(() => parseValidatorArgs(['--unknown'])).toThrow(ValidatorCliError);
    expect(() => parseValidatorArgs(['--evidence=foo.json'])).toThrow(ValidatorCliError);
    expect(() => parseValidatorArgs([])).toThrow(ValidatorCliError);
  });
});
