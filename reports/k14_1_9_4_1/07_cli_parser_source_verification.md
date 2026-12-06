# CLI Parser Source Verification

- `parseCliArgs` (`scripts/migrateHistoricalStorageJournalRetention.js:20-104`) executes at `line 107` before `MONGO_URI` check (`line 108`) and `mongoose.connect` (`line 118`), rejecting unknown, misspelled, `=`, duplicate, missing/empty, positional, and conflicting flags.
