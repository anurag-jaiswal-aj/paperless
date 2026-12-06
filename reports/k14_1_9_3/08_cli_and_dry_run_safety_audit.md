# CLI and Dry-Run Safety Audit

- Dry-run performs zero writes and creates no collections/indexes.
- Apply safeguards (`--apply`, `--database`, `--migration-id`, `--target-collection`, `--allow-production`) are enforced.
- **Finding (F-05, Medium):** `parseArgs` in `scripts/migrateHistoricalStorageJournalRetention.js` silently ignores unknown/malformed flags.
