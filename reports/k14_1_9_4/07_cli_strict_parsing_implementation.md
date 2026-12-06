# CLI Strict Parsing Implementation

- `scripts/migrateHistoricalStorageJournalRetention.js`: `parseCliArgs(argv)` throws `CliArgumentError` on unknown, misspelled, `=`, duplicate, missing-value, empty-value, positional, and conflicting flags before `mongoose.connect`.
