# 08 — Freshness, Provenance, and Backup Validation

Enforces category-specific freshness (`leaseState <= 5m`, `replicaSet/counts/ledger/root <= 15m`, `deployment <= 1h`, `version/tx/collections/indexes/backup <= 24h`, `restore <= 30d`), `readOnlyConfirmed === true`, `redactionConfirmed === true`, secret-pattern rejection, and `backupStatus === 'success'` + `integrityVerified === true` + `restoreTestStatus === 'success'`.
