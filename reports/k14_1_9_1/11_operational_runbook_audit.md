# Operational Runbook Audit

- All 7 CLI flags in `docs/operations/storage-journal-retention-migration.md` match `scripts/migrateHistoricalStorageJournalRetention.js` (`--apply`, `--dry-run`, `--database`, `--migration-id`, `--target-collection`, `--batch-size`, `--allow-production`).
- However, running `--apply` in `production`/`staging` currently fails with `InstanceFencedError` (Finding F-02).
