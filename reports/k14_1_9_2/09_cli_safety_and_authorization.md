# CLI Safety and Authorization

- `scripts/migrateHistoricalStorageJournalRetention.js` defaults to `DRY_RUN` (zero writes).
- `APPLY` mode requires `--apply`, `--database <actualDbName>`, `--migration-id <id>`, `targetCollection === 'storage_operations'`, and `--allow-production` for production targets.
