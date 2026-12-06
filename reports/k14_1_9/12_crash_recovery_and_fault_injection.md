# Crash Recovery and Fault Injection

- Tested in `storageJournalRetentionMigrationService.test.js`: mid-flight crash after batch 1 (`onBeforeBatch` throwing), followed by clean resume completing remaining records with zero duplicate ledger entries.
