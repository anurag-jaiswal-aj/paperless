# 06 — Evidence Freshness Policy

**Phase:** K.14.1.9.7  
Enforced by `scripts/validateStorageJournalProductionEvidence.js`: `leaseState <= 5m`, `replicaSet/storageJournalCounts/ledgerState/root <= 15m`, `deploymentEvidence <= 1h`, `mongodbVersion/transactionSettings/collections/indexes/backup <= 24h`, `restore <= 30d`, no future-dated timestamps `> 60s`.
