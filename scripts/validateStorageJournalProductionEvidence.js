import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SUPPORTED_SCHEMA_VERSIONS = new Set(['1.0.0']);
const ALLOWED_ENVIRONMENTS = new Set(['production', 'staging']);
const ALLOWED_ROLES = new Set(['sre_oncall', 'platform_engineer', 'dba_readonly', 'release_manager']);
const ALLOWED_COLLECTION_METHODS = new Set([
  'mongosh_readonly',
  'nodejs_readonly_driver',
  'atlas_api_readonly',
  'k8s_exec_readonly',
]);
const UTC_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
const SECRET_PATTERN_RE = /(mongodb(\+srv)?:\/\/|password\s*[:=]|aws_secret_access_key|x-api-key)/i;
const SENTINEL_VALUES = new Set([
  'UNVERIFIED',
  'PENDING',
  'PENDING_UTC_ISO',
  'UNKNOWN',
  'NOT_COLLECTED',
  'NOT_CHECKED',
  'FAILED',
]);
const MIN_COMPATIBLE_VERSION = [14, 1, 7];

const FRESHNESS_LIMITS_MS = {
  leaseState: 5 * 60 * 1000,
  replicaSet: 15 * 60 * 1000,
  storageJournalCounts: 15 * 60 * 1000,
  ledgerState: 15 * 60 * 1000,
  deploymentEvidence: 60 * 60 * 1000,
  mongodbVersion: 24 * 60 * 60 * 1000,
  transactionSettings: 24 * 60 * 60 * 1000,
  collections: 24 * 60 * 60 * 1000,
  indexes: 24 * 60 * 60 * 1000,
  backup: 24 * 60 * 60 * 1000,
  restore: 30 * 24 * 60 * 60 * 1000,
  root: 15 * 60 * 1000,
};

export class ValidatorCliError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidatorCliError';
  }
}

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function isSentinelString(val) {
  return typeof val === 'string' && SENTINEL_VALUES.has(val.trim().toUpperCase());
}

function isVerifiedNonEmptyString(val) {
  return isNonEmptyString(val) && !isSentinelString(val);
}

function isNonNegInt(val) {
  return Number.isInteger(val) && val >= 0;
}

function parseUtcIso(val) {
  if (typeof val !== 'string' || !UTC_ISO_RE.test(val)) {
    return null;
  }
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : null;
}

export function parseReleaseVersion(versionStr) {
  if (!isVerifiedNonEmptyString(versionStr)) return null;
  const match = versionStr.trim().match(/^K\.(\d+)\.(\d+)\.(\d+)(?:\.(\d+))?$/);
  if (!match) return null;
  return [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    match[4] !== undefined ? Number(match[4]) : 0,
  ];
}

export function isVersionAtLeast(versionStr, minParts = MIN_COMPATIBLE_VERSION) {
  const parsed = parseReleaseVersion(versionStr);
  if (!parsed) return false;
  for (let i = 0; i < minParts.length; i += 1) {
    const a = parsed[i] ?? 0;
    const b = minParts[i] ?? 0;
    if (a > b) return true;
    if (a < b) return false;
  }
  return true;
}

export function parseValidatorArgs(argv = process.argv.slice(2)) {
  const options = {
    evidencePath: null,
    nowIso: null,
    json: false,
  };
  const seen = new Set();

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      throw new ValidatorCliError(`Unexpected positional argument: ${arg}`);
    }
    if (arg.includes('=')) {
      throw new ValidatorCliError(`Flag "${arg}" must use "--flag value" syntax, not "=".`);
    }
    if (seen.has(arg)) {
      throw new ValidatorCliError(`Duplicate flag: ${arg}`);
    }
    seen.add(arg);

    if (arg === '--json') {
      options.json = true;
      continue;
    }

    if (arg === '--evidence' || arg === '--file' || arg === '--now') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new ValidatorCliError(`Missing value for flag: ${arg}`);
      }
      i += 1;
      if (arg === '--now') {
        if (parseUtcIso(value) === null) {
          throw new ValidatorCliError(`Invalid UTC ISO timestamp for --now: ${value}`);
        }
        options.nowIso = value;
      } else {
        options.evidencePath = value;
      }
      continue;
    }

    throw new ValidatorCliError(`Unknown flag: ${arg}`);
  }

  if (!options.evidencePath) {
    throw new ValidatorCliError('Missing required --evidence <path> flag.');
  }

  return options;
}

export function validateEvidence(evidence, options = {}) {
  const nowMs = options.nowIso ? parseUtcIso(options.nowIso) : Date.now();
  const structuralErrors = [];
  const consistencyErrors = [];
  const provenanceErrors = [];
  const operationalErrors = [];

  if (!isPlainObject(evidence)) {
    structuralErrors.push('Evidence root must be a JSON object.');
    return buildReport(structuralErrors, consistencyErrors, provenanceErrors, operationalErrors);
  }

  const requiredSections = [
    'schemaVersion',
    'collectedAt',
    'evidenceSource',
    'environment',
    'deploymentIdentity',
    'operatorRoleCategory',
    'collectionMethod',
    'readOnlyConfirmed',
    'mongodbVersion',
    'replicaSet',
    'transactionSettings',
    'collections',
    'indexes',
    'storageJournalCounts',
    'ledgerState',
    'leaseState',
    'deploymentEvidence',
    'backupEvidence',
    'redactionConfirmed',
    'limitations',
  ];

  for (const key of requiredSections) {
    if (!(key in evidence)) {
      structuralErrors.push(`Missing required top-level field: ${key}`);
    }
  }

  if (!SUPPORTED_SCHEMA_VERSIONS.has(evidence.schemaVersion)) {
    structuralErrors.push(`Unsupported schemaVersion: ${String(evidence.schemaVersion)}`);
  }

  if (!ALLOWED_ENVIRONMENTS.has(evidence.environment)) {
    structuralErrors.push(`Invalid environment: ${String(evidence.environment)}`);
  }

  if (parseUtcIso(evidence.collectedAt) === null) {
    structuralErrors.push('Root collectedAt must be a valid UTC ISO-8601 timestamp ending in Z.');
  }

  // F-01: Required collection existence (strictly boolean true)
  if (isPlainObject(evidence.collections)) {
    for (const col of ['storage_operations', 'storage_journal_migration_ledger', 'storage_journal_migration_leases']) {
      if (!isPlainObject(evidence.collections[col])) {
        structuralErrors.push(`Missing collection metadata for ${col}.`);
      } else if (evidence.collections[col].exists !== true) {
        operationalErrors.push(`Required collection ${col} must have exists === true.`);
      }
    }
  }

  if (isPlainObject(evidence.indexes)) {
    const ttl = evidence.indexes.ttlIndex;
    if (!isPlainObject(ttl) || ttl.name !== 'idx_storage_journal_ttl_vacuum' || ttl.expireAfterSeconds !== 0) {
      structuralErrors.push('Missing or invalid idx_storage_journal_ttl_vacuum (expireAfterSeconds must be 0).');
    }
    const ledgerIdx = evidence.indexes.ledgerUniqueIndex;
    if (!isPlainObject(ledgerIdx) || ledgerIdx.name !== 'idx_migration_ledger_unique_doc' || ledgerIdx.unique !== true) {
      structuralErrors.push('Missing or invalid idx_migration_ledger_unique_doc (unique must be true).');
    }
    if (evidence.indexes.ledgerHasTtlIndex !== false) {
      structuralErrors.push('ledgerHasTtlIndex must be false (ledger must not have a TTL index).');
    }
  }

  if (isPlainObject(evidence.leaseState)) {
    if (!isNonNegInt(evidence.leaseState.activeLeaseCount) || !isNonNegInt(evidence.leaseState.expiredLeaseCount)) {
      structuralErrors.push('leaseState activeLeaseCount and expiredLeaseCount must be non-negative integers.');
    }
    if (!('fenceEpoch' in evidence.leaseState) || !('txFenceSeq' in evidence.leaseState)) {
      structuralErrors.push('leaseState must include fenceEpoch and txFenceSeq.');
    }
  }

  // Count invariants
  if (isPlainObject(evidence.storageJournalCounts)) {
    const sj = evidence.storageJournalCounts;
    const countFields = ['totalCount', 'eligibleCount', 'expiredEligibleCount', 'futureEligibleCount'];
    for (const f of countFields) {
      if (!isNonNegInt(sj[f])) {
        consistencyErrors.push(`storageJournalCounts.${f} must be a non-negative integer.`);
      }
    }
    if (
      isNonNegInt(sj.expiredEligibleCount) &&
      isNonNegInt(sj.futureEligibleCount) &&
      isNonNegInt(sj.eligibleCount)
    ) {
      if (sj.expiredEligibleCount + sj.futureEligibleCount > sj.eligibleCount) {
        consistencyErrors.push('expiredEligibleCount + futureEligibleCount exceeds eligibleCount.');
      }
      if (sj.exhaustiveEligibilityCheck === true && sj.expiredEligibleCount + sj.futureEligibleCount !== sj.eligibleCount) {
        consistencyErrors.push('exhaustiveEligibilityCheck is true, but expired + future !== eligibleCount.');
      }
    }
    if (isPlainObject(sj.byStatus) && isNonNegInt(sj.totalCount)) {
      let sum = 0;
      for (const [k, v] of Object.entries(sj.byStatus)) {
        if (!isNonNegInt(v)) {
          consistencyErrors.push(`storageJournalCounts.byStatus.${k} must be a non-negative integer.`);
        } else {
          sum += v;
        }
      }
      if (sum !== sj.totalCount) {
        consistencyErrors.push(`storageJournalCounts.byStatus sum (${sum}) !== totalCount (${sj.totalCount}).`);
      }
    }
  }

  if (isPlainObject(evidence.ledgerState)) {
    const ls = evidence.ledgerState;
    if (!isNonNegInt(ls.ledgerCount)) {
      consistencyErrors.push('ledgerState.ledgerCount must be a non-negative integer.');
    } else if (isPlainObject(ls.byStatus)) {
      let sum = 0;
      for (const [k, v] of Object.entries(ls.byStatus)) {
        if (!isNonNegInt(v)) {
          consistencyErrors.push(`ledgerState.byStatus.${k} must be a non-negative integer.`);
        } else {
          sum += v;
        }
      }
      if (sum !== ls.ledgerCount) {
        consistencyErrors.push(`ledgerState.byStatus sum (${sum}) !== ledgerCount (${ls.ledgerCount}).`);
      }
    }
  }

  // F-03: Positive and consistent replica-set member count
  if (isPlainObject(evidence.replicaSet)) {
    const rs = evidence.replicaSet;
    if (!isNonNegInt(rs.memberCount) || rs.memberCount <= 0) {
      consistencyErrors.push('replicaSet.memberCount must be a positive integer.');
    }
    if (!isNonNegInt(rs.healthyMembers) || rs.healthyMembers <= 0) {
      consistencyErrors.push('replicaSet.healthyMembers must be a positive integer.');
    }
    if (isNonNegInt(rs.healthyMembers) && isNonNegInt(rs.memberCount) && rs.healthyMembers > rs.memberCount) {
      consistencyErrors.push('replicaSet.healthyMembers cannot exceed memberCount.');
    }
    if (!isVerifiedNonEmptyString(rs.setName)) {
      operationalErrors.push('replicaSet.setName must be a verified non-empty string.');
    }
  }

  // Provenance
  if (evidence.readOnlyConfirmed !== true) {
    provenanceErrors.push('readOnlyConfirmed must be true.');
  }
  if (evidence.redactionConfirmed !== true) {
    provenanceErrors.push('redactionConfirmed must be true.');
  }
  if (!ALLOWED_ROLES.has(evidence.operatorRoleCategory)) {
    provenanceErrors.push(`Invalid operatorRoleCategory: ${String(evidence.operatorRoleCategory)}`);
  }
  if (!ALLOWED_COLLECTION_METHODS.has(evidence.collectionMethod)) {
    provenanceErrors.push(`Invalid collectionMethod: ${String(evidence.collectionMethod)}`);
  }
  const serialized = JSON.stringify(evidence);
  if (SECRET_PATTERN_RE.test(serialized)) {
    provenanceErrors.push('Potential unredacted secret or connection URI detected in evidence.');
  }

  // F-05: Reject UNVERIFIED / sentinel values in critical metadata
  if (isPlainObject(evidence.deploymentIdentity)) {
    for (const f of ['serviceName', 'gitSha', 'releaseTag', 'clusterId']) {
      if (!isVerifiedNonEmptyString(evidence.deploymentIdentity[f])) {
        operationalErrors.push(`deploymentIdentity.${f} must be verified and non-sentinel.`);
      }
    }
  }
  if (isPlainObject(evidence.mongodbVersion)) {
    for (const f of ['version', 'featureCompatibilityVersion']) {
      if (!isVerifiedNonEmptyString(evidence.mongodbVersion[f])) {
        operationalErrors.push(`mongodbVersion.${f} must be verified and non-sentinel.`);
      }
    }
  }
  if (isPlainObject(evidence.transactionSettings)) {
    for (const f of ['readConcern', 'writeConcern', 'readPreference']) {
      if (!isVerifiedNonEmptyString(evidence.transactionSettings[f])) {
        operationalErrors.push(`transactionSettings.${f} must be verified and non-sentinel.`);
      }
    }
  }

  // Operational readiness & freshness
  const checkFreshness = (label, tsStr, limitMs) => {
    const ms = parseUtcIso(tsStr);
    if (ms === null) {
      operationalErrors.push(`${label} timestamp is missing or invalid.`);
      return;
    }
    if (ms - nowMs > 60 * 1000) {
      operationalErrors.push(`${label} timestamp is future-dated.`);
      return;
    }
    if (nowMs - ms > limitMs) {
      operationalErrors.push(`${label} timestamp is stale (age ${Math.round((nowMs - ms) / 1000)}s > ${limitMs / 1000}s).`);
    }
  };

  checkFreshness('root.collectedAt', evidence.collectedAt, FRESHNESS_LIMITS_MS.root);
  for (const key of [
    'leaseState',
    'replicaSet',
    'storageJournalCounts',
    'ledgerState',
    'deploymentEvidence',
    'mongodbVersion',
    'transactionSettings',
    'collections',
    'indexes',
  ]) {
    if (isPlainObject(evidence[key])) {
      checkFreshness(`${key}.collectedAt`, evidence[key].collectedAt, FRESHNESS_LIMITS_MS[key]);
    }
  }

  if (isPlainObject(evidence.replicaSet) && evidence.replicaSet.majorityWriteConcernSupported !== true) {
    operationalErrors.push('replicaSet.majorityWriteConcernSupported must be true.');
  }

  // F-02 & F-04: Environment flags confirmation & K.14.1.7+ fleet version compatibility
  if (isPlainObject(evidence.deploymentEvidence)) {
    const de = evidence.deploymentEvidence;
    if (de.envFlagsConfirmed !== true) {
      operationalErrors.push('deploymentEvidence.envFlagsConfirmed must be true.');
    }
    if (de.rolloutStatus !== 'complete') {
      operationalErrors.push('deploymentEvidence.rolloutStatus must be "complete".');
    }
    if (!isNonNegInt(de.desiredReplicas) || de.desiredReplicas <= 0 || de.runningReplicas !== de.desiredReplicas) {
      consistencyErrors.push('deploymentEvidence.runningReplicas must equal positive desiredReplicas.');
    }
    if (!Array.isArray(de.instances) || de.instances.length === 0) {
      operationalErrors.push('deploymentEvidence.instances must be a non-empty array.');
    } else {
      const seenIds = new Set();
      for (const inst of de.instances) {
        if (!isPlainObject(inst) || !isVerifiedNonEmptyString(inst.instanceId)) {
          operationalErrors.push('Every deployment instance must have a verified instanceId.');
          continue;
        }
        if (seenIds.has(inst.instanceId)) {
          consistencyErrors.push(`Duplicate deployment instanceId: ${inst.instanceId}`);
        }
        seenIds.add(inst.instanceId);

        if (!isVerifiedNonEmptyString(inst.version) || !isVerifiedNonEmptyString(inst.commitSha)) {
          operationalErrors.push(`Instance ${inst.instanceId} must include verified version and commitSha.`);
        } else if (!isVersionAtLeast(inst.version)) {
          operationalErrors.push(`Instance ${inst.instanceId} version (${inst.version}) is below minimum K.14.1.7.`);
        }
        if (inst.runningState !== 'running') {
          operationalErrors.push(`Instance ${inst.instanceId} is not running.`);
        }
      }
    }
  }

  if (isPlainObject(evidence.backupEvidence)) {
    const be = evidence.backupEvidence;
    checkFreshness('backupEvidence.lastBackupAt', be.lastBackupAt, FRESHNESS_LIMITS_MS.backup);
    checkFreshness('backupEvidence.lastRestoreTestAt', be.lastRestoreTestAt, FRESHNESS_LIMITS_MS.restore);
    if (be.backupStatus !== 'success') {
      operationalErrors.push('backupEvidence.backupStatus must be "success".');
    }
    if (be.integrityVerified !== true) {
      operationalErrors.push('backupEvidence.integrityVerified must be true.');
    }
    if (be.restoreTestStatus !== 'success') {
      operationalErrors.push('backupEvidence.restoreTestStatus must be "success".');
    }
    if (!isVerifiedNonEmptyString(be.recoveryOwner)) {
      operationalErrors.push('backupEvidence.recoveryOwner is required and must not be a sentinel.');
    }
  }

  if (Array.isArray(evidence.limitations)) {
    for (const lim of evidence.limitations) {
      if (isPlainObject(lim) && lim.impact === 'blocking') {
        operationalErrors.push(`Blocking limitation present: ${lim.code || lim.description || 'unspecified'}`);
      }
    }
  }

  return buildReport(structuralErrors, consistencyErrors, provenanceErrors, operationalErrors);
}

function buildReport(structuralErrors, consistencyErrors, provenanceErrors, operationalErrors) {
  const structuralValid = structuralErrors.length === 0;
  const internallyConsistent = structuralValid && consistencyErrors.length === 0;
  const provenanceVerified = provenanceErrors.length === 0;
  const operationallyReady = structuralValid && internallyConsistent && provenanceVerified && operationalErrors.length === 0;

  return {
    structuralValid,
    internallyConsistent,
    provenanceVerified,
    operationallyReady,
    dryRunRecommendation: operationallyReady ? 'READY_FOR_SEPARATE_AUTHORIZATION' : 'BLOCKED',
    errors: {
      structural: structuralErrors,
      consistency: consistencyErrors,
      provenance: provenanceErrors,
      operational: operationalErrors,
    },
  };
}

function main() {
  try {
    const options = parseValidatorArgs(process.argv.slice(2));
    const resolved = path.resolve(options.evidencePath);
    const raw = fs.readFileSync(resolved, 'utf8');
    const parsed = JSON.parse(raw);
    const report = validateEvidence(parsed, { nowIso: options.nowIso });

    if (options.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(`structuralValid=${report.structuralValid}`);
      console.log(`internallyConsistent=${report.internallyConsistent}`);
      console.log(`provenanceVerified=${report.provenanceVerified}`);
      console.log(`operationallyReady=${report.operationallyReady}`);
      console.log(`dryRunRecommendation=${report.dryRunRecommendation}`);
    }

    if (!report.structuralValid || !report.internallyConsistent) process.exit(1);
    if (!report.provenanceVerified) process.exit(2);
    if (!report.operationallyReady) process.exit(3);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}

const isDirectExecution = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectExecution) {
  main();
}
