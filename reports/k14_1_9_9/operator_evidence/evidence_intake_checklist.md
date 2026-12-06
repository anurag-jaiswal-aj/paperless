# Evidence Intake Checklist (K.14.1.9.9)

- [ ] `production_evidence.json` supplied at `reports/k14_1_9_9/operator_evidence/production_evidence.json`
- [ ] `readOnlyConfirmed: true` and `redactionConfirmed: true`
- [ ] Zero MongoDB URIs, passwords, tokens, or raw hostnames/IPs present
- [ ] `storage_operations`, `storage_journal_migration_ledger`, `storage_journal_migration_leases` have `exists: true`
- [ ] `replicaSet.memberCount > 0`, `healthyMembers > 0`, `majorityWriteConcernSupported: true`
- [ ] `deploymentEvidence.envFlagsConfirmed: true` and all instances `>= K.14.1.7`
- [ ] `backupEvidence.backupStatus: "success"`, `integrityVerified: true`, `restoreTestStatus: "success"`
- [ ] Offline validator (`scripts/validateStorageJournalProductionEvidence.js`) exits `0`
