# Production Operator Request — Historical StorageJournal Retention Migration Preflight

**To:** Production DBA / Infrastructure Operator  
**From:** Paperless Engineering  
**Date:** 2026-11-28  
**Target Destination for Sanitized Evidence:** `reports/k14_1_9_9/operator_evidence/production_evidence.json`

---

## 1. Purpose

Before requesting separate authorization for a read-only `--dry-run` of the historical `StorageJournal` retention migration (`2e30fe43eb79c3373475dbf78040690533d94845`), we require sanitized, read-only production evidence to verify MongoDB topology, `storage_operations` eligibility counts, TTL/ledger/lease state, application/worker versions (`K.14.1.7+`), and backup/restore readiness.

## 2. Strict Safety & Credential Rules

- **Read-only operations only:** Use a dedicated read-only MongoDB principal (`storageJournalPreflightReadOnly` or DBA-approved equivalent). Do **not** run the migration CLI, `--dry-run`, or `--apply`.
- **Never share credentials:** Do **not** send MongoDB URIs, passwords, tokens, or private hostnames/IPs to Antigravity or ChatGPT.
- **Retain original outputs:** Keep unredacted command outputs in your approved internal audit store.
- **Honest reporting:** Report any incomplete or unavailable evidence as `UNVERIFIED` rather than filling with assumptions.

## 3. Consolidated Operator Checklist (16 Items)

| # | Requirement | Required Evidence | Approved Source | Role | Redact? | Blocks Readiness If |
|---|---|---|---|---|---|---|
| 1 | Production deployment identity | `environment: "production"`, `serviceName`, `gitSha`, `releaseTag`, `clusterId` | Deployment / Ops | App Ops | Private hosts | Missing or sentinel |
| 2 | Dedicated read-only identity | `readOnlyConfirmed: true`, `operatorRoleCategory`, `collectionMethod` | DBA / Ops | DBA | Credentials | False or write-capable |
| 3 | MongoDB version & RS health | `version`, `setName`, `memberCount > 0`, `healthyMembers > 0`, `majorityWriteConcernSupported: true` | `rs.status()`, `db.version()` | DBA | Hostnames/IPs | `memberCount <= 0` or no majority |
| 4 | Transaction config | `transactionLifetimeLimitSeconds`, `readConcern`, `writeConcern` | `getParameter` / DBA | DBA | None | Missing or `< 60s` |
| 5 | `storage_operations` metadata | `exists: true`, `totalCount`, `byStatus` | `listCollections`, `aggregate` | DBA | Raw docs | `exists !== true` or sum mismatch |
| 6 | Eligibility & `vacuumAt` | `eligibleCount`, `expiredEligibleCount`, `futureEligibleCount` | Read-only `aggregate` | DBA | Raw docs | Inconsistent counts |
| 7 | TTL index definition | `idx_storage_journal_ttl_vacuum`, `expireAfterSeconds: 0` | `getIndexes()` | DBA | None | Missing or wrong options |
| 8 | Migration ledger | `exists: true`, `idx_migration_ledger_unique_doc` (`unique: true`), `ledgerHasTtlIndex: false` | `getIndexes()`, `countDocuments` | DBA | Raw docs | `exists !== true` or TTL present |
| 9 | Migration lease state | `exists: true`, `fenceEpoch`, `txFenceSeq`, `activeLeaseCount` | Read-only `aggregate` | DBA | `ownerId` | `exists !== true` or ambiguous |
| 10 | API & worker inventory | Complete `instances[]` (`api-server`, writers, reconcilers, prefix sweep) | Orchestrator / K8s | App Ops | Internal IPs | Missing role or duplicate ID |
| 11 | `K.14.1.7+` compatibility | Every instance `version >= K.14.1.7`, `runningState: "running"`, `envFlagsConfirmed: true` | Deployment inventory | App Ops | Secrets | Any instance `< K.14.1.7` |
| 12 | Backup completion & scope | `lastBackupAt <= 24h`, `backupStatus: "success"`, DB/collection scope | Backup system | DBA / SRE | Storage URLs | Failed or stale |
| 13 | Backup integrity | `integrityVerified: true` | Backup system | DBA / SRE | None | `false` |
| 14 | Restore verification & owner | `lastRestoreTestAt <= 30d`, `restoreTestStatus: "success"`, `recoveryOwner` | DR / Ops records | SRE | None | Missing or failed |
| 15 | Timestamps & provenance | UTC ISO-8601 `collectedAt` per category within freshness limits | Operator export | Operator | None | Stale or future-dated |
| 16 | Redaction confirmation | `redactionConfirmed: true`, zero URIs/secrets | Operator | Operator | All secrets | `false` or secret detected |

## 4. Submission Instructions

1. Populate a copy of `reports/k14_1_9_7/operator_evidence/evidence.template.json` following `reports/k14_1_9_7/operator_evidence/evidence.schema.json`.
2. Save the sanitized JSON to `reports/k14_1_9_9/operator_evidence/production_evidence.json`.
3. Optionally verify locally with:
   ```bash
   node scripts/validateStorageJournalProductionEvidence.js --evidence reports/k14_1_9_9/operator_evidence/production_evidence.json --json
   ```
