# CLI and Production Safety

- `scripts/migrateHistoricalStorageJournalRetention.js` defaults to `DRY_RUN` (zero writes, no collections created).
- `APPLY` mode requires `--apply`, `--database <actualDbName>`, `--migration-id <id>`, `targetCollection === 'storage_operations'`, and `--allow-production` for production targets.
